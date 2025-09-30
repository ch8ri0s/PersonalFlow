# Security Verification Specification

## Overview

PersonalFlow implements a multi-layer security verification system for application updates, ensuring that users only install authentic, untampered software updates.

## Verification Layers

### Layer 1: Transport Security (HTTPS)

**Purpose**: Protect against network-level attacks

**Implementation**:
- All downloads via HTTPS only
- Certificate validation enforced
- No fallback to HTTP
- TLS 1.2 minimum

**Verification**:
```typescript
const url = new URL(downloadUrl);
if (url.protocol !== 'https:') {
  throw new Error('Insecure protocol');
}
```

### Layer 2: SHA512 Hash Verification

**Purpose**: Ensure file integrity

**Implementation**:
- SHA512 hashes generated at build time
- Stored in `latest.yml` / `latest-mac.yml`
- Automatic verification by electron-updater
- Manual verification option available

**File Format** (latest.yml):
```yaml
version: 1.0.6
files:
  - url: PersonalFlow-1.0.6-arm64.dmg
    sha512: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
    size: 85234567
    blockMapSize: 89234
releaseDate: '2025-01-23T10:00:00.000Z'
path: PersonalFlow-1.0.6-arm64.dmg
sha512: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
releaseNotes: |
  - Feature: Added secure update verification
  - Fix: Resolved contact sync issues
  - Security: Enhanced encryption
```

**Verification Process**:
1. Download `latest.yml` from GitHub
2. Parse SHA512 hash value
3. Download update file
4. Calculate actual SHA512
5. Compare hashes (timing-safe)
6. Block installation if mismatch

### Layer 3: Code Signing Verification

**Purpose**: Verify publisher authenticity

#### macOS Code Signing

**Certificate Requirements**:
- Apple Developer ID Application certificate
- Valid, not expired
- Not revoked

**Verification Command**:
```bash
# Verify signature
codesign --verify --deep --strict "PersonalFlow.app"

# Check certificate details
codesign -dvvv "PersonalFlow.app" 2>&1 | grep "Developer ID"
```

**Implementation**:
```typescript
async verifyMacOSSignature(appPath: string): Promise<boolean> {
  const { execSync } = require('child_process');

  try {
    // Verify signature integrity
    execSync(`codesign --verify --deep --strict "${appPath}"`);

    // Verify it's signed by our Developer ID
    const info = execSync(`codesign -dvvv "${appPath}" 2>&1`, {
      encoding: 'utf8'
    });

    return info.includes('Developer ID Application: PersonalFlow');
  } catch {
    return false;
  }
}
```

#### Windows Code Signing

**Certificate Requirements**:
- Extended Validation (EV) Code Signing Certificate
- Authenticode signature
- Timestamp server used

**Verification Command**:
```powershell
# PowerShell verification
Get-AuthenticodeSignature "PersonalFlow.exe" | Select-Object -ExpandProperty Status
```

**Implementation**:
```typescript
async verifyWindowsSignature(exePath: string): Promise<boolean> {
  const { execSync } = require('child_process');

  try {
    const cmd = `powershell -Command "Get-AuthenticodeSignature '${exePath}' | Select-Object -ExpandProperty Status"`;
    const result = execSync(cmd, { encoding: 'utf8' });

    return result.trim() === 'Valid';
  } catch {
    return false;
  }
}
```

### Layer 4: Checksum Files

**Purpose**: Manual verification option for advanced users

**Implementation**:
- Generate SHA256 and SHA512 checksums
- Upload as separate files to GitHub release
- Include verification instructions

**Checksum File Format** (checksums.sha512):
```
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  PersonalFlow-1.0.6.dmg
d4735e3a265e16eee03f59718b9b5d03019c07d8b6c51f90da3a666eec13ab35  PersonalFlow-1.0.6.exe
4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce  PersonalFlow-1.0.6.AppImage
```

**Manual Verification**:
```bash
# Download checksum file
curl -LO https://github.com/ch8ri0s/PersonalFlow/releases/download/v1.0.6/checksums.sha512

# Verify downloaded file
sha512sum -c checksums.sha512
```

## Verification Flow

```mermaid
sequenceDiagram
    participant User
    participant App
    participant GitHub
    participant Verifier

    User->>App: Check for Updates
    App->>GitHub: Fetch latest.yml (HTTPS)
    GitHub-->>App: Return latest.yml with SHA512
    App->>App: Parse version & hash
    App->>User: Show update available

    User->>App: Download Update
    App->>GitHub: Download update file (HTTPS)
    GitHub-->>App: Return update binary

    App->>Verifier: Calculate SHA512
    Verifier-->>App: Return calculated hash
    App->>App: Compare hashes

    alt Hashes Match
        App->>Verifier: Verify code signature
        Verifier-->>App: Signature valid
        App->>User: Update verified ✓
    else Hashes Don't Match
        App->>User: Verification failed ✗
        App->>App: Delete corrupted file
    end
```

## Security Best Practices

### 1. Timing-Safe Comparison

```typescript
function timingSafeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);

  if (bufferA.length !== bufferB.length) {
    return false;
  }

  return crypto.timingSafeEqual(bufferA, bufferB);
}
```

### 2. Certificate Pinning

```typescript
const EXPECTED_CERT_FINGERPRINT = 'SHA256:abc123...';

function verifyCertificate(cert: Certificate): boolean {
  const fingerprint = cert.getFingerprint256();
  return fingerprint === EXPECTED_CERT_FINGERPRINT;
}
```

### 3. Rollback Protection

