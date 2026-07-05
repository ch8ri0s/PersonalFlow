# PersonalFLOW — Audit technique du code (performance & dette technique)

**Date** : 2026-07-05
**Périmètre** : intégralité du dépôt (`src/` ~2 000 fichiers TS/TSX, ~340 k lignes ; `extensions/` ; configuration ; dépendances). Modules critiques lus en profondeur : services KG, workflows de déduplication/merge, repositories + migrations, processus principal Electron + handlers IPC, couche données React, composants, infrastructure IA/plugins.
**Méthode** : inspection parallèle par module, puis contre-vérification manuelle de chaque constat à fort impact dans le code (extraits et lignes cités). Chaque point porte un niveau de confiance : **Vérifié** (code lu, reproductible par lecture) ou **Hypothèse** (dépend d'un contexte d'exécution non confirmé). Les points non justifiables ont été retirés ou requalifiés (section finale).
**Hors périmètre (à la demande)** : toute analyse de sécurité — les signaux repérés sont listés en une ligne, sans analyse.

---

## 1. Synthèse

Le code est **propre en surface mais porteur de problèmes structurels récurrents**. Les métriques classiques sont bonnes (duplication ligne-à-ligne 0,55 % selon jscpd, zéro dépendance circulaire sur 2 020 fichiers, pragmas SQLite bien choisis, pagination serveur correcte) — mais elles ne voient pas le vrai problème : **des implémentations parallèles complètes, générées à des époques différentes et jamais supprimées** (3 pipelines de déduplication, 3 pipelines d'embeddings, 3 générations d'accès aux données côté renderer, hooks et composants jumeaux). S'y ajoutent **des contournements fondés sur une prémisse fausse** (un « bug better-sqlite3 » inexistant qui a déplacé le filtrage SQL vers JavaScript, cassant pagination et index) et **des chaînes fonctionnelles entières silencieusement mortes** (la recherche vectorielle n'est jamais branchée, le worker IA n'est jamais appelé), masquées par une gestion d'erreurs qui avale. Plusieurs **bugs d'intégrité de données avérés** en découlent — ils sont en tête de la liste de dette.

---

## 2. Problèmes de performance (impact fort → faible)

### P1 — Recherche d'entités : full-table scan + filtre de type + pagination en JavaScript — **Vérifié**
- **Où** : `src/repositories/entity/EntityQueryRepository.ts:283` (`searchByEntityQuery`) et `:365-381` (`applyManualFilters`), appelé par `EntitySearchService.ts:181`.
- **Problème** : la requête de base est `SELECT * FROM entities WHERE is_current = 1` — **toutes** les entités courantes sont matérialisées (y compris le BLOB `embedding` ~1,5 Ko et le JSON `properties` par ligne), puis le filtre de type est appliqué en JS (`filtered.filter(row => types.includes(row.type))` sous un commentaire « CRITICAL WORKAROUND: better-sqlite3-multiple-ciphers has a bug ») et la pagination via `slice()`. Les index `idx_entities_type*` sont contournés. Le même fichier utilise pourtant `WHERE type = ?` en SQL sans problème (`findByJsonProperty:399`).
- **Impact** : fort — c'est le chemin de recherche principal ; à 10 k entités, ~15 Mo lus et décodés par requête, en synchrone sur le processus principal (better-sqlite3), donc gel de toute l'application.
- **Correction** : vérifier la prétendue anomalie du driver sur la version actuelle (aucune référence d'issue n'est citée) ; remettre filtre de type + LIMIT/OFFSET en SQL ; liste de colonnes explicite sans `embedding`.

### P2 — Vue graphe : la table `relations` entière est chargée et sérialisée sur IPC — **Vérifié**
- **Où** : `src/renderer/src/components/RelationshipGraph/graphDataFetcher.ts:45` (`relationDirectClient.query({})`) → `src/repositories/relation/RelationQueryRepository.ts:132-165` (`queryRelations`).
- **Problème** : aucune limite par défaut ; `SELECT * FROM relations WHERE 1=1` en synchrone, mapping par ligne, puis sérialisation IPC du tout. Dans un schéma KG-first où emails/téléphones/postes/tags sont des relations, c'est la plus grosse table de la base. **Bug associé** : quand une `limit` est fournie, `LIMIT` s'applique en SQL **avant** le filtre `is_current` fait en JS (`filterCurrentRows`, ligne 162) → pages silencieusement incomplètes dès qu'une ligne soft-deleted tombe dans la page.
- **Impact** : fort (gel de l'app à l'ouverture du graphe, croissant avec les données) ; le bug de pagination est une perte de résultats avérée.
- **Correction** : limite par défaut + maximale côté repository ; `is_current = 1` en SQL ; requête d'arêtes allégée dédiée au graphe (`SELECT from_entity_id, to_entity_id, relation_type`).

