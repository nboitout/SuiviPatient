# Plan de validation : suivi-patient pour l’étude PELVIS-ROP

Ce document relie chaque exigence de l’application, pour le registre
PELVIS-ROP, aux vérifications qui la démontrent : tests automatisés et
contrôles manuels. Il est mis à jour à chaque version livrée et accompagne le
journal des exécutions (`journal-des-executions.md`). Il est destiné au comité
de protection des personnes (CPP), au promoteur et à l’équipe de recherche.

## Périmètre et approche

- **Système :** application web suivi-patient (Next.js, PostgreSQL), modules
  d’étude ajoutés sur la branche `feature/pelvis-rop-registry`.
- **Approche fondée sur le risque.** Les exigences dont la défaillance
  fausserait un critère de jugement, exposerait une donnée de santé ou
  masquerait un événement indésirable ont une vérification automatisée.
  Les autres ont un contrôle manuel documenté.
- **Niveaux de risque :** **H** (critère de jugement, sécurité du patient,
  confidentialité), **M** (qualité ou traçabilité des données), **B**
  (ergonomie).
- **Tests automatisés :**
  - `npm test` : tests unitaires, sans base de données ;
  - `npm run test:integration` et `npm run test:access` : base PostgreSQL
    jetable (`REGISTRY_TEST_DATABASE_URL`, schéma temporaire supprimé après
    chaque exécution).
- **Contrôles manuels :** parcours dans le navigateur sur une base locale
  contenant uniquement des données fictives (`npm run db:local`, `npm run
  db:seed`). Aucune donnée réelle de patient n’est utilisée pour la
  validation.
- **Critère d’acceptation d’une version :** tous les tests automatisés
  passent, `npm run lint` et `npm run build` réussissent, chaque contrôle
  manuel H est réalisé et consigné, et tout écart est justifié dans le
  journal.

## Exigences et vérifications

Notation des tests : `fichier › nom du test`.

### Inclusion et pré-inclusion

| Réf. | Exigence | Risque | Vérification |
|---|---|---|---|
| ETU-01 | Seul un investigateur actif, ayant accepté la version courante du protocole, inclut un patient, et seulement si l’étude est ouverte aux inclusions. | H | Manuel M-01 ; `study-enrolment › parses a valid enrolment and only when study enrolment is ticked` ; `study.integration › enrolment is atomic: episode, enrolment, screening line and protocol schedule, no session` ; `› a locked study refuses every write, pauses the schedule and keeps its fingerprint` |
| ETU-02 | L’inclusion exige tous les critères d’inclusion à « oui », tous les critères de non-inclusion à « non », la confirmation médicale datée et l’attestation de l’information du patient. | H | `study-enrolment › eligibility requires every inclusion yes and every exclusion no` ; `› refuses ineligible, unattested or unconfirmed enrolments` |
| ETU-03 | Dysménorrhée : date des dernières règles récente (60 jours au plus) et durée de cycle plausible (21 à 35 jours). | M | `study-enrolment › dysmenorrhoea enrolment requires a recent cycle anchor and plausible length` |
| ETU-04 | L’épisode d’étude est créé sans séance ; le questionnaire initial et le carnet de référence sont proposés avant toute séance. | H | `study-enrolment › a study episode is created without a session` ; `study-schedule › enrolment schedules the baseline questionnaire and diaries only` ; `study.integration › enrolment is atomic: episode, enrolment, screening line and protocol schedule, no session` |
| ETU-05 | Le journal de pré-inclusion ne contient aucun identifiant et exige un motif, sauf patient non sollicité. | M | `study-enrolment › screening log requires a reason unless the patient was not approached` |
| ETU-06 | Le patient donne en ligne son accord de participation (version du texte conservée) avant la première réponse enregistrée. | H | Manuel M-02 |

### Questionnaires, scores et calendrier