```typescript
interface UpdateRollback {
  previousVersion: string;
  previousPath: string;
  backupPath: string;
}

async function createRollbackPoint(): Promise<UpdateRollback> {
  const currentVersion = app.getVersion();
  const appPath = app.getPath('exe');
  const backupPath = `${appPath}.backup`;

  // Create backup
  await fs.copyFile(appPath, backupPath);

  return {
    previousVersion: currentVersion,
    previousPath: appPath,
    backupPath
  };
}
```

### 4. Audit Logging

```typescript
interface UpdateAuditLog {
  timestamp: string;
  version: string;
  action: 'check' | 'download' | 'verify' | 'install' | 'rollback';
  result: 'success' | 'failure';
  details: {
    sha512Valid?: boolean;
    signatureValid?: boolean;
    error?: string;
  };
}

function logUpdateEvent(event: UpdateAuditLog): void {
  const logPath = path.join(app.getPath('userData'), 'update-audit.log');
  const entry = JSON.stringify(event) + '\n';

  fs.appendFileSync(logPath, entry, 'utf8');
}
```

## Failure Scenarios

### 1. Hash Mismatch

**Cause**: File corruption or tampering

**Response**:
- Delete downloaded file
- Show clear error message
- Log incident
- Offer manual download link

### 2. Invalid Signature

**Cause**: Unsigned or incorrectly signed update

**Response**:
- Block installation
- Warn user of security risk
- Provide verification instructions
- Contact support option

### 3. Network Failure

**Cause**: Connection issues during download

**Response**:
- Resume capability
- Retry with exponential backoff
- Offline update instructions
- Cache valid update info

### 4. Certificate Expiry

**Cause**: Code signing certificate expired

**Response**:
- Warning (not error) for recent expiry
- Check certificate validity date
- Allow user override with warning
- Plan certificate renewal

## Testing Requirements

### Unit Tests

```typescript
describe('SHA512 Verification', () => {
  it('should accept valid hash', async () => {
    const file = 'test-file.dmg';
    const expectedHash = 'abc123...';
    const result = await verifier.verifySHA512(file, expectedHash);
    expect(result).toBe(true);
  });

  it('should reject invalid hash', async () => {
    const file = 'tampered-file.dmg';
    const expectedHash = 'abc123...';
    const result = await verifier.verifySHA512(file, expectedHash);
    expect(result).toBe(false);
  });

  it('should use timing-safe comparison', () => {
    // Test that comparison time is constant
    const measurements = [];
    for (let i = 0; i < 1000; i++) {
      const start = process.hrtime.bigint();
      timingSafeEqual('abc', 'def');
      const end = process.hrtime.bigint();
      measurements.push(end - start);
    }

    const variance = calculateVariance(measurements);
    expect(variance).toBeLessThan(ACCEPTABLE_VARIANCE);
  });
});
```

### Integration Tests

```typescript
describe('Full Update Verification Flow', () => {
  it('should complete verification for valid update', async () => {
    const mockUpdate = createMockUpdate();

    // Simulate full flow
    const checkResult = await updateService.checkForUpdates();
    const downloadResult = await updateService.downloadUpdate();
    const verifyResult = await updateService.verifyUpdate();

    expect(verifyResult.sha512Valid).toBe(true);
    expect(verifyResult.signatureValid).toBe(true);
  });

  it('should reject tampered update', async () => {
    const tamperedUpdate = createTamperedUpdate();

    const downloadResult = await updateService.downloadUpdate();
    const verifyResult = await updateService.verifyUpdate();

    expect(verifyResult.sha512Valid).toBe(false);
    expect(updateService.canInstall()).toBe(false);
  });
});
```

### Security Tests

```typescript
describe('Security Verification', () => {
  it('should prevent MITM attacks', async () => {
    // Simulate MITM with modified latest.yml
    const maliciousYml = createMaliciousLatestYml();

    const result = await updateService.verifyLatestYml(maliciousYml);
    expect(result).toBe(false);
  });

  it('should detect replay attacks', async () => {
    // Try to install older version
    const oldVersion = '1.0.0';
    const currentVersion = '1.0.5';

    const result = await updateService.canDowngrade(oldVersion, currentVersion);
    expect(result).toBe(false);
  });

  it('should validate certificate chain', async () => {
    const cert = await getCertificate('PersonalFlow.app');

    const isValid = await validateCertificateChain(cert);
    expect(isValid).toBe(true);

    const isTrusted = await verifyTrustedRoot(cert);
    expect(isTrusted).toBe(true);
  });
});
```

## Compliance & Standards

### OWASP Compliance

- **A08:2021**: Software and Data Integrity Failures
  - Mitigation: Multi-layer verification

- **A09:2021**: Security Logging and Monitoring
  - Mitigation: Comprehensive audit logging

- **A02:2021**: Cryptographic Failures
  - Mitigation: Strong hash algorithms (SHA512)

### Industry Standards

- **NIST SP 800-147B**: BIOS Protection Guidelines
  - Applied to application updates

- **CWE-494**: Download of Code Without Integrity Check
  - Addressed via SHA512 and signatures

- **ISO/IEC 27001**: Information Security Management
  - Update process documented and audited

## Emergency Procedures

### Compromised Certificate

1. Immediately revoke certificate
2. Issue security advisory
3. Block all updates temporarily
4. Re-sign all releases with new certificate
5. Push emergency update with new certificate

### Malicious Update Distributed

1. Block update server endpoint
2. Issue immediate security alert
3. Provide rollback instructions
4. Forensic analysis of breach
5. Re-release clean version

### Hash Collision Found

1. Upgrade to SHA3-512 immediately
2. Re-hash all existing releases
3. Update verification code
4. Security audit of all releases
5. Notify users of upgrade

---

**Document Classification**: Security-Critical
**Review Frequency**: Quarterly
**Last Security Audit**: 2025-01-23
**Next Review**: 2025-04-23