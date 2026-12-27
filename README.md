# Tokyo Quest Map

Carte de Tokyo façon jeu vidéo, installable sur iPhone. Site 100 % statique : aucun compte, aucune clé, aucun serveur.

## Mettre en ligne sur GitHub Pages (gratuit, HTTPS inclus)

À faire de préférence sur un ordinateur.

1. Crée un compte sur https://github.com si besoin.
2. En haut à droite : **+** > **New repository**. Nom : `tokyo-quest-map`. Choisis **Public**, puis **Create repository**.
3. Sur la page du dépôt vide, clique **uploading an existing file**.
4. Décompresse le zip, ouvre le dossier, sélectionne **tout son contenu** (pas le dossier lui-même) et glisse-le dans la page. `index.html` doit être à la racine.
5. Clique **Commit changes**.
6. **Settings** > **Pages** > Source : **Deploy from a branch** > Branch : **main**, dossier **/ (root)** > **Save**.
7. Attends 1 à 2 minutes et recharge la page : l'adresse apparaît, du type `https://ramibenzz71.github.io/Tokyo-quest-map/`.

## Installer sur l'iPhone

1. Ouvre l'adresse dans **Safari**, en Wi-Fi.
2. **Partager** > **Sur l'écran d'accueil** > **Ajouter**.
3. Lance l'app depuis l'icône, touche **Activer ma position**, puis autorise la position et les mouvements (boussole).
4. Toujours en Wi-Fi, parcours et zoome sur les quartiers du jour : le fond de carte déjà vu reste disponible hors ligne.

## Mettre à jour

Dans `sw.js`, change `VERSION` (`v1` devient `v2`), puis renvoie les fichiers modifiés. L'iPhone prend la nouvelle version au deuxième lancement.

Pour changer d'hôtel : première ligne de code de `app.js` (`HOTEL`, coordonnées dans l'ordre longitude, latitude).

## Données et licences

- Fond de carte : OpenFreeMap, © OpenMapTiles, © contributeurs OpenStreetMap (ODbL)
- Toilettes, ATM, konbini : Overture Maps, version 2026-11-18 (OpenStreetMap ODbL, CDLA-Permissive 2.0 et autres sources)
- Lignes et stations : Mini Tokyo 3D (MIT, © Akihiko Kusanagi)
- MapLibre GL JS (BSD-3), polices DotGothic16 et M PLUS Rounded 1c (SIL OFL)

`tools/` contient les scripts qui régénèrent `data/`. L'app n'en a pas besoin.
