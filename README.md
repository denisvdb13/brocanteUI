# Brocante UI

Mock d’interface pour réserver des emplacements de brocante sur une carte interactive.

Le projet visera une intégration dans un site WordPress, avec une validation humaine des réservations, une page de configuration et un stockage MySQL. La première version est un mock autonome avec un stockage temporaire dans le navigateur.

## Mock actuel

- Carte Google Maps avec les 69 polygones du KML superposés : `D01` à `D34` et `G01` à `G35`.
- Plan SVG de secours généré à partir du même KML si Google Maps n’est pas configuré ou ne peut pas être chargé.
- Sélection d’un ou plusieurs emplacements directement sur la carte.
- Formulaire obligatoire pour le nom, le prénom et l’adresse e-mail.
- Récapitulatif avant confirmation définitive.
- Réservations stockées uniquement dans un tableau JavaScript en mémoire.
- E-mail de validation simulé avec le template « Réservation en cours de validation ».
- Aucun e-mail réel n’est envoyé et aucune donnée n’est envoyée à un serveur.

## Configuration Google Maps

Copiez `config.local.example.js` en `config.local.js`, puis renseignez `googleMapsApiKey` avec une clé ayant accès à l’API Maps JavaScript. Ce fichier local est ignoré par Git et ne doit pas être commité.

Sans clé configurée, le plan SVG de secours reste utilisable et un message l’indique.

## Données du plan

Le fichier `places.js` contient les polygones projetés pour le plan SVG et les coordonnées GPS pour Google Maps. Pour le régénérer après modification du KML :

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