| Réf. | Exigence | Risque | Vérification |
|---|---|---|---|
| ETU-10 | Les scores suivent les règles publiées de chaque instrument, y compris les items inversés et les données manquantes. | H | `instruments › ICIQ-UI SF sums…`, `› OAB-q SF transforms…`, `› IPSS and NIH-CPSI totals…`, `› PSS-10 reverses…`, `› PAC-SYM averages…` |
| ETU-11 | Un instrument sous licence dont le texte officiel n’est pas vérifié ne peut pas être présenté en production. Les libellés provisoires n’existent qu’en développement. | H | `instruments › licensed instruments without verified text are refused in production` ; contrôle de l’administration (tableau « Instruments ») |
| ETU-12 | Les réponses sont validées (bornes, dates, champs conditionnels) avant enregistrement ; seuls les champs du questionnaire sont conservés. | H | `instruments › numeric and date fields are validated` ; `› composed study forms prefix item ids and keep the safety screen first` |
| ETU-13 | Les temps de mesure suivent le jour 0 (première séance) et leurs fenêtres ; les cycles sont recalés sur la date de début déclarée. | H | `study-schedule › treatment timepoints follow day 0 and their windows` ; `› cycles start from the anchor and are re-anchored forward` |
| ETU-14 | Les heures de séance sont interprétées à l’heure de Paris, changements d’heure compris. | M | `study-schedule › local session times are converted in Paris time across DST` |
| ETU-15 | Le patient voit un seul questionnaire ouvert à la fois, dans l’ordre de priorité. | M | `study-schedule › the patient sees one open task at a time, by priority` |
| ETU-16 | Les questionnaires non remplis expirent à la fin de leur fenêtre ; une alerte signale le temps de mesure principal manquant. Les rappels ne contiennent aucune information de santé. | M | Manuel M-04 (`POST /api/jobs/tick` avec `JOBS_NOW`) |

### Séances codées et fidélité

| Réf. | Exigence | Risque | Vérification |
|---|---|---|---|
| ETU-20 | Une séance d’étude exige l’heure de début, des zones codées dans le catalogue actif (territoire, niveau, rôle, force, durée) et la check-list de fidélité. | H | `study-enrolment › study sessions require start time, coded zones and the fidelity checklist` |
| ETU-21 | Les séances de routine restent inchangées et ne portent aucun codage d’étude. | M | `study-enrolment › routine sessions are unchanged and carry no study coding` |
| ETU-22 | Le degré du gradient n’est jamais saisi : il est dérivé du catalogue (minimum de la proximité de la passerelle et du niveau de preuve de la cible). | H | `study-enrolment › gradient degree is the minimum of gateway proximity and target evidence` |
| ETU-23 | L’adhésion aux éléments essentiels est calculée sur les seuls items essentiels ; une adhésion incomplète crée un écart au protocole. | M | `study-enrolment › core adherence counts essential checklist items only` ; manuel M-03 |
| ETU-24 | Une séance 1 sans questionnaire initial est refusée, sauf reconnaissance explicite consignée en écart ; un questionnaire initial rempli après le début de la séance 1 crée un écart. | H | `study.integration › the first study session needs the baseline questionnaire or a recorded deviation` ; manuel M-03 |

### Événements indésirables

| Réf. | Exigence | Risque | Vérification |
|---|---|---|---|
| ETU-30 | Un événement grave exige au moins un critère de gravité (ICH E2A) ; évolution, date de résolution et décès restent cohérents. | H | `adverse-events › a serious event needs at least one valid criterion` ; `› outcome, resolution date and death stay consistent` |
| ETU-31 | Un événement grave déclenche une notification sans information de santé à l’équipe de vigilance et un bandeau dans l’administration jusqu’à sa prise en compte. | H | Manuel M-05 |
| ETU-32 | Une alerte qualifiée en événement indésirable ne peut l’être qu’une fois. | M | Manuel M-05 |

### Intégrité des données

