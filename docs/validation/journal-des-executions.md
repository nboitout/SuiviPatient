# Journal des exécutions de validation

Une entrée par version livrée ou par exécution de validation. Les exigences et
les contrôles cités sont définis dans `plan-de-validation.md`. Les résultats
sont consignés tels qu’obtenus ; tout échec ou écart est expliqué, avec la
décision prise.

## Modèle d’entrée

```
### AAAA-MM-JJ : <version ou commit>

- Exécutant :
- Environnement : système, Node.js, PostgreSQL, base de démonstration
- `npm test` : n réussis / n
- `npm run test:integration` : n réussis / n
- `npm run test:access` : n réussis / n
- `npm run lint` : OK / erreurs
- `npm run build` : OK / erreurs
- Contrôles manuels réalisés : M-01 … M-09 (résultat de chacun)
- Écarts et décisions :
```

## Exécutions

### 2026-12-07 : branche `feature/pelvis-rop-registry` (phases 0 à 7)

- Exécutant : Claude (assistant de développement), pour le porteur du projet
- Environnement : Windows 11, Node.js, PostgreSQL local PGlite (`npm run db:local`),
  schémas jetables ; base de démonstration `rop_ui_walkthrough` (données fictives du seed)
- `npm test` : 50 réussis / 50
- `npm run test:integration` : 15 réussis / 15 (dont migration des données V1
  à travers les six migrations de l’étude). Contrôle de sensibilité : sans le
  filtre « étude verrouillée » des tâches planifiées, le test de verrouillage échoue.
- `npm run test:access` : 7 réussis / 7 (sur le build de production local)
- `npx tsc --noEmit` : OK ; `npm run lint` : OK
- `npm run build` : échec avec Turbopack sur l’import des polices Google de
  `app/layout.tsx` (fichier non modifié par cette branche : « next/font/google
  queries have exactly one entry ») ; `next build --webpack` : OK.
- Contrôles manuels réalisés :
  - M-01 : invitation à accepter le protocole avant toute inclusion, puis
    section d’inclusion affichée : conforme.
  - M-02 : inclusion d’une patiente fictive (hyperactivité vésicale) sans
    séance ; lien patient : note d’information, accord de participation,
    questionnaire initial (libellés provisoires signalés), puis carnet
    mictionnel jour 1 sur 3 : conforme.
  - M-03 (partiel) : séance 1 codée (territoire du catalogue, niveau, rôle,
    force, durée) après le questionnaire initial ; adhésion aux éléments
    essentiels affichée en direct (75 %) ; séance enregistrée ; écarts
    « éléments essentiels non réalisés » et « carnet de référence incomplet »
    consignés. Le refus d’une séance 1 sans questionnaire initial n’a pas été
    rejoué à l’écran (couvert par le test d’intégration). Le questionnaire
    « après la séance 1 » (CEQ) est proposé au patient juste après la séance
    et a été rempli.
  - M-04 : serveur lancé avec `JOBS_NOW=2027-03-10T09:00:00Z`. Sans le jeton,
    `POST /api/jobs/tick` répond 401. Avec le jeton : 4 tâches expirées
    (bilan de fin de cure et carnet mictionnel associé « non rempli »),
    4 ouvertes (bilan à 3 mois « ouvert »), 1 alerte « échéance d’étude non
    complétée », 0 rappel (la patiente n’avait pas accepté les rappels).
    Conforme pour l’expiration, l’ouverture et l’alerte. Rappel vérifié dans
    la seconde partie de l’exécution (voir plus bas).
  - M-05 : alerte « réaction > 72 h » qualifiée en événement grave depuis la
    page Alertes. Notification console sans information de santé (référence
    de sujet et lien seulement) ; alerte marquée « qualifiée » ; journal
    RECORD_SERIOUS_ADVERSE_EVENT ; bandeau d’administration présent, puis
    disparu après la prise en compte (date de notification au promoteur
    saisie, journal ACKNOWLEDGE_ADVERSE_EVENT) : conforme.
  - M-06 et M-07 : voir la seconde partie de l’exécution.
  - M-09 (fait avant M-08) : export avec le compte gestionnaire de données :
    archive ZIP de 15 fichiers, manifeste et dictionnaire présents, sujets
    sous `PR-…` et investigateur sous `INV-…`, aucun texte libre, identifiant
    direct ni date calendaire ; degré du gradient 3 dérivé du catalogue
    (tibial-plantaire vers le bas appareil urinaire) ; événement grave
    exporté avec `from_alert=1` ; statuts de recueil corrects ; journal
    EXPORT_STUDY avec `content_sha256=b6ae45d7…85a28f9` : conforme.
  - M-08 : un code de confirmation erroné est refusé. Verrouillage avec
    « PELVIS-ROP » : statut « Verrouillée », empreinte affichée
    `b6ae45d7…85a28f9`, identique à celle de l’export précédent (la prise en
    compte de l’événement n’est pas une donnée exportée) ; journal
    LOCK_STUDY avec l’empreinte de chaque table. Côté praticien : ajout de
    séance, déclaration d’événement et correction de séance affichent
    « L’étude est verrouillée » sans formulaire : conforme (côté patient :
    voir la seconde partie).