### P3 — Chaîne vectorielle : le coût est payé, le bénéfice est nul — **Vérifié**
- **Où** :
  - `src/repositories/RepositoryManager.ts:19,78` : `vectorRepository` est déclaré, retourné, remis à `undefined`… mais **jamais assigné** dans `initialize()`. `getVectorRepository()` retourne toujours `null`.
  - `src/services/kg/search/SemanticSearchService.ts:89-120` : `semanticSearch` exige `this.vectorRepository` → **retourne toujours `[]`** en production, avec un simple `logger.warn`. C'est le chemin utilisé par le chat, la recherche hybride, le NL query et le handler IPC `kg:search:semantic`.
  - Aucune migration ne crée `vec_entities` (42 migrations vérifiées) ; `SqliteVecRepository` n'est instancié nulle part dans `src/` ; le scan linéaire de repli (`transformers/search/VectorSearchService.ts:54` → `findWithEmbeddings()`) n'a lui non plus **aucun appelant de production**.
  - Pendant ce temps, le pipeline d'embeddings (Story 45) génère et stocke consciencieusement un vecteur 384-dim pour chaque entité — CPU dépensé pour des données que rien ne consomme.
  - `src/services/kg/intelligence/DuplicationIntelligenceService.ts:262-283` : le scan de doublons « intelligence » **régénère** les embeddings un par un (N passes de modèle séquentielles en main process) puis compare en O(N²), au lieu de lire les BLOBs déjà stockés.
- **Impact** : fort — une fonctionnalité annoncée est inopérante sans erreur visible, et l'inférence est payée deux fois (stockage jamais lu + régénération au scan).
- **Correction** : décider — soit brancher réellement `SqliteVecRepository` (migration `vec_entities` + écriture synchronisée + instanciation dans `RepositoryManager`), soit supprimer la pile et faire lire les BLOBs stockés par le scan de doublons. Dans le chemin mort, la conversion de seuil `1/threshold - 1` (`SemanticSearchService.ts:160-163`) contredit la formule documentée du repository (`2*(1-similarité)`) — à corriger si le chemin est réactivé.

### P4 — Déduplication : pipeline entièrement synchrone sur le processus principal, re-normalisation par paire, cap silencieux — **Vérifié** (durée maximale : hypothèse selon volume)
- **Où** : `src/services/kg/workflows/deduplication/orchestration/ComparisonService.ts:163-166`, `ContactDeduplicationStrategy.ts:586-588`, `DeduplicationService.ts:141-146`, `orchestration/DeduplicationOrchestrator.ts:431-436`, handlers `duplicateHandlers.ts:57,144`.
- **Problème** : (a) la phase de comparaison repart des entités **brutes** et re-normalise les deux entités de chaque paire — y compris la génération de clés de dédup par **SHA-256** — alors que la phase de pré-traitement a déjà produit `normalizedFields` ; (b) boucle serrée fuzzball + double-metaphone sans aucun point de yield ni worker → l'event loop du main process (donc tout l'IPC) est bloqué pendant le scan ; (c) les paires candidates au-delà de **1 000** sont silencieusement tronquées (`maxCandidates`), sans indicateur `truncated` — à quelques milliers de contacts, un seul bloc `lastname_initial` de 46 personnes produit déjà ~1 035 paires : l'utilisateur voit « scan terminé » sur des résultats incomplets.
- **Impact** : fort (gel UI + résultats faux négatifs silencieux).
- **Correction** : passer les entités déjà normalisées à la comparaison ; déplacer la comparaison dans un worker (le pattern `worker_threads` existe déjà dans `EntityEmbeddingService`) ou au minimum chunker avec `setImmediate` ; remonter un drapeau de troncature dans le résultat.

### P5 — Traversées réseau en N+1 (une requête SQL par nœud visité) alors que l'équivalent CTE existe — **Vérifié**
- **Où** : `src/services/kg/search/NetworkSearchService.ts:599` (DFS récursif, profondeur par défaut **6**), `:446` (BFS), `:283-318` ; BFS dupliqué dans `src/services/kg/relationship/RelationshipNetworkService.ts:237-240`.
- **Problème** : chaque nœud visité déclenche sa propre requête (`getConnectionsForPathFinding(currentId)`), chacune payant en plus les 6 passes regex de `normalizeSQL` du monitoring (`utils/performanceMonitor.ts:208-218`). Le même fichier documente le correctif dans `getNetwork` (`RelationshipNetworkService.ts:256-263`) : « Old BFS: Depth 3 = 1,111 queries; New CTE: 1 query » — appliqué à un chemin mais pas aux autres.
- **Impact** : moyen-fort (recherche de chemin entre contacts = potentiellement des milliers de requêtes synchrones).
- **Correction** : CTE récursive pour la recherche de chemin, ou chargement unique de la table de relations en mémoire (trivial au volume réel) ; supprimer l'implémentation BFS dupliquée.

