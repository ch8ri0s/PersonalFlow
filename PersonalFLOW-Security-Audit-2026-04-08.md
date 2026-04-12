# Rapport d'audit de sécurité — PersonalFLOW

**Application** : PersonalFLOW — CRM desktop privacy-first
**Stack** : Electron 41 · React 19 · TypeScript 5.9 · SQLite (SQLCipher) · Knowledge Graph
**Version auditée** : 0.5.3 — branche `feature/epic-a3-d1-close-out`
**Type d'audit** : Analyse statique du code source
**Date** : 8 avril 2026
**Classification** : Confidentiel

---

## 1. Résumé exécutif

### Contexte

Cet audit couvre l'intégralité du code source de PersonalFLOW, une application CRM desktop à architecture locale (privacy-first) basée sur Electron 41, React 19, TypeScript 5.9, SQLite chiffré (SQLCipher via `better-sqlite3-multiple-ciphers`) et un graphe de connaissance en trois tables (entities / relations / observations).

### Posture générale

**Le niveau de sécurité global est BON.** L'application met en œuvre la quasi-totalité des bonnes pratiques Electron recommandées par OWASP :

- Isolation de contexte activée, sandbox renderer, `nodeIntegration` désactivé
- CSP stricte en production (pas d'`unsafe-eval`, pas d'`unsafe-inline` sur `script-src`)
- Préload bridgé par allowlist explicite de canaux IPC
- Validation Zod systématique des entrées IPC
- Rate-limiting par canal via la factory de handlers
- OAuth conforme RFC 8252 avec PKCE et boucle locale `127.0.0.1`
- Stockage des secrets via `safeStorage` (DPAPI / Keychain / libsecret)
- Code SQL très majoritairement paramétrisé (80 % des appels `.prepare()` utilisent des placeholders `?`)

**Aucune vulnérabilité critique n'a été identifiée. Aucune injection SQL exploitable n'a été détectée. Aucun secret en dur n'a été trouvé.**

Deux vulnérabilités de sévérité élevée nécessitent une correction prioritaire, toutes deux concentrées sur la surface HTTP locale utilisée pour dialoguer avec l'extension Chrome LinkedIn et pour les redirections OAuth.

### Synthèse chiffrée

| Sévérité          | Nombre |
| ----------------- | ------ |
| 🔴 Critique       | 0      |
| 🟠 Élevé          | 2      |
| 🟡 Moyen          | 3      |
| 🟢 Faible         | 6      |
| ⚪ Informationnel | 3      |
| **Total**         | **14** |

### Principales conclusions

- **Deux faiblesses High sur le serveur HTTP local** : comparaison de token non constante en temps (timing attack) et absence de validation de l'en-tête `Host` (DNS rebinding). Chaînées, elles permettent à une page web malveillante d'accéder à l'API LinkedIn locale depuis un navigateur.
- **Un avertissement Medium sur la CSP de développement** (`unsafe-eval` actif en dev pour Vite HMR) et sur l'usage de `yaml.load()` en schéma non-safe pour les fichiers de notes utilisateur.
- **15 vulnérabilités rapportées par `npm audit`** (6 High, 9 Moderate), toutes en dépendances transitives ou de développement (vite, happy-dom, lodash, path-to-regexp, picomatch, yaml, hono). Impact production nul, impact poste de développeur réel.
- **Plusieurs faiblesses de défense en profondeur** (interpolation LIMIT/OFFSET, wildcards LIKE non échappés, noms de table interpolés) qui ne sont pas exploitables aujourd'hui mais créent une fragilité en cas de refactoring.

### Actions prioritaires

1. **Corriger immédiatement PF-SEC-001** (`timingSafeEqual`) et **PF-SEC-002** (validation `Host`) — moins d'une journée de travail cumulée.
2. Exécuter `npm audit fix` puis mettre à jour `vite` et `happy-dom`.
3. Remplacer `yaml.load()` par `yaml.load(..., { schema: yaml.CORE_SCHEMA })` dans `NoteFileService`.
4. Paramétriser `LIMIT`/`OFFSET` et échapper les wildcards `LIKE`.