| Réf. | Exigence | Risque | Vérification |
|---|---|---|---|
| ETU-40 | Les corrections ne portent que sur une liste fermée de champs ; la date et l’heure des séances et la check-list de fidélité en sont exclues. Les réponses des patients ne se corrigent jamais. | H | `corrections › parses a correction limited to whitelisted fields` ; `› session date, start time and fidelity are not correctable` |
| ETU-41 | Chaque correction conserve l’ancienne et la nouvelle valeur, le motif, la nature (erreur de saisie ou suivi), l’auteur et la date ; seuls les champs réellement modifiés sont tracés. | H | `corrections › diff keeps only the fields that change, in canonical form` ; `study.integration › adverse events and corrections leave a field-level trail` ; manuel M-06 |
| ETU-42 | Les règles de cohérence d’un événement indésirable s’appliquent aussi après correction ; un événement grave modifié repasse en attente de prise en compte. | H | `corrections › adverse-event consistency also applies after a correction` ; manuel M-06 |
| ETU-43 | Le retrait consigne le motif et le devenir des données, annule questionnaires et rappels à venir et bloque le lien patient. Après un retrait, seuls le suivi des événements indésirables et les corrections restent possibles. | H | `corrections › withdrawal needs a reason, a data decision and a confirmation` ; `study.integration › withdrawal cancels pending tasks and blocks treatment but keeps corrections and AE follow-up` ; manuel M-07 |
| ETU-44 | Une étude verrouillée refuse toute écriture : séances, réponses, événements, corrections, retraits. | H | `study.integration › a locked study refuses every write, pauses the schedule and keeps its fingerprint` ; manuel M-08 |
| ETU-45 | Toute écriture d’étude est journalisée (inclusion, séance, événement, correction, retrait, verrouillage, export). | M | Manuel M-06 à M-09 (lecture du journal d’audit) |

### Export de recherche

| Réf. | Exigence | Risque | Vérification |
|---|---|---|---|
| ETU-60 | Seuls les sujets ayant un accord de participation actif, sans opposition à l’utilisation de leurs données, sont exportés ; le journal de pré-inclusion garde toutes les lignes, sans relier les sujets exclus. | H | `study-export › only consenting subjects without an erasure request are exported` ; `study.integration › the export keeps consenting subjects only and carries no identifier, free text or date` |
| ETU-61 | Aucun texte libre, identifiant interne ou date calendaire n’est exporté ; sujets et investigateurs sont pseudonymisés. La date du jour 0 n’apparaît que sur autorisation explicite (`STUDY_EXPORT_CALENDAR_DATES`). | H | `study-export › free text, internal ids and calendar dates never reach the export` ; `study.integration › the export keeps consenting subjects only and carries no identifier, free text or date` |
| ETU-62 | Les dates sont exprimées en jours d’étude depuis la première séance (jour 0), y compris dans les corrections et les fenêtres de recueil. | H | `study-export › dates become study days counted from the first session` |
| ETU-63 | Le degré du gradient est dérivé du catalogue pour la région cible de l’indication. | H | `study-export › the gradient degree is derived for the indication's target region` |
| ETU-64 | L’empreinte du contenu ne dépend que des données : un export après verrouillage reproduit l’empreinte enregistrée au verrouillage. Les tâches planifiées ne modifient plus une étude verrouillée. | H | `study-export › the content fingerprint depends on the data, not on the time of export` ; `study.integration › a locked study refuses every write, pauses the schedule and keeps its fingerprint` ; manuel M-08 |
| ETU-65 | Le dictionnaire documente chaque colonne de chaque fichier ; les fichiers CSV et l’archive ZIP respectent leurs formats. | M | `study-export › the dictionary documents every column of every table` ; `› CSV cells are quoted only when needed` ; `› the ZIP archive is well formed` |
| ETU-66 | L’export ligne à ligne est réservé au gestionnaire de données ; chaque téléchargement est journalisé avec son empreinte. | H | `access.integration › only the data manager can download the pseudonymised study export` ; manuel M-09 |

### Confidentialité et accès

