# Architecture de la Console MINITEL

Ce document présente l'organisation du code, le cheminement d'une requête, l'emplacement exact des contrôles de sécurité et la marche à suivre pour ajouter une nouvelle page.

---

## 1. Structure du code

```text
authentik/
  console-minitel.yaml         Blueprint Authentik (rôle RBAC, groupe, compte de service, jeton)
docs/
  ARCHITECTURE.md              Ce document
scripts/
  dev-fake-authentik.ts        Faux serveur Authentik autonome pour le développement local
src/
  hooks.server.ts              Authentification par en-têtes X-Authentik-* sur toutes les routes (sauf /health)
  app.css                      Identité visuelle DA MINITEL (couleurs, polices VT323/Geist/JetBrains Mono)
  lib/
    types.ts                   Types partagés (Authentik, accès effectifs, audit, filtres)
    domain/                    Logique pure (sans I/O, entièrement testée unitairement)
      search.ts                Normalisation, Damerau-Levenshtein, recherche tolérante et filtres
      access.ts                Catégories dynamiques (minitel-invitation-*), accès effectifs par appli
      invitations.ts           Génération de slugs, liens ?itoken=, calcul d'expiration Europe/Paris
      format.ts                Formatage des dates FR, export CSV UTF-8 BOM, couleurs de groupes
    server/                    Code strictement serveur (jamais livré au navigateur)
      config.ts                Lecture des variables d'environnement (garde NODE_ENV=production sur DEV_FAKE_USER)
      auth.ts                  Lecture X-Authentik-*, déduction du rôle (admin / superadmin)
      policy.ts                Toutes les règles d'autorisation (§3) et l'anti-verrouillage
      authentik.ts             Client API REST v3 Authentik, pagination automatique, cache TTL 60 s
      audit.ts                 Journal d'audit : PostgreSQL (DATABASE_URL[_FILE]) ou SQLite local (DATA_DIR/console.db)
      validation.ts            Schémas Zod validant chaque entrée utilisateur côté serveur
      service.ts               Opérations d'écriture orchestrant policy -> Authentik -> invalidation cache -> audit
    components/                Composants Svelte 5 réutilisables (TerminalHeader, ConfirmModal, QrDisplayModal, GroupBadge, ToastHost)
    stores/
      toasts.svelte.ts         File de notifications toast (runes Svelte 5)
  routes/
    +layout.server.ts/.svelte  Navigation bureau/téléphone, raccourcis clavier (/, g c, g i…), contexte acteur
    +page.server.ts/.svelte    Tableau de bord
    comptes/                   Liste paginée, filtres combinables, actions groupées + fiche [id]/
    associations/              Cartes dynamiques par association, ajout/retrait de membres
    invitations/               Création en 3 champs, QR code / mode amphi, nettoyage des expirées
    applications/              Accès par application (lecture seule)
    journal/                   Journal d'audit filtrable + export CSV
    health/+server.ts          Healthcheck non authentifié (vérifie la base du journal)
    api/                       Routes JSON et exports CSV (toutes protégées par hooks.server.ts)
tests/
  helpers/fake-authentik.ts    Serveur HTTP simulant l'API Authentik v3 avec pagination forcée
  unit/                        Tests unitaires (search, access, invitations, auth)
  integration/                 Tests d'intégration contre le faux Authentik (règles §3 + audit)
```

---

## 2. Flux d'une requête