- Seconde partie, même jour, sur la même base fictive. L’étude a d’abord été
  rouverte par une requête SQL (l’application ne permet pas de déverrouiller),
  avec `JOBS_NOW=2026-12-08T09:00:00Z` :
  - Second sujet fictif inclus (PR-17ED8CB6, hyperactivité vésicale) avec un
    e-mail de rappel fictif en `.invalid`. L’écran de création indique
    « valable 400 jours » : correctif vérifié.
  - M-04, rappel : la patiente accepte les rappels et remplit le
    questionnaire initial. Tick : 1 rappel envoyé (transport console) pour le
    carnet mictionnel ouvert. Adresse masquée dans le journal du serveur ;
    texte sans nom d’étude, d’indication ni de questionnaire, avec un lien
    personnel et un lien d’arrêt des rappels. Un second tick n’envoie rien
    (délai minimal entre deux messages). Le lien d’arrêt demande une
    confirmation avant d’agir : conforme.
  - M-06 : niveau de la zone 1 corrigé (L3 → L2, « erreur de saisie »), puis
    évolution de l’événement grave mise à jour (« résolu », date de
    résolution, « information nouvelle »). La fiche épisode affiche L2,
    « Résolu le 07/12/2026 » et un historique de 3 lignes (donnée, avant,
    après, nature, motif, auteur, date) ; journal CORRECT_STUDY_DATA et
    UPDATE_STUDY_DATA. Le bandeau de vigilance réapparaît dans
    l’administration jusqu’à une nouvelle prise en compte : conforme.
  - M-07 : retrait du second sujet (décision du patient, données
    conservées). Statut « Sorti de l’étude », 3 carnets annulés, ajout de
    séance masqué, déclaration d’événement toujours ouverte ; le lien patient
    affiche « Suivi terminé » ; un tick n’envoie plus de rappel ; journal
    WITHDRAW_STUDY : conforme.
  - M-08, second verrouillage : empreinte
    `9d292492…915f1a9d` (2 sujets), journal LOCK_STUDY. Le lien patient du
    premier sujet affiche « Suivi terminé » ; un envoi direct à
    `POST /api/patient/submit` avec ce lien est refusé (409) : conforme.
  - L’activité récente de l’administration affiche les libellés français
    (« Sortie d’étude », « Prise en compte d’un événement indésirable »…).
- Raccourcis de démonstration, sur la base fictive `rop_ui_walkthrough`
  uniquement : la page patient suit l’horloge réelle, pas `JOBS_NOW` ; pour
  montrer le questionnaire J2 le jour même, sa date d’ouverture a été avancée
  par SQL. L’étude verrouillée a été rouverte par SQL pour rejouer M-06 et
  M-07.
- Non rejoué à l’écran : le refus d’une séance 1 sans questionnaire initial
  (M-03, couvert par le test d’intégration).
- Écarts et décisions :
  - Corrigé : une date saisie était plafonnée à la date UTC, ce qui empêchait
    entre minuit et 1 h (2 h en été), heure de Paris, d’enregistrer une séance
    d’étude du jour ; le plafond suit désormais la date civile à Paris.
  - Corrigé : une alerte « échéance d’étude non complétée » proposait
    « Qualifier en événement indésirable ». Un questionnaire manqué n’est pas
    un événement de santé : lien masqué, page de déclaration et serveur
    refusent cette alerte (test d’intégration ajouté).
  - Corrigé : « valable 400jours » (espace manquant) à la création du lien
    patient ; lettre « s » parasite avant le code
    patient dans la liste des alertes ; « 1 actifs » dans l’en-tête des
    investigateurs.
  - Corrigé : les actions d’étude apparaissaient en codes bruts dans
    l’activité récente de l’administration ; elles ont maintenant un libellé.
  - À décider : construction de production avec Turbopack dans ce dossier.

## 27 décembre 2026 : calendrier du livre (J3-J4 après chaque séance)

Le calendrier de l’étude suit le chapitre 2 du livre (2.2 et 9.4) : une à trois
séances sans délai fixe, un point 3 à 4 jours après chacune, et le résultat
principal au point qui suit la dernière. Les bilans à J90 et J180 sont retirés.
Le praticien enregistre la décision de fin de cure. Base locale jetable,
patients fictifs.

- Tests unitaires : 67 réussis.
- Tests d’intégration (PostgreSQL) : 21 réussis. Au premier passage, 4 ont
  échoué (réponses fictives incomplètes, nettoyage d’un test) ; après
  correction, les deux fichiers concernés ont été relancés, les autres non.
- Tests d’accès sur l’application compilée : 7 réussis.
- Migration appliquée sur une base vide, sans écart avec le schéma.
- Étude fictive chargée (32 patients), export produit, écrans du point J3-J4 et
  de la fin de cure vérifiés dans un navigateur.

## 28 décembre 2026 : tableaux de bord praticien, communauté et étude

Le praticien voit les résultats de ses patients. L'administration et l'équipe de
recherche voient deux pages distinctes : résultats de la communauté (suivi courant,
descriptifs, sans les patients de l'étude) et résultats scientifiques (critère du
protocole 0.3). L'efficacité reste masquée jusqu'au verrouillage, sauf si tous les
sujets sont fictifs. Aucune migration. Base locale jetable, patients fictifs.

- Tests unitaires : 73 réussis.
- Tests d'intégration (PostgreSQL) : 22 réussis.
- Tests d'accès sur l'application compilée : 7 réussis.
- Écrans vérifiés dans un navigateur, largeur ordinateur et téléphone.
- Choix à confirmer : seuil de 30 % ; pour les règles douloureuses, le retour au
  fonctionnement habituel est lu au dernier point J3-J4.