---

## 2. Périmètre et méthodologie

### 2.1 Périmètre

- Processus principal Electron (`src/electron/**`, `src/main/**`)
- Préload et bridge IPC (`src/preload/**`, `src/main/preload.ts`)
- Handlers IPC migrés (`src/electron/handlers/migrated/**`, ~35 fichiers)
- Couche d'accès aux données (`src/repositories/**`, `src/services/kg/**`)
- Serveurs HTTP locaux (`linkedinApiServer`, `oauthCallbackServer`)
- Flux OAuth (`src/main/oauth/**`, `GmailService`, `LinkedInService`)
- Chiffrement base (`DatabaseEncryptionService`, `safeStorage`)
- Extension Chrome LinkedIn (`extensions/linkedin/**`)
- Renderer React : XSS, désérialisation, navigation, TipTap, DOMPurify
- Dépendances (`package.json`, `package-lock.json`, `npm audit`)

**Hors périmètre** : tests dynamiques sur app en exécution, audit binaires natifs précompilés, infrastructure de build/signature.

### 2.2 Méthodologie

Analyse statique en 4 sous-analyses parallélisées :

1. Configuration Electron et garde-fous fenêtre
2. Requêtes SQL et paramétrisation
3. Serveurs HTTP locaux, flux OAuth, cryptographie
4. Handlers IPC, vecteurs XSS, chaîne de dépendances

Chaque découverte vérifiée manuellement pour confirmer l'exploitation réelle et ajuster la sévérité.

**Référentiels** : OWASP Top 10 2021, OWASP ASVS 4.0, OWASP Electron Security, CWE Top 25 2024.

### 2.3 Scénarios d'attaque considérés

Injection SQL / FTS5 / JSON · XSS / désérialisation · Command injection · Path traversal · DNS rebinding · Timing attacks · Interception OAuth · Supply chain · Fuite de secrets · Auto-updater non vérifié.

---

## 3. Tableau récapitulatif des vulnérabilités

| ID         | Sévérité  | Titre                                                                     | Fichier                                          | CWE      |
| ---------- | --------- | ------------------------------------------------------------------------- | ------------------------------------------------ | -------- |
| PF-SEC-001 | 🟠 Élevé  | Timing attack dans la comparaison du token de session LinkedIn API        | `src/electron/linkedinApiServer.ts:165`          | CWE-208  |
| PF-SEC-002 | 🟠 Élevé  | Absence de validation `Host` sur les serveurs HTTP locaux (DNS rebinding) | `linkedinApiServer.ts`, `oauthCallbackServer.ts` | CWE-350  |
| PF-SEC-003 | 🟡 Moyen  | CSP de développement autorise `unsafe-eval`                               | `src/electron/windowManager.ts:54-64`            | CWE-95   |
| PF-SEC-007 | 🟡 Moyen  | `yaml.load()` en schéma non-safe sur fichiers utilisateur                 | `src/services/kg/NoteFileService.ts:97`          | CWE-502  |
| PF-SEC-012 | 🟡 Moyen  | Vulnérabilités transitives (`npm audit`: 6 high / 9 moderate)             | `package-lock.json`                              | CWE-1104 |
| PF-SEC-004 | 🟢 Faible | `LIMIT`/`OFFSET` construits par interpolation de chaîne                   | `EntityQueryBuilder.ts:232-238`                  | CWE-89   |
| PF-SEC-005 | 🟢 Faible | Wildcards `LIKE` non échappés                                             | `FullTextSearchService.ts:88`                    | CWE-20   |
| PF-SEC-006 | 🟢 Faible | Sanitiseur FTS5 sans limite de longueur/cardinalité                       | `FullTextSearchService.ts:66-78`                 | CWE-1284 |
| PF-SEC-008 | 🟢 Faible | `openExternal` accepte `http://` vers hôtes arbitraires                   | `systemHandlers.ts:19-37`                        | CWE-939  |
| PF-SEC-009 | 🟢 Faible | Pas de rate-limiting sur serveur OAuth callback                           | `oauthCallbackServer.ts`                         | CWE-307  |
| PF-SEC-013 | 🟢 Faible | Dépendance alpha : `sqlite-vec@0.1.7-alpha.2`                             | `package.json`                                   | CWE-1104 |
| PF-SEC-010 | ⚪ Info   | Interpolation du nom de table dans `BaseRepository` (def. en profondeur)  | `BaseRepository.ts`                              | CWE-89   |
| PF-SEC-011 | ⚪ Info   | Clé SQLCipher interpolée dans `PRAGMA` (API canonique)                    | `DatabaseEncryptionService.ts`                   | —        |
| PF-SEC-014 | ⚪ Info   | Validation de frame émetteur IPC non forcée                               | `ipcHandlerFactory.ts`                           | CWE-346  |