```text
Navigateur
  │ HTTPS (console.minitel.minitel.dev)
  ▼
VPS OVH (DNAT) ──WireGuard──▶ Caddy sur Sakura (TLS + forward_auth Authentik)
  │ HTTP + en-têtes X-Authentik-{Uid,Username,Email,Name,Groups}
  ▼
Traefik (Isadora:80) ──▶ Conteneur Console MINITEL (port 3000)
  │
  ▼
src/hooks.server.ts
  ├─ /health ─────────────────────────────────────────▶ 200 OK (vérification SQLite)
  ├─ X-Authentik-Uid absent ──────────────────────────▶ 401 (page sobre / JSON)
  ├─ Ni MINITEL ni admins-infra dans X-Authentik-Groups ▶ 403 (page sobre / JSON)
  └─ OK : event.locals.actor = { uid, username, role: 'admin' | 'superadmin', ... }
        │
        ├─ Lecture (+page.server.ts / GET /api/*)
        │    └─ AuthentikClient (cache mémoire 60 s, pagination automatique) ou SQLite (audit)
        │
        └─ Écriture (POST / PATCH / DELETE /api/*)
             1. Validation Zod (src/lib/server/validation.ts)
             2. Vérification des règles de sécurité (src/lib/server/policy.ts)
                └─ En cas de refus : log 'denied' dans SQLite + réponse 403
             3. Appel API REST v3 Authentik avec AUTHENTIK_TOKEN (côté serveur uniquement)
             4. Invalidation immédiate du cache concerné
             5. Enregistrement de la ligne d'audit dans SQLite (/data/console.db)
```

---

## 3. Où sont les règles de sécurité

| Couche | Fichier | Ce qu'elle garantit |
|---|---|---|
| Authentification et rôle par requête | `src/hooks.server.ts`, `src/lib/server/auth.ts` | Recalcule le rôle depuis `X-Authentik-Groups` à chaque requête (jamais de cookie/cache client), bloque `401`/`403` avant tout `load()`, ignore `DEV_FAKE_USER` en production. |
| Politique d'autorisation (§3) | `src/lib/server/policy.ts` | Interdit à un non-superadmin de modifier/désactiver/récupérer un super-utilisateur ou membre d'`admins-infra` ; interdit de gérer `admins-infra`, `admins-jeux` ou tout groupe `is_superuser` ; bloque toute mutation sur les groupes `authentik *` et `console-minitel-service` ; empêche quiconque de se retirer de `MINITEL`/`admins-infra` ou de se désactiver soi-même. |
| Exécution & audit systématique | `src/lib/server/service.ts`, `src/lib/server/audit.ts` | Toutes les mutations passent par `service.ts`, qui applique `policy.ts`, pré-valide atomiquement les actions groupées et enregistre chaque action (`ok`, `denied`, `error`) dans SQLite. |
| Validation des entrées | `src/lib/server/validation.ts` | Valide tous les corps JSON et identifiants avec `zod` avant traitement. |
| Protection CSRF | SvelteKit (vérification `Origin` active par défaut) + `ORIGIN` | Rejette les requêtes d'écriture provenant d'une autre origine. |
| Isolation du secret Authentik | `src/lib/server/config.ts`, `src/lib/server/authentik.ts` | `AUTHENTIK_TOKEN` réside dans `$lib/server` (interdit d'import côté client par SvelteKit). |

---

## 4. Comment ajouter une page

1. Créer un dossier dans `src/routes/<nom-de-la-page>/` avec :
   - `+page.server.ts` : `locals.actor` est déjà vérifié et garanti non-nul par `hooks.server.ts`. Utiliser `getAuthentikClient()` ou `src/lib/server/audit.ts` pour charger les données.
   - `+page.svelte` : utiliser `<TerminalHeader path="~/minitel/<nom>" title="..." />` et les classes DA MINITEL (`terminal-window`, `btn-primary`, `input-terminal`, etc.).
2. Si la page déclenche des écritures :
   - Ajouter le schéma Zod dans `src/lib/server/validation.ts`.
   - Ajouter la fonction métier dans `src/lib/server/service.ts` en appliquant les gardes de `src/lib/server/policy.ts` et en appelant `recordAudit(...)`.
   - Exposer un endpoint dans `src/routes/api/.../+server.ts`.
3. Ajouter l'entrée de navigation (et un raccourci éventuel `g <lettre>`) dans `src/routes/+layout.svelte`.
4. Couvrir les nouvelles règles dans `tests/unit/` et `tests/integration/security-and-api.test.ts`, puis lancer `npm run verify`.
