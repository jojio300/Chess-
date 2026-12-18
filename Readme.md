# Échiquier

Un jeu d’échecs statique en français, jouable sur le même appareil ou à distance entre deux navigateurs. Aucun compte, backend ou serveur de jeu personnel à installer.

## Hébergement GitHub Pages

Après activation, le site sera disponible sur [GitHub Pages](https://jojio300.github.io/Chess-/) et se redéploiera à chaque mise à jour de `main`. Pour l’activer, ouvrez **Settings → Pages** sur GitHub et choisissez **GitHub Actions** comme source de déploiement. Ensuite, lancez **Deploy to GitHub Pages** depuis l’onglet **Actions** (ou poussez un changement sur `main`).

## Lancer le jeu

Le jeu local fonctionne sans télécharger de dépendance. Ouvrez le dossier avec un petit serveur web local, par exemple :

```sh
python3 -m http.server 8000
```

Puis ouvrez <http://localhost:8000>. Le mode local fonctionne sur le même appareil. Pour jouer à distance, les joueurs doivent avoir accès à Internet : PeerJS est chargé à la demande depuis esm.sh et utilise son service public de signalisation pour établir une connexion directe entre navigateurs. Le salon public partagé permet de trouver un adversaire sans compte ni code ; il ne prend en charge qu’une partie publique à la fois. Les visiteurs peuvent la regarder et participer au chat public. Les invitations privées par code restent disponibles, avec un chat limité aux joueurs. N’envoyez pas d’informations personnelles dans le chat public. La connexion peut nécessiter un relais fourni par PeerJS si le réseau empêche une connexion directe.

## Fonctionnalités

- Règles d’échecs : coups légaux, échec, mat, pat, roque, prise en passant, promotion et nulles.
- Indication des déplacements possibles et explication des coups impossibles, notamment lorsque le roi doit d’abord être protégé.
- Parties locales ou en ligne PeerJS, avec recherche d’adversaire et invitation privée par code.
- Partie publique observable en direct, avec historique synchronisé et chat commun aux joueurs et spectateurs.
- Historique des coups en notation algébrique, pièces capturées, annulation locale et copie du PGN.
- Bilan avec durée, nombre de coups et résultat de la partie.

Les parties ne sont pas sauvegardées sur un serveur.
