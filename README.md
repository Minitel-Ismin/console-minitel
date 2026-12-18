# Console MINITEL

Outil d'administration quotidien de l'association **MINITEL** (réseau et services numériques des élèves de l'ISMIN, campus de Gardanne).  
Elle remplace l'interface d'administration d'Authentik pour les opérations courantes : gestion des comptes élèves, des cotisants, des associations, des liens d'invitation (avec QR code projetable en amphithéâtre) et consultation des accès par application.

> **Principe fondamental** : la console ne stocke **aucun compte**. Authentik (`https://auth.minitel.dev`) reste l'unique source de vérité via son API REST v3. La seule donnée stockée est le **journal d'audit** : dans PostgreSQL en production (base `console` du PostgreSQL répliqué du cœur, partagée par les copies de Sakura et d'Odyssée, depuis le 18/12/2026), dans SQLite (`DATA_DIR/console.db`) sans `DATABASE_URL` (développement, tests).

---

## Fonctionnalités

- **Tableau de bord** : compteurs en temps réel (actifs, étudiants, cotisants, inscrits des 7 derniers jours, invitations actives), cartes cliquables par association, 10 dernières inscriptions et 10 dernières actions d'audit.
- **Comptes** : liste paginée (fluide au-delà de 2 000 comptes), **recherche tolérante** (insensible à la casse, aux accents, à l'ordre des mots et aux fautes de frappe via distance de Damerau-Levenshtein), filtres combinables (groupes, promo, cursus, état, sans asso, non cotisant), **actions groupées** avec confirmation explicite et **export CSV**.
- **Fiche compte** : modification du nom, de la promo et du cursus ; gestion des groupes en un clic par catégorie (*Statut*, *Associations*, *Administration* pour les super-admins uniquement) ; calcul des **accès effectifs** par application (« Immich — via BDA ») ; désactivation/réactivation (aucune suppression définitive) ; envoi de lien de réinitialisation de mot de passe (avec bascule automatique sur un lien à copier si aucune étape e-mail n'est configurée) ; historique d'audit du compte.
- **Associations & groupes** : liste dynamique déduite des flux `minitel-invitation-*`, retrait en un clic (avec bouton *Annuler*), ajout tolérant aux fautes et raccourci vers la création d'une invitation préremplie.
- **Invitations** : création en 3 champs (catégorie, usage unique/partagé, expiration obligatoire), nom normalisé `<categorie>-<aaaammjj>-<4 caractères>`, copie du lien, **QR code** avec **mode amphithéâtre plein écran**, nettoyage en un clic des invitations expirées.
- **Accès par application** : vue en lecture seule des applications Authentik, de leurs groupes liés et du nombre de personnes autorisées.
- **Journal d'audit** : historique filtrable (auteur, action, cible, résultat, dates) et exportable en CSV.
- **Ergonomie** : mode sombre DA MINITEL (`VT323` / `Geist` / `JetBrains Mono`, polices embarquées localement), barre latérale sur ordinateur et barre inférieure sur téléphone, raccourcis clavier (`/` recherche, `g c` comptes, `g i` invitations, `g a` associations, `g p` applications, `g j` journal, `g d` accueil).

---

## Installation locale et développement

### Prérequis

- **Node.js 24 LTS** (ou ≥ 22.13 avec `node:sqlite` intégré) et `npm`

### 1. Cloner et installer

```bash
git clone <url-du-depot> console-minitel
cd console-minitel
npm install
cp .env.example .env
```

### 2. Lancer avec le faux serveur Authentik (sans toucher à la production)

Un faux serveur Authentik complet (avec pagination, comptes de test, 11 associations, applications et invitations) est fourni pour développer et tester localement :

```bash
# Terminal 1 : faux Authentik sur http://127.0.0.1:9099
node scripts/dev-fake-authentik.ts

# Terminal 2 : console en mode développement avec simulation d'en-têtes
AUTHENTIK_URL=http://127.0.0.1:9099 \
AUTHENTIK_PUBLIC_URL=https://auth.minitel.dev \
AUTHENTIK_TOKEN=dev-fake-token \
DEV_FAKE_USER=superadmin \
DATA_DIR=./data \
npm run dev
```

Ouvrir <http://localhost:3000>.  
Vous pouvez tester le rôle **Admin MINITEL** avec `DEV_FAKE_USER=admin` ou un refus **403** avec `DEV_FAKE_USER=forbidden`.

> `DEV_FAKE_USER` est **strictement ignoré** dès que `NODE_ENV=production` ou que de vrais en-têtes `X-Authentik-*` sont fournis.

### 3. Lancer la vérification complète (lint, types, tests, build)

```bash
npm test          # tests unitaires + intégration contre le faux Authentik
npm run verify    # lint + svelte-check + tests + build de production
```

---

## Création du compte de service et du jeton dans Authentik

Ne donnez **jamais** le statut super-utilisateur au compte de service de la console. Utilisez un compte `service_account` lié à un rôle RBAC aux permissions minimales.

### Méthode recommandée : blueprint déclaratif

Le blueprint prêt à l'emploi se trouve dans [`authentik/console-minitel.yaml`](authentik/console-minitel.yaml).

1. Générer un jeton aléatoire long (ex. `openssl rand -hex 32`).
2. Côté dépôt `Minitel-Ismin/Nix_OS_Serv_Config` :
   - Copier `authentik/console-minitel.yaml` dans `roles/core/authentik/blueprints/console-minitel.yaml`.
   - Ajouter `MINITEL_CONSOLE_TOKEN=<le-jeton>` dans `secrets/sakura.yaml` (clé `authentik/env`, chiffrée par `sops`).
   - Déployer Sakura et appliquer le blueprint si besoin : `ak apply_blueprint minitel/console-minitel.yaml`.
3. Renseigner ce même jeton dans la variable secrète `AUTHENTIK_TOKEN` de Coolify.

### Méthode manuelle (interface Authentik)

Si vous préférez le créer manuellement dans Authentik :

1. **Annuaire → Rôles → Créer** : créer un rôle `console-minitel` et lui attribuer exactement les permissions suivantes :
   - Utilisateurs : `authentik_core.view_user`, `authentik_core.change_user`, `authentik_core.reset_user_password`, `authentik_core.add_token`
   - Groupes : `authentik_core.view_group`, `authentik_core.change_group`, `authentik_core.add_user_to_group`, `authentik_core.remove_user_from_group`
   - Applications & politiques : `authentik_core.view_application`, `authentik_policies.view_policybinding`
   - Flux & étapes : `authentik_flows.view_flow`, `authentik_stages_email.view_emailstage`
   - Invitations : `authentik_stages_invitation.view_invitation`, `authentik_stages_invitation.add_invitation`, `authentik_stages_invitation.delete_invitation`
2. **Annuaire → Groupes → Créer** : créer un groupe `console-minitel-service` (`is_superuser = false`) et lui attacher le rôle `console-minitel`.
3. **Annuaire → Utilisateurs → Créer un compte de service** : identifiant `console-minitel`, type `service_account`, chemin `users/service-accounts`, membre du groupe `console-minitel-service`.
4. **Annuaire → Jetons et mots de passe d'application → Créer** : intention `API`, utilisateur `console-minitel`, non expirant, et copier la clé générée dans `AUTHENTIK_TOKEN`.

---

## Déploiement avec Coolify sur Isadora

### 1. Déclaration dans Coolify

1. Créer une nouvelle ressource **Application (Dockerfile)** depuis ce dépôt Git, sur le serveur cible **Isadora**.
2. **Domaine dans Coolify** :
   ```text
   http://console.minitel.minitel.dev
   ```
   *(Toujours `http://`, jamais `https://` : le TLS est terminé en amont par Caddy sur Sakura.)*
3. **Port exposé du conteneur** : `3000` (ne jamais utiliser `8080`, réservé au contrôleur Wi-Fi UniFi sur Isadora ; ne publier aucun port sur l'hôte).
4. **Stockage persistant (Volume)** :
   - Source hôte (recommandé selon les conventions Isadora) : `/srv/asso/minitel/console`
   - Chemin dans le conteneur : `/data`
   - Droits : propriétaire UID/GID `1001:1001` (utilisateur non-root `console` du conteneur).
5. **Variables d'environnement** (dans Coolify) :
   - `AUTHENTIK_URL=https://auth.minitel.dev` *(ou `http://10.163.0.10:9000` si le flux `isadora → sakura:9000` est ouvert dans `lib/flows.nix`, auquel cas définir aussi `AUTHENTIK_PUBLIC_URL=https://auth.minitel.dev`)*
   - `AUTHENTIK_TOKEN=<jeton secret>`
   - `ORIGIN=https://console.minitel.minitel.dev` (obligatoire en production)
   - `PROXY_SECRET=<secret>` (obligatoire en production, 32 caractères au moins) : Caddy le pose dans l'en-tête `X-Minitel-Proxy` ; sans lui, les en-têtes `X-Authentik-*` ne sont pas crus (audit S-7). Même valeur que `proxy-secret/console` de `secrets/coeur.yaml` du dépôt d'infra.
   - `ADMIN_GROUP=MINITEL`
   - `SUPERADMIN_GROUP=admins-infra`
   - `GAMES_ADMIN_GROUP=admins-jeux`
   - `DATABASE_URL_FILE=/run/minitel/database-url` : fichier contenant l'adresse PostgreSQL du journal (`postgres://console:…@10.250.0.10:5000/console`), rendu par sops sur l'hôte et monté en lecture seule ; ou `DATABASE_URL` directement. Sans l'une ni l'autre, journal dans SQLite (`DATA_DIR`).
   - `DATA_DIR=/data`
   - `TZ=Europe/Paris`
6. **Healthcheck** : `/health` sur le port `3000` (seule route accessible sans authentification).

### 2. Rappel côté infrastructure (`Nix_OS_Serv_Config`)

Ce dépôt ne touche pas aux serveurs. Avant la mise en service en production, il faut ajouter dans `Minitel-Ismin/Nix_OS_Serv_Config` :

1. **Dans `roles/core/authentik/blueprints/minitel-applications.yaml`** :
   - Un fournisseur Proxy `forward_single` pour `https://console.minitel.minitel.dev`, ajouté à l'avant-poste intégré (*authentik Embedded Outpost*).
   - L'application `console` liée aux groupes `MINITEL` et `admins-infra`.
2. **Dans `lib/routes.nix`** :
   - Une route dédiée `console.minitel.minitel.dev` vers Isadora port `80` (Traefik de Coolify) avec `auth = "forward_auth"` (afin que Caddy injecte les en-têtes `X-Authentik-Uid`, `X-Authentik-Username`, `X-Authentik-Email`, `X-Authentik-Name`, `X-Authentik-Groups`).
3. Vérifier `nix flake check` et déployer Sakura.

> **Défense en profondeur** : même si Caddy laissait passer une requête par erreur, la console rejette systématiquement avec **401** toute requête sans `X-Authentik-Uid` et avec **403** tout compte n'appartenant ni à `MINITEL` ni à `admins-infra`.

---

## Sauvegarde du journal

En production, le journal est dans la base `console` du PostgreSQL du cœur : son export (`pg_dump`) entre dans les sauvegardes de Sakura (`roles/core/coolify/postgres-applis.nix` du dépôt d'infra). La table se crée au premier accès (verrou consultatif : deux copies peuvent démarrer ensemble).

Sans PostgreSQL (SQLite, `DATA_DIR/console.db` en mode WAL), copie cohérente à chaud :

```bash
sqlite3 /data/console.db ".backup '/data/console-backup.db'"
```

Tests du moteur PostgreSQL : `TEST_DATABASE_URL=postgres://…/base_jetable npm test` (la table `audit_logs` y est effacée).

---

## Choix faits

1. **Runtime Node.js 24 LTS + `node:sqlite` (`@sveltejs/adapter-node`)** : utilise SvelteKit 2 + Svelte 5 + TypeScript + Tailwind CSS 4 + `@lucide/svelte` + SQLite intégré (`DatabaseSync`) sans aucun module natif C++ à compiler (build multi-arch `amd64`/`arm64` rapide et fiable sur Alpine).
2. **Recherche tolérante et filtres avancés côté serveur** : l'API Authentik `?search=` ne supporte ni la distance de Damerau-Levenshtein, ni l'insensibilité aux accents/ordre des mots, ni les filtres « sans asso » / « non cotisant ». La console charge les comptes internes (`type=internal`) en suivant la pagination Authentik, les met en cache mémoire côté serveur pendant 60 s (invalidé immédiatement après chaque écriture), puis effectue la recherche floue, le tri par proximité et la pagination (50 comptes/page) côté serveur. Testé en < 50 ms sur 2 000 comptes.
3. **Anti-verrouillage étendu** : en plus d'interdire de se retirer soi-même de `MINITEL` ou d'`admins-infra`, la console interdit également de **désactiver son propre compte**.
4. **Protection du groupe de service `console-minitel-service`** : comme les groupes internes `authentik *`, le groupe technique `console-minitel-service` est masqué et non modifiable depuis la console pour éviter toute escalade de privilèges accidentelle.
5. **Réinitialisation de mot de passe (`recovery_email/` → `recovery/`)** : si `AUTHENTIK_EMAIL_STAGE` n'est pas fourni, la console découvre automatiquement l'étape e-mail via `GET /api/v3/stages/email/`. Si aucune étape n'est configurée ou si `recovery_email/` renvoie une erreur, elle appelle `POST /api/v3/core/users/{pk}/recovery/` et affiche le lien à copier. Le jeton secret du lien n'est **jamais** enregistré dans le journal d'audit.
6. **Aucune limitation par IP** : toutes les requêtes transitent par le VPS et Caddy (même IP source), aucun rate-limiting par IP n'est donc appliqué.
7. **Polices auto-hébergées** : `VT323`, `Geist Sans` et `JetBrains Mono` sont embarquées dans le bundle (`@fontsource/*`) afin de fonctionner sans appel externe et sans latence.
8. **Export CSV au séparateur `;` avec BOM UTF-8** : ouvre directement avec les accents français intacts dans Excel et LibreOffice, avec neutralisation des cellules commençant par `=`, `+`, `-`, `@` contre l'injection de formules.
