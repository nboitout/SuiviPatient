# SuiviPatient — webapp de suivi patient ROP

Application web V1 de recueil des résultats rapportés par les patients après séance ROP,
conforme aux spécifications fonctionnelles V1.0 (registre observationnel : suivi de
l'évolution ressentie, de la tolérance et des signaux de sécurité — **pas un outil de
diagnostic**).

## Les espaces

| Espace | URL | Description |
|---|---|---|
| **Patient** | `/s/[jeton]` | Sans installation ni compte : note d'information, consentement granulaire, questionnaires T0 / J2 / J21, messages de sécurité. Opt-out des rappels sur `/s/[jeton]/stop`. |
| **Praticien** | `/praticien` | Connexion, tableau de bord, création de suivi avec lien sécurisé + QR code, fiche épisode avec courbes d'évolution, boîte d'alertes avec workflow de qualification. |
| **Institut** | `/admin` | Gestion des praticiens, observatoire réseau agrégé (cellules < 5 masquées), export CSV agrégé journalisé, journal d'audit, pilotage de l'étude PELVIS-ROP. |
| **Données de recherche** | `/donnees` | Rôle gestionnaire de données : export pseudonymisé de l'étude (tables, manifeste, dictionnaire). Connexion par `/admin/login`. |

## Démarrage rapide