| Réf. | Exigence | Risque | Vérification |
|---|---|---|---|
| ETU-50 | Un praticien ne voit et ne modifie que ses propres épisodes, inclusions et déclarations. | H | `registry.integration › blocks cross-practitioner patient selection, session writes and linking` ; `study.integration › another practitioner cannot reach a study episode` |
| ETU-51 | Les pages d’administration et les exports sont refusés aux visiteurs anonymes et aux praticiens ; l’export de recherche est aussi refusé aux administrateurs ; le gestionnaire de données n’accède qu’à son espace. | H | `access.integration › anonymous visitors cannot render any admin page or download the export` ; `› practitioners cannot access admin pages, including direct links and exports` ; `› the research data space is reserved to data managers, who see no care data` |
| ETU-52 | Les liens patients et les liens de rappel sont des jetons à haute entropie dont seule l’empreinte est stockée. | H | Revue de code (`lib/tokens.ts`) |
| ETU-53 | La route des tâches planifiées n’accepte qu’un secret partagé (`JOBS_SECRET` ou `CRON_SECRET`, 16 caractères au moins), comparé en temps constant ; sans secret valable, elle est désactivée. | M | `jobs-auth › the scheduler route stays disabled without a usable secret` ; `› the scheduler route accepts either JOBS_SECRET or CRON_SECRET as a bearer token` ; `› the scheduler route refuses a missing, malformed or wrong token` |

## Contrôles manuels

À réaliser sur une base locale de démonstration, avec le compte praticien
investigateur et le compte administrateur du jeu d’essai.

| Réf. | Parcours | Résultat attendu |
|---|---|---|
| M-01 | Praticien non investigateur, puis investigateur n’ayant pas accepté le protocole : ouvrir « Nouveau patient ». | La section d’inclusion est absente, puis remplacée par l’invitation à accepter le protocole. |
| M-02 | Inclure un patient (hyperactivité vésicale), ouvrir le lien patient. | Note d’information et accord de participation obligatoires ; questionnaire initial puis carnet mictionnel. |
| M-03 | Enregistrer la séance 1 avant puis après le questionnaire initial ; répondre « non » à un élément essentiel de la check-list. | Refus sans reconnaissance ; écart consigné avec reconnaissance ; écart « éléments essentiels » consigné. |
| M-04 | Appeler `POST /api/jobs/tick` avec `JOBS_NOW` au-delà d’une fenêtre. | Questionnaire expiré, alerte de temps de mesure principal, rappel sans information de santé (transport console). |
| M-05 | Qualifier une alerte en événement grave. | Notification (console), bandeau d’administration jusqu’à la prise en compte, alerte marquée « qualifiée ». |
| M-06 | Corriger une zone (niveau) puis mettre à jour l’évolution d’un événement grave. | Historique des corrections complet sur la fiche épisode ; événement de nouveau en attente de prise en compte. |
| M-07 | Retirer un patient de l’étude (données conservées) puis ouvrir son lien. | Statut « retiré », questionnaires annulés, lien patient fermé ; déclaration d’événement toujours possible. |
| M-08 | Verrouiller l’étude, puis tenter séance, correction, réponse patient. | Toutes les écritures sont refusées ; l’empreinte de l’export de verrouillage figure au journal d’audit. |
| M-09 | Exporter les tables de recherche avec le compte gestionnaire de données. | Manifeste et dictionnaire présents, empreintes SHA-256 vérifiables, aucun texte libre ni identifiant direct. |

## Limites connues

- La date et l’heure d’une séance, et la check-list de fidélité, ne se
  corrigent pas dans l’application : l’équipe de recherche traite ces cas
  par une procédure écrite, consignée hors application.
- La randomisation des essais ultérieurs reste dans le système du promoteur.
- L’hébergement certifié HDS, l’avis du CPP, la conformité CNIL (MR-001 ou
  MR-003), les licences des questionnaires et les textes définitifs
  d’information sont des prérequis hors application.
