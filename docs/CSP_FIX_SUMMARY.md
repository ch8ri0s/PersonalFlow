# CSP (Content Security Policy) Fix Summary

## Problem
The application was experiencing CSP violations in development mode due to inline styles from Vite and React hot module replacement. The errors looked like:

```
Refused to apply inline style because it violates the following Content Security Policy directive: "style-src-elem 'self' https://fonts.googleapis.com...". Either the 'unsafe-inline' keyword, a hash ('sha256-...'), or a nonce ('nonce-...') is required to enable inline execution.
```

## Solution Implemented

### 1. Development Mode CSP Relaxation
- **Modified** `src/electron/cspConfig.ts` to use `'unsafe-inline'` for `style-src-elem` and `script-src-elem` in development mode
- **Added** relaxed development directives that allow:
  - `'unsafe-inline'` for both `style-src`, `style-src-elem`, `script-src`, and `script-src-elem`
  - `'unsafe-eval'` for `script-src` (required by Vite's hot reload)
  - All localhost and 127.0.0.1 connections for development server
  - Additional script hashes for Vite plugin compatibility:
    - `'sha256-NEZvGkT0ZWP6XHdKYM4B1laRPcM6Lw4LJfkDtIEVAKc='`
    - `'sha256-Qn5CWVA6gp9ghz42mlVhGU6+Z82nXJJHMDJXEp7kUQk='`
    - `'sha256-Z2/iFzh9VMlVkEOar1f/oSHWwQk3ve1qk/C2WdsC4Xk='` (Vite plugin-react fix)

### 2. Production Mode CSP Security 
- **Maintained** strict CSP for production builds
- **Created** `scripts/generate-csp-hashes.cjs` to automatically generate style hashes
- **Updated** build scripts to run CSP hash generation before packaging

### 3. Automatic Hash Generation System
- **Script**: `scripts/generate-csp-hashes.cjs`
- **Functionality**:
  - Scans `dist/` folder for CSS files and inline styles
  - Generates SHA256 hashes for all style content
  - Updates the production CSP configuration automatically
- **Integration**: Added to all build scripts (`build`, `build:signed`, `build:publish`, etc.)

## How It Works

### Development Mode
```typescript
'style-src-elem': [
  "'self'",
  'https://fonts.googleapis.com',
  'https://cdnjs.cloudflare.com', 
  'https://rsms.me',
  "'unsafe-inline'" // Allows all inline styles
]
```

### Production Mode
```typescript
'style-src-elem': [
  "'self'",
  'https://fonts.googleapis.com',
  'https://cdnjs.cloudflare.com', 
  'https://rsms.me',
  // Auto-generated hashes will be added here by build script
]
```

## Usage

### Development
```bash
npm run dev  # CSP is relaxed automatically
```

### Production Build
```bash
npm run build  # Automatically generates and applies CSP hashes
```

### Manual CSP Hash Generation
```bash
npm run generate-csp-hashes  # Run after building dist files
```

## Benefits

1. **Development Experience**: No more CSP violations blocking development
2. **Security**: Production builds maintain strict CSP with proper style hashes
3. **Automation**: No manual hash management required
4. **Maintainability**: Clear separation between dev and prod security policies

## Files Modified

- `src/electron/cspConfig.ts` - Relaxed development CSP
- `scripts/generate-csp-hashes.cjs` - Hash generation script
- `package.json` - Added script and updated build commands

## Testing

The fix has been tested with:
- ✅ Development mode runs without CSP violations
- ✅ Hash generation script works correctly
- ✅ Build process integration functions properly

## Troubleshooting

### If you still see CSP violations in development:

1. **Clear caches**: 
   ```bash
   rm -rf node_modules/.vite && rm -rf dist && rm -rf dist-electron
   npm run dev
   ```

2. **Check if you're in development mode**: The CSP relaxation only applies when `NODE_ENV=development`

3. **Add new hashes**: If you see a specific hash in the error message, add it to the development CSP in `src/electron/cspConfig.ts`

### Common CSP Error Patterns:

- **Script execution errors**: Add hash to `script-src` and `script-src-elem`
- **Style application errors**: Add hash to `style-src` and `style-src-elem`  
- **Vite plugin errors**: Usually resolved by adding `'unsafe-inline'` and clearing caches 