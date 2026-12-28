# Déploiement sur Vercel (prototype)

Ce déploiement sert de prototype. **Aucune donnée de santé réelle** : uniquement des
patients fictifs, en suivi courant comme en étude. Vercel n'est pas un hébergement
certifié HDS ; l'application et sa base devront y être déplacées avant le premier
patient réel (voir « Plus tard » ci-dessous).

## Ce qui est automatisé

**Migrations de la base.** `npm run build` enchaîne `prisma generate`, `next build`
puis `scripts/migrate-production.mjs`, qui lance `prisma migrate deploy` :

- en **production Vercel uniquement** (`VERCEL_ENV=production`) ; les
  prévisualisations et les constructions locales ne modifient jamais le schéma ;
- après une construction réussie : un code qui ne compile pas ne migre rien ;
- avec la connexion directe si elle existe (`DATABASE_URL_UNPOOLED` ou
  `POSTGRES_URL_NON_POOLING`, ajoutées par l'intégration Neon), sinon `DATABASE_URL`,
  dont l'hôte Neon « -pooler » est remplacé par l'hôte direct ;
- une migration en échec fait échouer la construction : le déploiement précédent
  reste en ligne.

Le schéma change quelques instants avant la mise en ligne du nouveau code. Sans
conséquence sur une base vide ; plus tard, écrire des migrations compatibles avec la
version encore en ligne. Jamais `prisma db push` : uniquement les migrations
versionnées.

**Tâches planifiées.** `vercel.json` déclare la planification `jobs-tick` : chaque
jour à 8 h (heure de Paris), Vercel appelle `POST /api/jobs/tick` avec l'en-tête
`Authorization: Bearer <CRON_SECRET>`. La route ouvre et expire les questionnaires,
envoie les rappels et clôture les suivis. Un passage par jour suffit : chaque tâche
traite tout ce qui est échu, et les rappels sont espacés d'au moins 20 h. Sur l'offre
Hobby, l'appel peut arriver jusqu'à 15 minutes après 8 h.

La planification est active en production et inactive sur les prévisualisations.
Sans secret valable (`CRON_SECRET` ou `JOBS_SECRET`, 16 caractères au moins), la
route répond 404 et l'appel quotidien échoue.

## Variables d'environnement (Production)

Dans Vercel : **Settings → Environment Variables**, environnement *Production*. Une
variable ajoutée ou modifiée ne s'applique qu'aux déploiements suivants : relancer
un déploiement (**Redeploy**) après chaque changement.

| Variable | Valeur | Remarque |
|---|---|---|
| `DATABASE_URL` | ajoutée par l'intégration Neon | connexion de l'application |
| `DATABASE_URL_UNPOOLED` | ajoutée par l'intégration Neon | utilisée pour les migrations |
| `APP_BASE_URL` | `https://<projet>.vercel.app` | génère les liens patients |
| `CRON_SECRET` | 16 caractères aléatoires au moins | envoyé par la planification `jobs-tick` |
| `JOBS_SECRET` | facultatif, même règle | pour un appel manuel ou un autre planificateur |
| `VIGILANCE_EMAIL` | adresse de l'équipe | reçoit les événements indésirables graves |
| `NOTIFY_TRANSPORT` | `resend` (ou `brevo`) | voir ci-dessous |
| `RESEND_API_KEY` | clé API Resend propre à cette application | droit d'envoi seulement ; `BREVO_API_KEY` avec Brevo |
| `NOTIFY_FROM` | `Suivi ROP <suivi@domaine-vérifié>` | domaine expéditeur vérifié chez le prestataire |

Pour générer un secret : `openssl rand -hex 32`, ou un gestionnaire de mots de passe.

Sans `NOTIFY_TRANSPORT` (`resend` ou `brevo`), l'application fonctionne mais aucun
e-mail ne part : le transport « console » est refusé en production, les rappels
passent au statut `FAILED` et les alertes de vigilance restent visibles dans
l'administration.

Resend est établi aux États-Unis, Brevo dans l'UE. Avec des patients fictifs, l'un
ou l'autre convient ; avant le premier patient réel, faire valider le prestataire
et son contrat de sous-traitance RGPD par le DPO.

À ne pas définir en production : `JOBS_NOW` et `STUDY_ALLOW_PENDING_TEXT` (ignorées
en production de toute façon), `STUDY_EXPORT_CALENDAR_DATES` (dates calendaires dans
l'export, réservées à une autorisation écrite).

## Première mise en production

1. Renseigner les variables ci-dessus.
2. Fusionner la pull request sur `main`. Dans le journal de construction, les lignes
   de `prisma migrate deploy` doivent indiquer les migrations appliquées.
3. Base créée sans migrations (`db push`, cas de la base de juillet 2026) : le script
   compare son schéma à celui de la V1 (`prisma/baseline-v1.prisma`). S'il est
   identique, il la marque comme V1 puis applique les migrations suivantes, en
   conservant les données. S'il diffère, il s'arrête avec « schéma différent de la
   V1 » sans rien modifier : examiner la différence affichée dans le journal. Pour une
   base qui ne contient rien à garder, la réinitialiser depuis votre machine :

   ```powershell
   $env:DATABASE_URL = "<url non poolée de la base>"
   npx prisma migrate reset --skip-seed
   ```

   `--skip-seed` est indispensable : sans lui, la réinitialisation chargerait les
   données de démonstration, dont le mot de passe est public.
4. Créer les comptes depuis votre machine, avec la même variable :

   ```powershell
   npm run create-admin -- admin@institut.fr "Institut ROP" "MotDePasseFort"
   npm run create-data-manager -- donnees@institut.fr "Gestion des données" "MotDePasseFort"
   npm run db:seed-catalogue
   Remove-Item Env:DATABASE_URL
   ```

   `db:seed-catalogue` charge le catalogue provisoire des territoires (v0.1, en
   brouillon). **Jamais `npm run db:seed`** sur cette base : les données de
   démonstration utilisent un mot de passe public.
5. Vérifier la planification : projet Vercel → **Schedules** → `jobs-tick`, statut
   actif en production. Lancer **Run Schedule** une fois : l'historique doit montrer
   une réponse 200.
6. Se connecter sur `/praticien/login` avec le compte admin et créer les comptes
   praticiens depuis `/admin/praticiens`.

## Utilisation sur le prototype

- **Patients fictifs uniquement.** Pour recevoir les liens et rappels, utiliser des
  adresses e-mail que l'équipe contrôle.
- **Catalogue des territoires** : l'activer dans `/admin/etudes/territoires` seulement
  après validation par l'équipe.
- **Étude PELVIS-ROP** : elle reste « En préparation » ; ne pas ouvrir les inclusions.
  Les questionnaires d'étude restent verrouillés sur tout déploiement Vercel tant que
  leur texte officiel n'est pas saisi.

## Étude fictive pour une démonstration

`npm run demo-study -- load` ajoute 4 praticiens et plus de 400 patients fictifs : environ
150 dans l'étude (inclusions, séances, questionnaires remplis ou manqués,
événements indésirables, retraits) et le reste en suivi courant, pour les résultats de
la communauté. Chaque motif réunit assez de réponses pour que tous les graphiques
s'affichent. Comptez une vingtaine de minutes depuis l'Europe
sur une base aux États-Unis : laisser la fenêtre ouverte jusqu'au mot de passe. Après
une interruption, `reload` nettoie et recommence. Tout est marqué : patients `DEMO-…`, sujets `PR-DEMO…`, praticiens « (démonstration) ».
Les évolutions sont écrites à la main ou tirées au hasard ; elles ne disent rien de l'effet de la méthode.

Depuis votre machine, avec la même variable `DATABASE_URL` que pour créer les comptes :

```powershell
$env:DATABASE_URL = "<url non poolée de la base>"
npm run demo-study -- load      # affiche les adresses et un mot de passe aléatoire
npm run demo-study -- reload    # si une étude fictive est déjà chargée : la remplace
npm run demo-study -- remove    # supprime tout ce qui a été ajouté
Remove-Item Env:DATABASE_URL
```

Le chargement est refusé si l'étude contient déjà une inclusion. L'étude garde son
statut ; le catalogue provisoire des territoires est activé s'il n'y en a aucun, puis
remis en brouillon à la suppression. **À supprimer avant toute inclusion réelle.**

Un compte connecté voit les questionnaires de l'étude dans `/questionnaires/apercu`,
avec leurs libellés provisoires signalés. Rien n'y est enregistré.

## Prévisualisations

Les déploiements de prévisualisation ne migrent jamais la base. S'ils partagent la
base de production, un code qui attend un schéma plus récent peut afficher des
erreurs jusqu'à la fusion. Pour tester une migration avant la fusion, utiliser une
base distincte pour l'environnement *Preview* (par exemple une branche Neon) et y
appliquer `npm run db:migrate` à la main.

## Dépannage

| Symptôme | Cause probable |
|---|---|
| Construction en échec, « schéma différent de la V1 » | base créée sans migrations et modifiée depuis : voir l'étape 3 |
| Construction en échec, P1001 | URL de la base incorrecte, ou base injoignable après 30 s d'attente |
| Construction en échec, P3009 | une migration a échoué auparavant : corriger, puis `npx prisma migrate resolve --rolled-back <nom>` et relancer |
| `jobs-tick` répond 404 | `CRON_SECRET` absent ou trop court, ou déploiement antérieur à la variable |
| `jobs-tick` répond 401 | secret différent de celui de la variable |
| Rappels au statut `FAILED` | `NOTIFY_TRANSPORT`, clé API ou `NOTIFY_FROM` à revoir (domaine expéditeur non vérifié chez le prestataire, clé révoquée) |

## Plus tard : hébergement certifié HDS

L'application ne dépend d'aucune fonction propre à Vercel :

- le `Dockerfile` du dépôt construit une sortie autonome (`NEXT_OUTPUT=standalone`) ;
- les migrations s'appliquent avec `npm run db:migrate` dans la procédure de mise en
  production de l'hébergeur (`scripts/migrate-production.mjs` ne fait rien hors de
  Vercel) ;
- tout planificateur peut appeler `POST /api/jobs/tick` une fois par jour avec
  `Authorization: Bearer <JOBS_SECRET>`.
