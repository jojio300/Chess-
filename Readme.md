# Échiquier

Un jeu d’échecs statique en français, jouable sur le même appareil ou à distance entre deux navigateurs. Aucun compte, backend ou serveur de jeu personnel à installer.

## Hébergement GitHub Pages

Après activation, le site sera disponible sur [GitHub Pages](https://jojio300.github.io/Chess-/) et se redéploiera à chaque mise à jour de `main`. Pour l’activer, ouvrez **Settings → Pages** sur GitHub et choisissez **GitHub Actions** comme source de déploiement. Ensuite, lancez **Deploy to GitHub Pages** depuis l’onglet **Actions** (ou poussez un changement sur `main`).

## Lancer le jeu

Le jeu local fonctionne sans télécharger de dépendance. Ouvrez le dossier avec un petit serveur web local, par exemple :

```sh
python3 -m http.server 8000
```

Puis ouvrez <http://localhost:8000>. Le mode local fonctionne sur le même appareil. Pour jouer à distance, les deux joueurs doivent avoir accès à Internet : PeerJS est chargé à la demande depuis esm.sh et utilise son service public de signalisation pour établir une connexion directe entre navigateurs. La recherche automatique utilise un salon PeerJS public partagé : le premier navigateur disponible l’ouvre, et un adversaire le rejoint. Sans service de matchmaking supplémentaire ni compte, un seul match public peut être actif à la fois ; les joueurs suivants attendent. L’invitation privée par code reste disponible. La connexion peut nécessiter un relais fourni par PeerJS si le réseau empêche une connexion directe.

## Fonctionnalités

- Règles d’échecs : coups légaux, échec, mat, pat, roque, prise en passant, promotion et nulles.
- Indication des déplacements possibles et explication des coups impossibles, notamment lorsque le roi doit d’abord être protégé.
- Parties locales ou en ligne PeerJS, avec recherche d’adversaire et invitation privée par code.
- Historique des coups en notation algébrique, pièces capturées, annulation locale et copie du PGN.
- Bilan avec durée, nombre de coups et résultat de la partie.

Les parties ne sont pas sauvegardées sur un serveur.
