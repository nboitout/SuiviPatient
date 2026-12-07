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
    essentiels affichée en direct (75 %) ; séance enregistrée.
  - M-04 à M-09 : non réalisés lors de cette exécution.
- Écarts et décisions :
  - Corrigé : une date saisie était plafonnée à la date UTC, ce qui empêchait
    entre minuit et 1 h (2 h en été), heure de Paris, d’enregistrer une séance
    d’étude du jour ; le plafond suit désormais la date civile à Paris.
  - À corriger : « valable 400jours » (espace manquant) sur l’écran de création
    du lien patient.
  - À décider : construction de production avec Turbopack dans ce dossier.