### P6 — Surcoût fixe sur chaque appel IPC : regex recompilées + double sérialisation du payload — **Vérifié**
- **Où** : `src/electron/handlers/ipcHandlerFactory.ts:139-158` ; `src/electron/handlers/securityConfig.ts:147-156` et `:207-211`.
- **Problème** : à **chaque** invocation, la whitelist (~40 patterns) reconstruit une `new RegExp` par pattern pour un canal pourtant constant depuis `register()` ; puis `calculatePayloadSize` fait `JSON.stringify(payload)` + `new Blob([serialized])` — jusqu'à 2 × 10 Mo de copies pour les imports en masse — en plus de la désérialisation structured-clone déjà faite par Electron. Multiplié par 286 handlers.
- **Impact** : moyen-fort (taxe généralisée sur le chemin le plus fréquenté de l'app).
- **Correction** : valider la whitelist une fois à l'enregistrement ; précompiler les regex ; `Buffer.byteLength` et mesure conditionnelle.

### P7 — `PRAGMA integrity_check` complet, synchrone, à chaque démarrage, dans la phase critique — **Vérifié**
- **Où** : `src/main/initialization/InitializationManager.ts:436-440`, appelé depuis `initializeCriticalOnly()` qui bloque l'enregistrement des handlers (`main/index.ts:192-199`).
- **Problème** : `integrity_check` parcourt toutes les pages de la base ; le temps de démarrage croît linéairement avec la taille de la base, fenêtre déjà visible.
- **Correction** : `PRAGMA quick_check`, ou vérification complète différée/planifiée hors phase critique.

### P8 — Index partiels dont le prédicat ne correspond à aucune requête + amplification d'écriture — **Vérifié**
- **Où** : migrations `20251001…`, `20251004192346…`, `20251023…`, `20251026…`, `20251108…` (ex. `CREATE INDEX idx_relations_from_type ON relations(from_entity_id, relation_type) WHERE deleted_at IS NULL`).
- **Problème** : la quasi-totalité des index « performance » sont partiels sur `WHERE deleted_at IS NULL`, mais les requêtes des repositories filtrent `is_current = 1` (ou filtrent en JS, cf. P1/P2) et n'incluent jamais `deleted_at IS NULL` — SQLite n'utilise un index partiel que si le WHERE de la requête implique syntaxiquement son prédicat : ces index sont donc ignorés. En parallèle, ~30 index sur `entities` (dont des covering embarquant le JSON `properties`, et l'email indexé **trois** fois par trois migrations successives) ralentissent chaque écriture pour un bénéfice de lecture nul sur les chemins chauds.
- **Impact** : moyen-fort (les requêtes retombent sur les index mono-colonne ; écritures pénalisées).
- **Correction** : re-clé des index partiels sur `WHERE is_current = 1` ; suppression des variantes redondantes et des covering avec `properties` dans une migration de consolidation.

### P9 — Couche données renderer : readiness par montage, aucune déduplication de requêtes, tempête de refetchs, fetchs redondants — **Vérifié** (sauf mention)
- **Où / quoi** :
  - `src/renderer/src/hooks/app/useServiceReadiness.ts:107-117,277-281` : tout l'état est local à l'instance — chaque hook consommateur relance sa propre boucle de retry IPC `isServicesReady()` (jusqu'à 10 tentatives) **à chaque montage**, y compris à chaque navigation, longtemps après le démarrage. ≥ 4 instances indépendantes sur la seule page Contacts.
  - `src/renderer/src/services/unifiedData/UnifiedDataFacade.ts:59-76` : aucune déduplication des requêtes in-flight — deux composants montant la même requête avant la première réponse font deux IPC.
  - `useUnifiedData.ts:221-233` + `UnifiedDataSubscriptionManager.ts:89-91` + `entityHandlers.ts:38-46` : chaque `kg:change` (émis **par entité** côté main) déclenche un refetch complet de liste, sans coalescing — un merge/restore de N contacts = N refetchs complets (mécanisme vérifié ; le comportement exact du bulk-import CSV est une **hypothèse**).
  - `CompanyFilterDropdown.tsx:45` : `useCompanies(undefined, undefined, { limit: 10000 })` ; `pages/contacts/useContactsLogic.ts:148` : fetch **illimité** de toutes les sociétés uniquement pour résoudre le nom d'un filtre (lignes 168-175) — deux fetchs complets concurrents à chaque montage de la page Contacts, jamais partagés (la clé de cache inclut limit/offset).
- **Impact** : moyen (latence par navigation, IPC redondant, refetchs en rafale sur opérations de masse).
- **Correction** : singleton module-level pour la readiness ; `Map<cacheKey, Promise>` des requêtes en cours dans la facade ; debounce/coalescing des `kg:change` ; lookup unitaire pour le nom de société.

### P10 — Import CSV : fichier lu et parsé deux fois en synchrone, N+1 recherches de doublons, INSERT hors transaction — **Vérifié**
- **Où** : `src/services/kg/workflows/helpers/BulkImportCSV.ts:267-294` (double `readFileSync` + double `Papa.parse` complet), `bulkImport/BulkImportEngine.ts:187-247` (recherche de doublon par ligne), `DuplicateScanService.ts:353-380` et `duplicateReview/DuplicateGroupBuilder.ts:113-139` (INSERT par ligne en autocommit, rebuild des groupes non atomique).
- **Impact** : moyen (blocage main process doublé sur gros CSV ; 5-10 k requêtes de recherche pour 5 k lignes ; fsync par ligne).
- **Correction** : réutiliser le parse du preview ; index en mémoire des emails/noms existants (le pattern existe déjà dans `ScanSkipCache`) ; envelopper les boucles d'INSERT dans `db.transaction`.

### P11 — Cache de prepared statements contourné sur les requêtes relations les plus fréquentes — **Vérifié**
- **Où** : `src/repositories/helpers/RelationSearchHelper.ts:98-99` (et 133, 165, 181, 195, 215, 244) : `rawDb.prepare(sql).all(...)` à chaque appel, alors que `BaseRepository.prepare()` (`BaseRepository.ts:40-49`) implémente un cache LRU exactement pour cela (better-sqlite3 ne met pas en cache automatiquement).
- **Correction** : passer les méthodes liées `executeQuery`/`executeQueryOne` au helper.

### P12 — Divers vérifiés, impact faible à modéré
- Settings lus via requêtes KG sur propriétés JSON, **sans aucun cache**, avec double requête de fallback (`AppSettingsService.ts:64-89`) ; logs `JSON.stringify(params, null, 2)` au niveau info sur chaque update (`settingsHandlers.ts:98-159`).
- Logging structuré **O(n) sur tout le dataset** au niveau info à chaque scan de dédup, PII incluses (`DeduplicationOrchestrator.ts:285-293,410-421`).
- Extension Chrome : `checkHealth()` (GET /health + GET /auth) avant **chaque** opération, jusqu'à 6+ requêtes pour une sauvegarde, alors que le retry 401 existe déjà (`extensions/linkedin/utils/api-client.js:87-189`).
- Export de base : `fs.copyFileSync` du fichier entier sur le main thread (`settingsHandlers.ts:52`) — préférer `db.backup()`.
- Queue d'embeddings : backoff `await setTimeout` **dans** la boucle du worker, re-tri complet de la queue à chaque pop, throttle fixe 50 ms/item (`EntityEmbeddingService.ts:153,232`, `EmbeddingQueueHelpers.ts:33-44`).
- API « batch » d'embeddings qui fait du un-par-un (`AIProviderManager.ts:260-264`) pendant que la vraie implémentation batchée (BATCH_SIZE=32, `transformers/embeddings/EmbeddingService.ts:51-90`) n'a **aucun appelant** de production.

---

## 3. Dette technique (impact fort → faible)

### D1 — Bugs d'intégrité de données avérés (à corriger avant tout refactoring) — **Vérifié** (chaque point)
| # | Bug | Localisation |
|---|-----|--------------|
| a | `batchCreate` **insère les entités qui ont échoué à la validation** (la boucle d'insertion ne saute pas les index en échec) et compte double (`successful + failed > total`) | `src/services/kg/batch/EntityBatchService.ts:70-106` |
| b | Merge : **relations perdues silencieusement** — `deleteRelation` s'exécute même si `createRelation` a échoué ; le `catch` englobant logge et continue ; la transaction committe un merge partiel | `src/services/kg/workflows/merge/MergeOperationsService.ts:189-215` (idem `:387-408`) |
| c | `batchDelete` diverge du delete unitaire : pas de `deleted_at`, pas de cascade relations, pas d'invalidation de cache → entités « mi-supprimées » visibles ou non selon le chemin de lecture, relations pendantes | `EntityBatchService.ts:354-365` vs `crud/EntityLifecycleService.ts:61-79` |
| d | Le soft-delete des relations n'écrit jamais `deleted_at`, mais un index **UNIQUE partiel** filtre sur `deleted_at IS NULL` → recréer une relation supprimée lève `UNIQUE constraint failed` ; trois colonnes tombstone (`is_current`, `deleted_at`, `valid_to`) sans écrivain unique | `RelationCRUDRepository.ts:297-306` vs migration `20251108000000:91-94` |
| e | `ScanSkipCache` : SQL cassé (`e.entity_type` — la colonne s'appelle `type`) → exception à chaque scan, **avalée au niveau debug**, dédup des scans désactivée en prod ; la copie Gmail plus ancienne a le SQL correct (dérive entre implémentations dupliquées) ; le test unitaire mocke `prepare()` et ne voit rien | `src/services/kg/integrations/scanning/ScanSkipCache.ts:79-99` vs `src/plugins/gmail/services/GmailScanSkipCache.ts:76-79` |
| f | Sélection multiple du tableau contacts **indexée par position de ligne** (aucun `getRowId` dans `useTableInstance`, vérifié) et jamais réinitialisée au changement de page serveur → actions de masse (suppression, tags, export) sur les mauvais contacts | `VirtualizedContactTable.tsx:120-125` ; `src/renderer/src/ui/VirtualizedDataTable/hooks/useTableInstance.ts:57-80` |
| g | Handlers settings : `setSetting(params.key, params.value, params.user_id)` alors que la méthode prend **un objet options** → `key: undefined` ; ailleurs `userId` passé pour `user_id` (settings par utilisateur devenant globaux). Le fichier de types **admet les deux bugs** dans un commentaire et garde `any` ; le test unitaire enshrine le mauvais contrat | `settingsHandlers.ts:382-386` vs `AppSettingsService.ts:103-105` ; `settings-services.types.ts:31-36` |
| h | `deleteRelation` écrase `created_by` avec l'utilisateur qui supprime (corruption d'audit) et n'écrit pas `deleted_at` | `RelationshipCRUDService.ts:258-274` |
| i | `contact_list_cache` : **trois** DDL concurrents à schémas divergents (la migration a `first_name`/`linkedin_url`/`confidence` sans `updated_at` ; les deux services ont `updated_at NOT NULL` sans ces colonnes) → en prod, les INSERT des services référençant `updated_at` échouent ; le rebuild « simplifié » insère `NULL` pour email/téléphone/société | migration `20251008000000:19-45` vs `EntityCacheService.ts:59-96` vs `ContactListService.ts:199-225` |

### D2 — Prémisse fausse propagée : le « bug better-sqlite3 » — **Vérifié**
- **Où** : commentaires `WORKAROUND: better-sqlite3 bug` dans `RelationshipCRUDService.ts:211,244,256`, `CurrentStateFilterHelper.ts:4-8`, `EntityQueryRepository.ts:365` (variante « multiple-ciphers »), `RelationQueryRepository.ts:161`.
- **Problème** : aucune issue upstream citée ; les mêmes fichiers exécutent par ailleurs `is_current = 1` / `type = ?` en SQL sans problème — la prémisse est incohérente avec le code lui-même. Ce contournement est la cause directe de P1, P2 et du SELECT→UPDATE→SELECT (3 allers-retours) de `updateRelation:296-341`, et il se propage (le commentaire invite les futurs contributeurs à copier l'anti-pattern).
- **Correction** : reproduire ou enterrer le bug une fois pour toutes ; restaurer les prédicats SQL ; supprimer les commentaires.

### D3 — Triplication de la déduplication — **Vérifié**
- Trois implémentations vivantes : `deduplication/DeduplicationService.ts` (canonique), `DuplicateScanService.ts` (blocking et scoring propres), `DuplicateDetectionService.ts` (**@deprecated** mais câblé en prod via `bulkImport/sessionHandlers.ts:96`). Seuils divergents (0.7 / 0.8 / 0.85 + un 0.85 codé en dur dans `duplicateHandlers.ts:60`), normalisations d'email différentes, comportements **opposés** pour les entités sans clé de blocking (bloc fourre-tout O(m²) vs jamais comparées). Config éclatée en 3-4 fichiers parallèles (`src/config/deduplication.ts`, `deduplication.config.ts`, `workflows/deduplication/config/DeduplicationConfig.ts`, `types/deduplicationConfig.ts`) — régler un seuil ne règle pas le système.
- Piège de contrat : `DeduplicationService.findDuplicates` documente « otherwise searches all » mais sans candidats compare l'entité **à rien** et retourne toujours « aucun doublon » (`DeduplicationService.ts:99,310-311`) — un appelant a déjà dû contourner (`EntityMergeService.ts:289-304`), un autre est tombé dans le piège (`BulkImportDuplication.ts:70-73`, chemin par ailleurs mort car construit sans le service).
- `DuplicateSearchService` (`@deprecated`) reste sur le chemin chaud de création d'entité, avec un seuil réel 0.954 contredisant le 0.7 loggé et documenté (`search/DuplicateSearchService.ts:46-48,87,98`).

### D4 — Triplication des embeddings — **Vérifié**
- Trois pipelines écrivant trois conventions de provenance incompatibles (`embeddingVersion: '2.0'` / `modelVersion: '1.0.0'` / `'local','1.0'`), **deux queues vivantes** (`EntityEmbeddingService` événementielle vs `intelligence/EmbeddingQueue` via IPC), deux backfills, deux détecteurs de changement, **trois** constructeurs de texte d'embedding — la même entité peut être vectorisée à partir de chaînes différentes selon le chemin, dégradant silencieusement la cohérence de recherche. Fallback « pseudo-embedding » par hachage de caractères marqué `'ready'`, indistinguable d'un vrai vecteur (`intelligence/EmbeddingService.ts:72-81,469-501`) — mort en prod aujourd'hui, empoisonnement silencieux si la composition change.

### D5 — Worker IA fantôme, inférence sur le main process, double résidence modèle — **Vérifié**
- `AIProcessManager` (utilityProcess) est spawné à chaque démarrage et health-checké toutes les 10 s à vie (`intelligence-services.ts:119-145`), mais **aucun appel** d'inférence ne lui est jamais routé (grep exhaustif : seuls `getStatus()` et `shutdown()` le référencent). Toute l'inférence (Gemma-3-1B, MiniLM) tourne dans le main process ; `AIProviderManager` construit en plus une **seconde** instance `TransformersService` (`TransformersProvider.ts:30`) → deux caches de pipelines, double résidence mémoire potentielle des modèles. Le worker a en outre dérivé (pas de `env.cacheDir` → re-téléchargerait les modèles s'il était branché).
- **Correction** : router l'inférence via le worker existant, ou supprimer ~840 lignes (manager + worker).

### D6 — Trois générations d'accès aux données côté renderer + hooks jumeaux — **Vérifié**
- Gen A `useUnifiedData`/`UnifiedDataFacade` (cache + subscriptions), Gen B services domaine (`ContactService`…, sans cache), Gen C appels IPC directs dans les hooks — les mutations B/C contournent l'invalidation du cache A ; formes d'erreur/chargement différentes par génération. La stack A (~1 700 LOC) ré-implémente le cœur de React Query **sans aucun test**, avec : bug de closure dormant (`waitForServicesReady` capture un booléen qui ne change jamais → en mode bloquant, attente garantie de 5 s, `useUnifiedData.ts:123-146`) ; retries `setTimeout` sans cleanup qui survivent à l'unmount (`:188-193`) ; cache sans TTL ni plafond où les résultats paginés sont écrits mais jamais relus (`QueryResultProcessor.ts:52-54` vs `useUnifiedData.ts:111`) ; et dans le code mort attenant, `useSafeApiCall` **exécute deux fois** tout appel API retournant légitimement `null` (`useServiceReadiness.ts:382-405`).
- **21 fichiers de hooks en doublon de nom** entre `hooks/*.ts` et `hooks/{app,ui,domain}/`, dont **15 divergents** (`useTranslation` 93 L vs 152 L, `useToast`, `useTheme`, `useLocalStorage`…) — deux sources de vérité pour des primitives centrales ; les correctifs n'atterrissent que dans une copie.
- **Correction** : adopter TanStack Query (ou tester/consolider la stack maison), supprimer les jumeaux, `no-restricted-imports` sur les anciens chemins.

### D7 — Code mort massif (~18 000+ lignes identifiées, git-tracked) — **Vérifié**
- **Composants** : tout `components/intelligence/` (5 269 L, zéro importateur de production — vérifié), `ContactTable.tsx` legacy + sa pile privée (~1 115 L, remplacé par `VirtualizedContactTable`), `AboutModal`, `EngagementMetrics`, `ConnectorAnalyticsDashboard`, `ContactList` (~1 500 L cumulées).
- **Hooks** : ~3 600 L jamais appelés, dont deux **paires de jumeaux copy-paste** (`useAsyncOperation` ×2 — zéro appelant vérifié ; `useStreamlinedContact` ×2) et `useContactOperations`/`useCompanyOperations`/`useTagOperations`.
- **Dédup** : ~1 900 L (`similarity/`, `scoring/`, `clustering/UnionFind.ts`) uniquement exercées par leurs propres tests — les stratégies utilisent fuzzball + metaphone inline.
- **Main process** : 7 canaux `metrics:*` sans aucun appelant renderer/preload ; `kg:subscribe`/`kg:unsubscribe` **fabriquent** un `subscriptionId` factice que le renderer traite comme réel (`systemHandlers.ts:98-137`) ; `HandlerCacheManager` en double exemplaire, aucun importé.
- **Utils** : ~2 400 L non référencées (`domainAnalysis.ts` 555 L/0 réf, `errorHandlingGuide.ts` 500 L/0 réf…), **cinq** modules d'error-handling concurrents.
- **Racine du dépôt** : ~40 fichiers morts tracked (scripts one-off `emergency-patch.js`, `test-*.js/sql`, `migrate-to-*.js`…), **4 Mo d'artefacts de lint commités** (`lint-unused-vars.json` 3,6 Mo…), ~3 Mo de captures d'écran, 330 fichiers `_bmad-output/` + `.claude.backup.20251130/`, 8 artefacts Playwright — en contradiction avec la propre règle `/.scratch/` du projet.
- **Machinerie de virtualisation morte** : les deux tables « Virtualized » tournent avec `virtualized={false}` (`VirtualizedContactTable.tsx:451`, `VirtualizedCompaniesTable.tsx:187`) ; noms, composants et tests promettent une virtualisation qui ne s'exécute jamais (pas un problème de perf aujourd'hui — DOM borné par la pagination — mais une architecture trompeuse).
- **Observabilité factice** : `getCacheStats` hardcode `hits: 0, misses: 0` (`EntityCacheService.ts:328-344`) ; `statementCache` d'`EntityQueryBuilder` déclaré/vidé/rapporté mais jamais peuplé ; `contactListCache` Map écrite jamais lue (fuite mémoire lente) ; métriques par instance jamais alimentées (`BaseService.ts:573-575`).

### D8 — Sur-ingénierie et instances dupliquées cachées — **Vérifié**
- Facade-sur-facade : `EntityServiceFacade` → `EntityCRUDFacade` (10 méthodes, toutes des forwards d'une ligne) → services CRUD.
- Chaque famille de repository instancie **6** caches de statements LRU + 6 monitors de perf indépendants sur la même table (facade + 5 slices héritant tous de `BaseRepository`).
- `RelationshipNetworkService` construit son **propre** `RelationshipCRUDService` (`:47`) distinct de celui de la facade → les hooks d'événements enregistrés ne voient rien de ce qui passe par le service réseau.
- `SecureConfigService` instancié à **6 endroits** (dont une fois par plugin, non initialisé) ; `ObservationRepository`/`TransactionManager` re-créés dans la couche handlers alors que `CoreServiceRegistry` les possède déjà.
- **Deux** instances vivantes d'`IPCHandlerFactory` (`registerHandlers.ts:407` vs singleton module `ipcHandlerFactory.ts:577` utilisé par les plugins) : registres de canaux privés séparés, une factory peut « voler » silencieusement le canal de l'autre (`removeHandler` préalable), le shutdown et les métriques ne couvrent que l'une des deux.
- `BaseRepository` : les méthodes génériques (`findAll`/`count`/`deleteBy`) ignorent le soft-delete → `entityRepo.findAll()` retourne les lignes supprimées tandis que `search()` du même objet les exclut ; `deleteBy` fait un `DELETE` dur sur des tables au contrat soft-delete ; `transactionAsync` documenté « fundamentally broken » mais toujours exposé.
- Contre-point utile : le cœur plugins (`PluginRegistry` ~100 L, 5 consommateurs) est **bien calibré** — pas de sur-ingénierie là.

### D9 — Incohérences de patterns entre générations de code — **Vérifié**
- Handlers : style canonique (Zod, pas de try/catch — `entityHandlers.ts`) vs style divergent (`systemHandlers.ts` : `schema: undefined`, `params: any`, 20 lignes de SQL brut dans le handler, `limit: params.limit || 5000` par défaut) ; 25/70 modules avec try/catch redondant doublant le catch centralisé de la factory ; ~366 copies du guard `SERVICE_UNAVAILABLE` que la factory devrait absorber (`requiredServices`).
- Deux stacks de validation d'entités (maison permissive pour le create unitaire vs Zod pour le batch) + **trois** extracteurs de nom aux fallbacks différents (« Unnamed Contact » vs « Unknown Contact ») → la même donnée produit un nom différent selon le chemin (`EntityValidationService.ts:104-118` vs `EntityBatchService.ts:172-198`).
- Migrations : `idx_relations_covering` défini **deux fois avec deux formes différentes** (le résultat dépend de l'historique d'installation), index re-créés à l'identique, colonnes re-ajoutées ; `knowledge-graph-schema.sql` à la racine décrit **une autre base** (table `entity_relations`, colonnes inexistantes) et n'est référencé par rien — activement trompeur.
- Violations des règles du projet lui-même : chaînes anglaises en dur (ex. `VirtualizedContactTable.tsx:410,422`, `useContactTableColumns.tsx:440`, `ReactFlowGraph.tsx:78-116`) malgré la règle i18n « ALL user-facing strings » ; `DialogDescription` absent de 6/26 dialogs dont `ContactModal` (règle accessibilité) ; `CLAUDE.md` périmé (chemin `linkedinApiServer`, compte de handlers).

### D10 — Dette de test ciblée sur la logique critique — **Vérifié**
- Des suites **vertes qui ne testent rien** : le test de `ScanSkipCache` mocke `prepare()` (le SQL cassé D1-e passe) ; le test de `settingsHandlers` **enshrine** le contrat bugué (D1-g) ; `MergeOperationsService.test.ts` n'a que des mocks toujours-succès (la perte de relations D1-b est incouvrable par construction).
- Zéro test : stack `useUnifiedData`/`useServiceReadiness` (~1 700 LOC), `ContactListService`, `RelationshipCRUDService`, `EntityCreate/Read/UpdateService`, `CurrentStateFilterHelper`, interaction pagination+soft-delete (P2), séquence soft-delete→recréation de relation (D1-d).
- Topologie : renderer 1 077 sources → ~216 tests ; `src/database` 51 → 3 ; un test d'intégration volontairement RED référence une migration (`20260520000000`) **jamais commitée** ; pas de round-trip up/down sur la chaîne de 42 migrations ; 9 scripts npm de test pointent des fichiers supprimés.

### D11 — Dépendances et configuration — **Vérifié** (sauf mention)
- **Fantômes** (importées, non déclarées) : `@testing-library/jest-dom` (19+ fichiers de test + tsconfig), `ollama` (import dynamique `OllamaProvider.ts:77`), `dompurify`, `@tiptap/core`, `nanoid` — fonctionnent par hoisting transitif, fragile.
- **Inutilisées** : `framer-motion` (0 import, vérifié), `use-sync-external-store` (0 réf) ; `express` en dependencies alors qu'il ne sert qu'à des scripts de dev (le serveur LinkedIn utilise `node:http`).
- **Doublons d'usage** : `lucide-react` (336 imports) + `react-icons` (22) ; `uuid` + `nanoid` ; 4 SDK de providers IA importés une fois chacun.
- **Config** : `eslint.config.mjs` **shadowé** par `eslint.config.js` (résolution flat-config) mais édité après — quelqu'un a modifié une config morte ; configs Tailwind dev/prod **divergentes** (globs et polices différentes → rendu dev ≠ prod ; l'hypothèse que Tailwind v4 ignore les deux `.cjs` n'est pas tranchée) ; 7 tsconfig avec strictness et alias `@/*` incohérents, références à des fichiers inexistants ; double config lint-staged divergente (précédence : hypothèse).
- `OllamaProvider` : surface embeddings morte avec piège dimensionnel latent (768-dim `nomic-embed-text` vs corpus 384-dim) — ~200/392 lignes inaccessibles en prod.

---

## 4. Signaux de sécurité détectés mais non analysés (hors périmètre, une ligne chacun)

- Interpolation de `LIMIT`/`OFFSET`/`ORDER BY`/identifiants dans du SQL assemblé par chaînes à plusieurs endroits (`EntityQueryBuilder.ts:238`, `ContactListService.ts:321`, `BaseRepository`, `EntityTagRepository`, `DedupeKeyService.ts:174`), avec allowlists d'inégale rigueur.
- Endpoint de token `/api/linkedin/auth` du serveur HTTP local et canal dev `kg:system:exportPlaintextDb` : à couvrir par une revue de sécurité dédiée.
- PII (noms/emails/téléphones) écrites dans les logs par le scan de dédup et par des hooks (morts) loggant des payloads contacts complets.
- « Détection d'injection » par mots-clés dans `ValidationService.ts:353-434` qui ne fait que logger.

---

## 5. Points écartés ou requalifiés après relecture

- **« Tests manquants sur le pipeline IA »** : réfuté à la vérification — des tests existent (`tests/unit/services/ai/*`, intégration vec-entities) ; retiré.
- **« Le scan linéaire `VectorSearchService` est le chemin qui s'exécute en production »** (constat intermédiaire) : réfuté par recoupement — ce chemin n'a pas non plus d'appelant ; la réalité est que la recherche sémantique retourne `[]` (P3).
- **Durées absolues des gels** (dédup, graphe, `integrity_check`) : mécanismes vérifiés, grandeurs **hypothèses** dépendant de la volumétrie réelle.
- **Comportement N-broadcast du bulk-import CSV** (P9) : mécanisme par-entité vérifié sur les handlers entité/merge ; le cas CSV précis est une hypothèse.
- **Tailwind v4 ignorant les deux configs `.cjs`** ; **précédence lint-staged** ; **`model_quantized.onnx` = pointeur LFS** : hypothèses plausibles non tranchées, signalées comme telles en D11.
- Sujets nécessitant un arbitrage produit (non tranchés ici) : adopter TanStack Query vs consolider la stack maison ; brancher vs supprimer la pile vectorielle ; brancher vs supprimer le worker IA.

---

## 6. Éléments positifs (pour calibrage)

Duplication ligne-à-ligne très basse (0,55 % jscpd) ; aucune dépendance circulaire (madge, 2 020 fichiers) ; pragmas SQLite bien choisis (WAL, `synchronous=NORMAL`, cache 64 Mo) ; `ContactRelationshipsTransformer` est un vrai bon correctif N+1 (3 IPC quel que soit le nombre de contacts) ; pagination serveur correctement câblée sur les pages principales ; chargement des modèles IA correctement lazy (singleton) ; cœur plugins bien dimensionné ; `linkedinApiServer` propre (rate-limit borné, cap de taille de body).
