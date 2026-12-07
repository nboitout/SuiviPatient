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

- Exécutant : Claude (assistant de développement), pour Nicolas Boitout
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
    complétée », 0 rappel (aucun n’était dû à cette date : la partie
    « rappel sans information de santé » reste à observer). Conforme pour
    l’expiration, l’ouverture et l’alerte.
  - M-05 : alerte « réaction > 72 h » qualifiée en événement grave depuis la
    page Alertes. Notification console sans information de santé (référence
    de sujet et lien seulement) ; alerte marquée « qualifiée » ; journal
    RECORD_SERIOUS_ADVERSE_EVENT ; bandeau d’administration présent, puis
    disparu après la prise en compte (date de notification au promoteur
    saisie, journal ACKNOWLEDGE_ADVERSE_EVENT) : conforme.
  - M-06 et M-07 : non rejoués à l’écran (couverts par les tests
    d’intégration des corrections et du retrait).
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
    « L’étude est verrouillée » sans formulaire. La réponse patient après
    verrouillage n’a pas été rejouée à l’écran (refus présent dans la route
    d’envoi et la page patient) : conforme pour le reste.
- Raccourci de démonstration : la page patient suit l’horloge réelle, pas
  `JOBS_NOW`. Pour montrer le questionnaire J2 le jour même, sa date
  d’ouverture a été avancée par une requête SQL sur la base fictive
  `rop_ui_walkthrough` uniquement.
- Écarts et décisions :
  - Corrigé : une date saisie était plafonnée à la date UTC, ce qui empêchait
    entre minuit et 1 h (2 h en été), heure de Paris, d’enregistrer une séance
    d’étude du jour ; le plafond suit désormais la date civile à Paris.
  - Corrigé : une alerte « échéance d’étude non complétée » proposait
    « Qualifier en événement indésirable ». Un questionnaire manqué n’est pas
    un événement de santé : lien masqué, page de déclaration et serveur
    refusent cette alerte (test d’intégration ajouté).
  - Corrigé : « valable 400jours » (espace manquant) à la création du lien
    patient (non revérifié à l’écran) ; lettre « s » parasite avant le code
    patient dans la liste des alertes ; « 1 actifs » dans l’en-tête des
    investigateurs.
  - Corrigé : les actions d’étude apparaissaient en codes bruts dans
    l’activité récente de l’administration ; elles ont maintenant un libellé.
  - À décider : construction de production avec Turbopack dans ce dossier.