---

## 4. Détail des vulnérabilités

### PF-SEC-001 — Timing attack dans la comparaison du token de session

**Sévérité** : 🟠 Élevé · **CWE** : CWE-208
**Localisation** : `src/electron/linkedinApiServer.ts:165-168`

**Description.** Le serveur HTTP local valide `X-PF-Token` en utilisant l'égalité stricte (`===`). La comparaison de chaînes court-circuite au premier octet différent, produisant un canal latéral temporel mesurable.

**Code concerné :**

```typescript
function validateAuthToken(req: IncomingMessage): boolean {
  const token = req.headers['x-pf-token'];
  return typeof token === 'string' && token === sessionToken;
}
```

**Scénario d'exploitation.** Un attaquant capable de joindre le serveur loopback (extension Chrome malveillante, page web exploitant PF-SEC-002 via DNS rebinding, autre processus local) soumet des tokens candidats en mesurant la latence. Avec suffisamment d'échantillons, le bon token est récupéré octet par octet, contournant la protection et autorisant l'appel des routes LinkedIn.

**Impact.** Contournement complet de l'authentification du bridge LinkedIn. Chaîné avec PF-SEC-002, permet une attaque cross-origin depuis un navigateur.

**Correctif :**

```typescript
import { timingSafeEqual } from 'crypto';

function validateAuthToken(req: IncomingMessage): boolean {
  const raw = req.headers['x-pf-token'];
  if (typeof raw !== 'string') return false;
  const a = Buffer.from(raw);
  const b = Buffer.from(sessionToken);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
```

---

### PF-SEC-002 — Absence de validation `Host` (DNS rebinding)

**Sévérité** : 🟠 Élevé · **CWE** : CWE-350
**Localisation** : `src/electron/linkedinApiServer.ts`, `src/electron/oauthCallbackServer.ts:92-150`

**Description.** Les deux serveurs HTTP locaux sont liés à `127.0.0.1` mais ne valident jamais l'en-tête `Host`. Electron/Chromium applique la SOP sur `fetch` vers `127.0.0.1`, mais une attaque DNS rebinding transforme un onglet navigateur en client same-origin implicite du serveur local.

**Code concerné :**

```typescript
server = createServer((req, res) => {
  const url = new URL(req.url || '', `http://localhost:${assignedPort}`);
  // aucune validation Host
});
server.listen(port, '127.0.0.1');
```

**Scénario d'exploitation.**

1. Victime visite `evil.com`
2. TTL DNS expire, `evil.com` rebinde vers `127.0.0.1`
3. JS appelle `fetch('http://evil.com:<port>/oauth/callback?code=...&state=...')` ou routes LinkedIn
4. Navigateur considère l'origine identique, relaie la requête au serveur local avec tout `X-PF-Token` récupéré via PF-SEC-001

**Impact.** Accès cross-origin distant aux endpoints locaux : interception OAuth, altération de contacts, exfiltration du token de session.

**Correctif :**

```typescript
const ALLOWED_HOSTS = new Set([
  `127.0.0.1:${port}`,
  `[::1]:${port}`,
  `localhost:${port}`,
]);