Prérequis : Node.js ≥ 20 et une base PostgreSQL (gratuite sur [neon.tech](https://neon.tech)
— choisir une région UE — ou locale via Docker :
`docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=suivipatient postgres:16`).

```bash
npm install
cp .env.example .env      # puis renseigner DATABASE_URL
npm run db:migrate        # applique les migrations versionnées
npm run db:seed           # comptes de démo + 8 épisodes d'exemple
npm run dev
```

Comptes de démonstration (seed) :

- **Admin** : `admin@rop-institut.fr` / `demo1234`
- **Praticien** : `praticien@exemple.fr` / `demo1234` (investigateur de l’étude PELVIS-ROP)
- **Gestionnaire de données** : `donnees@rop-institut.fr` / `demo1234`

Parcours de démo : connectez-vous comme praticien → « Créer un suivi » → ouvrez le lien
généré dans un onglet privé (vue patient, idéalement en mode mobile) → répondez au T0 →
revenez sur le tableau de bord praticien.

Pour inspecter les questionnaires sans compte ni dossier patient, utiliser le bouton
**Voir un aperçu du questionnaire patient** sur l’accueil, ou `/questionnaires/apercu`.
Cet aperçu propose les formulaires initial, à 48 h et à 3 semaines. Il utilise les mêmes
questions, conserve les réponses uniquement en mémoire et ne contacte jamais l’API de
soumission. Le suivi réel reste accessible uniquement par lien personnel ou QR code.

## Accueil et espaces professionnels

L’accueil `/` reprend le design patient validé : palette sauge, parcours en trois
temps, accès au questionnaire personnel par le lien du praticien et aperçu public.
Les deux entrées professionnelles sont accessibles depuis l’en-tête :

- `/praticien` : espace personnel, dossiers des patients rattachés au compte.
- `/admin` : vue d’ensemble de l’activité du réseau, réservée au rôle `ADMIN`.
- `/admin/login` : connexion administrateur dédiée avec le compte existant.
- `/admin/praticiens` : recherche par nom/e-mail, filtre de certification et gestion des comptes.
- `/admin/observatoire` : indicateurs agrégés existants et export CSV.
- `/admin/audit` et `/admin/compte` : traçabilité et mot de passe.

Les pages administratives contrôlent le rôle avant leurs requêtes, en plus du
contrôle du layout. Une connexion par l’entrée admin exige un compte `ADMIN`.
Les indicateurs de participation de la vue d’ensemble comptent les questionnaires
arrivés à échéance, hors annulations. L’observatoire conserve son périmètre existant :
il ne constitue pas une garantie d’anonymisation et ne donne pas accès aux dossiers
individuels. Aucune migration ni création automatique de compte n’est nécessaire.

Les contrôles d’accès peuvent être rejoués avec `npm run test:access` : démarrer
l’application sur une base locale jetable, définir `ACCESS_TEST_BASE_URL` et
`ACCESS_TEST_DATABASE_URL` vers cette même instance, avec un schéma nommé
`rop_ui_*` ou `rop_access_*`. Le test refuse les hôtes distants, crée ses propres
sessions, puis les supprime. Il couvre les visiteurs anonymes, les comptes
praticiens, les sessions expirées, les pages admin et l’export agrégé.

## Proposition de design à explorer

La page `/proposition` conserve les deux maquettes
interactives du nouveau design : parcours patient (accueil, bureau et mobile),
puis espace praticien (patients, dossier individuel et observatoire agrégé).
Les exemples sont entièrement fictifs et n’appellent aucune API patient.
Ces pages permettent de revoir la proposition ; elles ne remplacent pas les
parcours réels et ne modifient pas les droits d’accès.

- [Revue, règles de partage et plan de réalisation](docs/proposition-design-suivi-patient.md)
- [Sources et exports des maquettes](docs/maquettes/suivi-patient/README.md)

## Architecture technique

- **Next.js 16 (App Router) + React 19 + TypeScript** — même stack que le site ROP.
- **Prisma + PostgreSQL** (compatible Vercel/Neon ; choisir un hébergement UE/EEE).
- `lib/questionnaires.ts` — moteur de questionnaires : formulaires T0/J2/J21 définis en
  configuration (types de champs, logique conditionnelle, validation), versionnés.
- `lib/alerts.ts` — moteur d'alertes (section 7 des specs) : signes d'alerte initiaux,
  aggravation marquée, réaction > 72 h, besoin d'avis médical / soins urgents.
- `lib/episodes.ts` — cycle de vie des épisodes : jeton haute entropie (seul le hash
  SHA-256 est stocké), planification J2/J21, tâches de rappel.
- `lib/aggregate.ts` — métriques réseau agrégées avec règle de cellule minimale (n ≥ 5).

## Conformité RGPD intégrée (à valider par un DPO avant production)

- Consentement granulaire (traitement / rappels / recherche agrégée), versionné et horodaté ;
  aucune réponse de santé enregistrée sans consentement (contrôle serveur).
- Pseudonymisation : aucun nom de patient ; tranche d'âge au lieu de la date de naissance ;
  coordonnées de contact dans une table séparée des réponses.
- Cloisonnement strict : un praticien n'accède qu'à ses propres épisodes (contrôle serveur
  sur chaque page et action, tentatives refusées journalisées).
- Journal d'audit : connexions, consultations d'épisodes, exports, actions sur alertes.
- Rappels uniquement avec consentement explicite ; opt-out immédiat.
- Export réservé aux admins, agrégé par défaut, journalisé, cellules < 5 supprimées.
- En-têtes de sécurité (HSTS, X-Frame-Options, nosniff) ; sessions httpOnly 12 h ;
  mots de passe bcrypt.

## Déploiement sur Vercel

1. Sur [vercel.com](https://vercel.com) : **Add New → Project** → importer le dépôt
   GitHub `nboitout/SuiviPatient` (framework Next.js détecté automatiquement).
2. Créer la base : onglet **Storage → Create Database → Neon (Postgres)**, région
   **Frankfurt (eu-central-1)** ou Paris — la variable `DATABASE_URL` est ajoutée
   automatiquement au projet.
3. Ajouter la variable d'environnement `APP_BASE_URL` = l'URL publique du projet
   (ex. `https://suivipatient.vercel.app`) — elle sert à générer les liens patients —
   et `CRON_SECRET` (au moins 16 caractères aléatoires) pour les tâches planifiées.
4. Déployer en production : la construction applique les migrations
   (`scripts/migrate-production.mjs`, production uniquement ; les prévisualisations ne
   modifient jamais le schéma). Puis créer le compte admin depuis votre machine :

   ```bash
   DATABASE_URL="<url>" npm run create-admin -- admin@institut.fr "Institut ROP" "MotDePasseFort"
   ```

   (`npm run db:seed` charge les données de démonstration, avec un mot de passe
   public : jamais sur la production.)
5. Se connecter sur `/praticien/login` avec le compte admin et créer les comptes
   praticiens depuis `/admin/praticiens`.

Procédure complète (variables, comptes, catalogue, planification, dépannage) :
[docs/deploiement-vercel.md](docs/deploiement-vercel.md). Ce déploiement est un
prototype : aucune donnée de santé réelle tant que l'hébergement n'est pas certifié HDS.

## Reste à faire avant le pilote (hors périmètre de ce dépôt)

- Envoi réel des rappels : transports Resend et Brevo prêts (`NOTIFY_TRANSPORT`) et
  planification quotidienne en place ; faire valider le prestataire et signer le contrat
  de sous-traitance avant tout envoi à de vrais patients. SMS non pris en charge.
- Validation juridique : mentions, texte de consentement, DPIA, contrat de sous-traitance,
  politique de rétention.
- MFA admin, politique de mot de passe renforcée, rate limiting.
- Hébergement UE (PostgreSQL chiffré, sauvegardes chiffrées, test de restauration).


## Registre longitudinal (patients, épisodes et séances)

- `/praticien/patients` : retrouver un patient par son code pseudonyme stable.
- `/praticien/patient/[id]` : consulter tous ses épisodes, séances et questionnaires.
- `/praticien/nouveau` : créer un épisode pour un nouveau patient ou un patient existant, avec contexte initial et première séance structurée.
- `/praticien/episode/[id]/seance` : ajouter une séance au même épisode (zones ordonnées, côté, geste, intensité, durée, observations et adaptations).
- `/praticien/compte` : renseigner les versions du profil professionnel et les formations ; consulter l’historique de certification.
- `/admin/praticiens` : consulter les profils et gérer la certification avec historique.

Chaque séance conserve le profil applicable à sa date. Une modification ultérieure du profil ne modifie pas les séances enregistrées. Les coordonnées et les consentements restent rattachés à l’épisode.

**Base existante :** lire [la procédure de migration](docs/registre-longitudinal.md) avant déploiement. Ne pas utiliser `db:push` pour cette mise à niveau : la migration SQL conserve les anciennes séances et leurs liens patients.

## Étude PELVIS-ROP (registre prospectif)

Couche d’étude ajoutée au suivi de routine, qui reste inchangé. Le protocole est
décrit dans [docs/protocole-pelvis-rop.md](docs/protocole-pelvis-rop.md) ; les
valeurs encore à arbitrer sont listées dans `/admin/etudes`.

- **Investigateurs** : déclarés dans `/admin/etudes`, ils acceptent le protocole dans
  `/praticien/etude`, tiennent le journal de pré-inclusion et incluent un patient depuis
  « Créer un suivi » (éligibilité, confirmation médicale, information du patient).
- **Patient** : accord de participation en ligne, questionnaires validés et carnets selon
  le calendrier du protocole. Les instruments sous licence restent bloqués en production
  tant que leur texte officiel n’est pas saisi et vérifié.
- **Séances** : codées avec le catalogue des territoires actif
  (`npm run db:seed-catalogue`, puis activation dans `/admin/etudes/territoires`) et la
  check-list de fidélité. Le degré du gradient est dérivé du catalogue, jamais saisi.
- **Sécurité** : qualification des événements indésirables depuis la fiche épisode ou
  une alerte ; un événement grave prévient `VIGILANCE_EMAIL` et reste signalé dans
  l’administration jusqu’à sa prise en compte.
- **Intégrité** : corrections tracées champ par champ (ancienne valeur, motif, auteur),
  retrait avec motif et devenir des données, verrouillage de l’étude avec empreinte
  SHA-256 de l’export.
- **Tâches planifiées** : `POST /api/jobs/tick` avec `Authorization: Bearer <secret>`
  (`JOBS_SECRET` ou `CRON_SECRET`), au moins une fois par jour (ouverture et expiration
  des questionnaires, rappels, clôture des suivis après le dernier bilan). Sur Vercel, la planification
  `jobs-tick` de `vercel.json` l’appelle chaque jour à 8 h (heure de Paris) ; ailleurs,
  tout planificateur peut appeler la route.
- **Export de recherche** : réservé au rôle gestionnaire de données
  (`npm run create-data-manager -- email "Nom" "MotDePasse"`), depuis `/donnees`. Archive
  ZIP de tables CSV longues, `manifest.csv` (versions, effectifs, SHA-256) et
  `dictionary.csv`. Sujets sans accord actif ou opposés à l’utilisation de leurs données
  exclus ; aucun texte libre ; dates en jours d’étude.
- **Validation** : [plan de validation](docs/validation/plan-de-validation.md) et
  [journal des exécutions](docs/validation/journal-des-executions.md).

### Démonstration locale sans Docker

1. Dans un terminal : `npm run db:local` (laisser tourner).
2. Configurer `.env` avec la connexion locale :

   ```dotenv
   DATABASE_URL="postgres://postgres:postgres@127.0.0.1:55431/template1?sslmode=disable&connection_limit=1&pgbouncer=true&statement_cache_size=0&connect_timeout=0&pool_timeout=0"
   APP_BASE_URL="http://localhost:3000"
   ```

3. Dans un second terminal : `npm run db:migrate`, puis `npm run db:seed` et `npm run dev -- --hostname 127.0.0.1`.
4. Utiliser les comptes de démonstration ci-dessus. Les données de démonstration comprennent six patients et huit épisodes.

Cette configuration utilise un serveur PostgreSQL local basé sur PGlite et uniquement des données fictives. Les paramètres de connexion spécifiques à ce serveur évitent les conflits de requêtes préparées ; ne pas les recopier automatiquement vers un hébergement distant.

### Vérification

```powershell
npm test
$env:REGISTRY_TEST_DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:55431/template1?sslmode=disable&connection_limit=1&pgbouncer=true&statement_cache_size=0&connect_timeout=0&pool_timeout=0'
npm run test:integration
npm run lint
npm run build
```

Les tests d’intégration exigent une connexion locale explicite, créent leur propre schéma temporaire et le suppriment en fin de test. Ils vérifient la migration de données V1, les liens longitudinaux, le cloisonnement, les transactions et la conservation des profils historiques.
