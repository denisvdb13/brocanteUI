# Brocante UI

Mock d’interface pour réserver des emplacements de brocante sur un plan interactif.

Le projet visera une intégration dans un site WordPress, avec une validation humaine des réservations, une page de configuration et un stockage MySQL. La première version est un mock autonome avec un stockage temporaire dans le navigateur.

## Mock actuel

- Plan SVG généré depuis `data/brocante-boulevard-martin.kml`.
- 69 emplacements cliquables : `D01` à `D34` et `G01` à `G35`.
- Sélection d’un ou plusieurs polygones directement sur le plan, à la souris ou au clavier.
- Formulaire obligatoire pour le nom, le prénom et l’adresse e-mail.
- Récapitulatif avant confirmation définitive.
- Réservations stockées uniquement dans un tableau JavaScript en mémoire.
- E-mail de validation simulé avec le template « Réservation en cours de validation ».
- Aucun e-mail réel n’est envoyé et aucune donnée n’est envoyée à un serveur.

Le fichier `places.js` contient les polygones projetés dans le plan. Pour le régénérer après modification du KML :

```bash
python3 scripts/generate_places.py
```

## Lancer le mock localement

Ouvrez `index.html` dans un navigateur, ou démarrez un serveur local en loopback :

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Puis ouvrez `http://127.0.0.1:8000`.

## Prochaines étapes

- Connecter le stockage temporaire à une base MySQL.
- Ajouter les pages de validation et de configuration.
- Intégrer l’interface dans WordPress et connecter l’envoi des e-mails.