server = createServer((req, res) => {
  const host = String(req.headers.host || '');
  if (!ALLOWED_HOSTS.has(host)) {
    res.writeHead(421, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Misdirected request' }));
    return;
  }
  // ... suite
});
```

---

### PF-SEC-003 — CSP de développement autorise `unsafe-eval`

**Sévérité** : 🟡 Moyen · **CWE** : CWE-95
**Localisation** : `src/electron/windowManager.ts:54-64`

**Description.** La CSP dev ajoute `script-src 'self' 'unsafe-inline' 'unsafe-eval'` pour le HMR Vite. Combinée à `webSecurity: !isDev`, cela produit un build dev nettement moins protégé que la production. Acceptable en soi, mais la détection `isDev` devient critique : une seule erreur d'inversion shipperait `unsafe-eval` en production.

**Correctif.** Ajouter une assertion runtime qui lève une exception si `unsafe-eval` apparaît dans un build packagé + un test CI qui parse la CSP du build production et échoue sur toute directive `unsafe-*`.

---

### PF-SEC-007 — `yaml.load()` en schéma non-safe sur fichiers utilisateur

**Sévérité** : 🟡 Moyen · **CWE** : CWE-502
**Localisation** : `src/services/kg/NoteFileService.ts:97`

**Description.** `js-yaml` expose `yaml.load()` qui accepte le schéma YAML 1.2 complet. `NoteFileService` parse la frontmatter YAML de fichiers Markdown situés dans le répertoire de notes utilisateur — tout fichier importé, synchronisé ou déposé dans ce répertoire est non fiable.

**Scénario.** `js-yaml` 4.1.1 bloque les tags fonctions par défaut, pas de RCE immédiate. Reste un vecteur DoS par collections profondément imbriquées (`GHSA-48c2-rrv3-qjmp`). Expose également au risque d'un futur CVE de `js-yaml`.

**Correctif :**

```typescript
import yaml from 'js-yaml';
const data = yaml.load(match[1], {
  schema: yaml.CORE_SCHEMA,
  json: true,
}) as Partial<NoteFileMetadata>;
```

---

### PF-SEC-012 — Vulnérabilités transitives (`npm audit`)

**Sévérité** : 🟡 Moyen · **CWE** : CWE-1104
**Localisation** : `package-lock.json`

**Description.** `npm audit` rapporte 15 vulnérabilités (6 High, 9 Moderate), toutes en dépendances transitives ou de développement :

```
lodash          <=4.17.23    high   GHSA-r5fr-rjxr-66jc, GHSA-f23m-r3pf-42rh
path-to-regexp  8.0.0-8.3.0  high   GHSA-j3q9-mxjg-w52f, GHSA-27v5-c462-wpq7 (ReDoS)
picomatch       <=2.3.1      high   GHSA-3v7f-55p6-f55p, GHSA-c2c7-rcm5-vvqj
vite            7.0.0-7.3.1  high   GHSA-4w7w-66w2-5vf9, GHSA-v2wj-q39q-566r,
                                    GHSA-p9ff-h696-f583 (arbitrary file read via WS)
happy-dom       *            high   GHSA-w4gp-fjgq-3q4g, GHSA-6q6h-j7hj-3r64 (RCE)
hono            <=4.12.11    mod    5 advisories
yaml            1.x / 2.x    mod    GHSA-48c2-rrv3-qjmp
```

**Scénario.** `vite` `GHSA-p9ff-h696-f583` (lecture de fichiers arbitraires via WebSocket du dev server) et `happy-dom` `GHSA-6q6h-j7hj-3r64` (RCE via noms d'export non sanitisés) affectent directement le poste de développeur.

**Impact.** Aucun impact runtime production connu. Risque matériel sur le poste développeur. Risque de régression supply-chain.

**Correctif.** `npm audit fix` + Dependabot/Renovate cadence hebdomadaire.

---

### PF-SEC-004 — `LIMIT`/`OFFSET` construits par interpolation

**Sévérité** : 🟢 Faible (défense en profondeur) · **CWE** : CWE-89
**Localisation** : `src/services/kg/query/EntityQueryBuilder.ts:232-238`

**Description.** `buildLimitClause` concatène `limit` et `offset` directement dans la SQL. Tous les call sites actuels passent par des contrats Zod (`src/contracts/contacts.ts:113-114`) qui contraignent à des entiers bornés, donc **non exploitable aujourd'hui**. Reste une fragilité : tout nouveau caller qui contournerait les contrats réouvrirait un vecteur SQLi.

**Code concerné :**

```typescript
private buildLimitClause(options?: EntityQueryOptions): string {
  if (!options?.limit) return '';
  const limit  = options.limit;
  const offset = options.offset ?? 0;
  return `LIMIT ${limit} OFFSET ${offset}`;  // ← non borné
}
```

**Correctif :**

```typescript
private buildLimitClause(options?: EntityQueryOptions)
  : { clause: string; params: number[] } {
  if (!options?.limit) return { clause: '', params: [] };
  const limit  = Math.min(Math.max(1, options.limit | 0), 1000);
  const offset = Math.max(0, (options.offset ?? 0) | 0);
  return { clause: 'LIMIT ? OFFSET ?', params: [limit, offset] };
}
```

---

### PF-SEC-005 — Wildcards `LIKE` non échappés

**Sévérité** : 🟢 Faible · **CWE** : CWE-20
**Localisation** : `FullTextSearchService.ts:88`, `EntitySearchService.ts:172-177`

**Description.** L'entrée utilisateur est encapsulée dans `%...%` sans échapper `_` et `%`. Pas une injection (paramètres liés correctement) mais permet des patterns pathologiques qui causent des scans quadratiques.

**Code concerné :**

```typescript
const pattern = `%${query}%`; // _ et % restent méta-caractères
```

**Scénario.** DoS via patterns `%a%a%a%a%…` forçant SQLite en backtracking quadratique.

**Correctif :**

```typescript
function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => '\\' + c);
}
const pattern = '%' + escapeLike(query) + '%';
// SQL: ... LIKE ? ESCAPE '\'
```

---

### PF-SEC-006 — Sanitiseur FTS5 sans limite de longueur/cardinalité

**Sévérité** : 🟢 Faible · **CWE** : CWE-1284 / CWE-400
**Localisation** : `FullTextSearchService.ts:66-78`

**Description.** `sanitizeFtsQuery` double-quote correctement les tokens mais n'impose aucune limite de nombre ou de longueur. Une requête unique peut produire un `MATCH` de taille non bornée → DoS local.

**Correctif :**

```typescript
if (tokens.length > 50) throw new Error('query too broad');
for (const t of tokens) {
  if (t.length > 100) throw new Error('token too long');
}
```

---

### PF-SEC-008 — `openExternal` accepte `http://` vers hôtes arbitraires

