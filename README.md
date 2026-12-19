# Brocante UI

Mock d’interface pour réserver des emplacements de brocante sur un plan interactif.

Le projet visera une intégration dans un site WordPress, avec une validation humaine des réservations, une page de configuration et un stockage MySQL. La première version est un mock autonome avec un stockage temporaire dans le navigateur.

## Mock actuel

- Plan simplifié avec huit emplacements, dont deux indisponibles.
- Formulaire obligatoire pour le nom, le prénom et l’adresse e-mail.
- Récapitulatif avant confirmation définitive.
- Possibilité d’ajouter plusieurs emplacements à une même demande.
- Réservations stockées uniquement dans un tableau JavaScript en mémoire.
- E-mail de validation simulé avec le template « Réservation en cours de validation ».
- Aucun e-mail réel n’est envoyé et aucune donnée n’est envoyée à un serveur.

## Lancer le mock localement

Ouvrez `index.html` dans un navigateur, ou démarrez un serveur local en loopback :

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Puis ouvrir `http://127.0.0.1:8000`.

## Prochaines étapes

- Remplacer le plan simplifié par la découpe définitive des emplacements.
- Connecter le stockage temporaire à une base MySQL.
- Ajouter les pages de validation et de configuration.
- Intégrer l’interface dans WordPress et connecter l’envoi des e-mails.
