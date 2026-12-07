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