**Sévérité** : 🟢 Faible · **CWE** : CWE-939
**Localisation** : `src/electron/handlers/migrated/systemHandlers.ts:19-37`

**Description.** Le schéma Zod autorise `http:` sans contrainte d'hôte. Utilisé pour les redirections OAuth locales mais le schéma ne limite pas `http:` à loopback.

**Correctif :**

```typescript
.refine((url) => {
  const parsed = new URL(url);
  if (parsed.protocol === 'http:') {
    return ['127.0.0.1', '::1', 'localhost'].includes(parsed.hostname);
  }
  return ['https:', 'mailto:', 'tel:'].includes(parsed.protocol);
})
```

---

### PF-SEC-009 — Pas de rate-limiting sur serveur OAuth callback

**Sévérité** : 🟢 Faible · **CWE** : CWE-307
**Localisation** : `src/electron/oauthCallbackServer.ts`

**Description.** Contrairement au serveur LinkedIn API, le serveur OAuth callback n'a pas de rate-limit. Combiné à PF-SEC-002, peut être inondé via rebinding.

**Correctif.** Limiteur simple (10 req/min/client) + fermeture après callback réussi ou timeout 30 s.

---

### PF-SEC-013 — Dépendance alpha `sqlite-vec@0.1.7-alpha.2`

**Sévérité** : 🟢 Faible · **CWE** : CWE-1104
**Localisation** : `package.json`

**Description.** Alpha sans garantie de stabilité d'API ni de SLA sécurité. Utilisé pour la recherche vectorielle du Knowledge Graph.

**Correctif.** Épingler version exacte, surveiller 1.0, ajouter test d'intégration sur le chemin vectoriel.

---

### PF-SEC-010 — Interpolation du nom de table dans `BaseRepository`

**Sévérité** : ⚪ Informationnel · **CWE** : CWE-89
**Localisation** : `src/repositories/BaseRepository.ts:237, 251, 276, 331, 350, 362, 374`

**Description.** `findAll`, `findOne`, `findBy`, `deleteBy`, `count`, `exists`, `rawQuery` interpolent `this.tableName` dans la SQL. `tableName` est défini par les sous-classes via littéraux (jamais entrée utilisateur), non atteignable. `updateBy()` valide via `SecurityValidator.validateTableName()` — les autres non.

**Correctif.** Validation au constructeur :

```typescript
constructor(db: DatabaseService, tableName: string) {
  SecurityValidator.validateTableName(tableName);
  this.tableName = tableName;
}
```

---

### PF-SEC-011 — Clé SQLCipher interpolée dans `PRAGMA`

**Sévérité** : ⚪ Informationnel
**Localisation** : `src/services/database/security/DatabaseEncryptionService.ts:115, 134`

**Description.** La clé est formatée dans `PRAGMA key = "x'<hex>'"`. Les statements `PRAGMA` SQLite n'acceptent pas de paramètres liés — c'est l'**API canonique** de SQLCipher. `attachedDbAlias` est une constante compile-time. **Aucune action requise.**

Optionnellement : nettoyer le buffer intermédiaire après usage et s'assurer que le hex n'est jamais loggé.

---

### PF-SEC-014 — Validation de frame émetteur IPC non forcée

**Sévérité** : ⚪ Informationnel · **CWE** : CWE-346
**Localisation** : `src/electron/handlers/ipcHandlerFactory.ts`

**Description.** Les handlers IPC reçoivent `IpcMainInvokeEvent` mais la factory ne vérifie pas `event.senderFrame`. Atténué aujourd'hui : aucun `<webview>`, `BrowserView` ou `BrowserWindow` enfant n'existe. Si cela change, des canaux sensibles (consentement privacy, export paramètres) pourraient être invoqués depuis une frame moins fiable.

**Correctif.** Wrapper dans la factory :

```typescript
function assertMainFrame(event: IpcMainInvokeEvent) {
  const frame = event.senderFrame;
  if (!frame || frame.parent) throw new SecurityError('Untrusted frame');
  if (
    frame.url &&
    !frame.url.startsWith('file://') &&
    !frame.url.startsWith('http://localhost:3003')
  ) {
    throw new SecurityError('Unexpected frame URL');
  }
}
```

---

## 5. Recommandations générales

### 5.1 Hygiène de code

- Interdire l'interpolation de chaînes dans toute requête SQL via règle ESLint custom (pas de template literal dans les arguments de `.prepare()` / `.exec()`)
- Généraliser `timingSafeEqual` pour toute comparaison de secret
- Poser une assertion de frame émetteur dans la factory IPC
- Standardiser sur un schéma YAML explicite (`CORE_SCHEMA`) et interdire `yaml.load()` nu via ESLint
- Centraliser l'échappement `LIKE` dans une fonction utilitaire
- Validation constructeur-time de `tableName` dans toutes les sous-classes de `BaseRepository`

### 5.2 CI / CD

- Intégrer `npm audit --audit-level=high` comme étape bloquante du pipeline
- Test automatisé qui parse la CSP du build production et échoue sur toute directive `unsafe-*`
- Test qui vérifie `webPreferences` en production : `nodeIntegration === false`, `contextIsolation === true`, `sandbox === true`, `webSecurity === true`
- Générer un SBOM (CycloneDX) à chaque release
- Activer Dependabot ou Renovate avec cadence hebdomadaire, scope transitif inclus
- Signer toutes les releases et vérifier la signature côté auto-updater

### 5.3 Dépendances

- Corriger immédiatement les vulnérabilités `vite` et `happy-dom` (sécurité du poste développeur)
- Planifier la sortie de l'alpha `sqlite-vec` (épingler, surveiller 1.0)
- Envisager `bcrypt` natif si le hash de mot de passe devient un chemin chaud
- Vérifier que tous les scripts `postinstall` sont déterministes et hors-réseau

### 5.4 Surveillance et réponse

- Activer le journal d'audit IPC (`securityConfig.ts` liste déjà les canaux sensibles), rotation + taille plafonnée, pas de télémétrie sortante
- Publier un `SECURITY.md` avec processus de divulgation responsable
- Audit de sécurité équivalent à chaque majeure ou annuellement

---

## 6. Annexes

### 6.1 Constatations positives notables

- **OAuth RFC 8252** : PKCE SHA-256, `state` via `crypto.randomBytes(32)`, loopback `127.0.0.1`, port dynamique, navigateur système, `state` usage unique avec expiration
- **Aucun `Math.random()` en contexte sécurité** — tous les tokens/IDs utilisent `crypto.randomBytes()` ou `randomUUID()`
- **Aucun `eval` / `new Function` / `setTimeout(string)`** détecté
- **Aucun secret en dur** (`sk_`, `AKIA`, `client_secret`, `api_key`)
- **`shell.openExternal`** validé par schéma Zod avec allowlist de protocoles, blocage `mailto:` avec query string
- **Path traversal protégé** dans `bulkImportHandlers` via `fs.realpathSync()` + `assertPathWithinHome()`
- **`execFile`** utilisé à la place de `exec` dans `applescript-executor.ts`
- **`parseJsonBody`** impose 1 MB max
- **CORS strict** sur serveur LinkedIn API : uniquement origines `chrome-extension://`
- **Auto-updater** : GitHub provider HTTPS, `autoDownload: false`, SHA-512
- **DOMPurify** utilisé avec config restrictive, une seule occurrence de `dangerouslySetInnerHTML` centralisée
- **TipTap** sans extensions risquées (pas de `Link` `javascript:`, pas de passthrough HTML)
- **Single-instance lock** pour prévenir attaques via second-instance deep links

### 6.2 Cartographie des canaux IPC

```
kg:entity:*      kg:relation:*    kg:search:*
kg:workflow:*    kg:settings:*    kg:user:*
kg:privacy:*     kg:duplicate:*   kg:merge:*
kg:gmail:*       kg:linkedin:*    kg:system:*
bulk-import:*    export:*         update:*
macContacts:*
```

Audit-loggés : `settings:update`, `user:delete`, `privacy:grantConsent`, `privacy:revokeConsent`, `gmail:disconnect`, `linkedin:disconnect`, `settings:exportDatabase`.

### 6.3 Configuration Electron (conforme)

```typescript
webPreferences: {
  nodeIntegration: false,       // conforme
  contextIsolation: true,       // conforme
  sandbox: true,                // conforme
  webSecurity: !isDev,          // OK prod — risque dev accepté
  preload: resolvePreloadPath(),
}
```

### 6.4 CSP de production (conforme)

```
default-src 'self'
script-src 'self'
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com
img-src 'self' data: blob:
font-src 'self' data: https://fonts.gstatic.com
connect-src <allowlist>
worker-src 'self' blob:
object-src 'none'
base-uri 'self'
form-action 'self'
frame-ancestors 'none'
upgrade-insecure-requests
```

### 6.5 Références

- OWASP Top 10 2021 — https://owasp.org/Top10/
- OWASP Electron Security — https://github.com/doyensec/electronegativity
- RFC 8252 OAuth 2.0 for Native Apps
- CWE-208 Observable Timing Discrepancy
- CWE-350 DNS Rebinding
- CWE-89 SQL Injection
- CWE-502 Deserialization of Untrusted Data

---

**Fin du rapport.** Audit statique réalisé le 8 avril 2026. Document confidentiel — équipe PersonalFLOW. Nouvel audit recommandé après toute modification majeure de l'architecture ou annuellement.
