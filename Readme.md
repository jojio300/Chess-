# ♟ Échiquier

Un jeu d’échecs élégant et gratuit : jouez sur le même appareil, défiez un adversaire en ligne ou regardez une partie publique en direct.

<p align="center">
  <a href="https://jojio300.github.io/Chess-/"><strong>Jouer à Échiquier →</strong></a>
</p>

## En bref

- **Les règles** : coups légaux, échec et mat, pat, roque, prise en passant, promotion et nulles.
- **Les conseils** : cases possibles et explications quand un coup est interdit ou que le roi doit être protégé.
- **Le jeu en ligne** : matchmaking PeerJS sans compte ni code, ou invitation privée par code.
- **Le direct** : regardez la partie publique, suivez les coups et échangez dans le chat.
- **Le bilan** : historique en notation algébrique, pièces capturées, durée, résultat et export PGN.

> **Salon public :** une seule partie peut être jouée à la fois. Les coups et le chat sont visibles par les spectateurs ; évitez d’y partager des informations personnelles. Les parties privées par invitation ne sont visibles que par leurs joueurs.

## Lancer en local

Le jeu local ne demande aucune installation. Depuis la racine du dépôt, lancez un petit serveur statique :

```sh
python3 -m http.server 8000
```

Ouvrez ensuite <http://localhost:8000>. Le jeu en ligne et PeerJS demandent une connexion Internet.

## Publier avec GitHub Pages

Le dépôt contient le workflow de déploiement. Dans **Settings → Pages**, choisissez **GitHub Actions** comme source ; les publications sur `main` déclenchent ensuite le déploiement.

## Crédits des pièces

Les pièces SVG **Cburnett** sont créées par **Colin M. L. Burnett** et proviennent du dossier [`public/piece/cburnett`](https://github.com/lichess-org/lila/tree/e3d5db6a1e911daca10dcb10c9cd7deeaf802ee1/public/piece/cburnett) du projet [Lichess Lila](https://github.com/lichess-org/lila). Selon le fichier [`COPYING.md`](https://github.com/lichess-org/lila/blob/e3d5db6a1e911daca10dcb10c9cd7deeaf802ee1/COPYING.md) de Lila, ce jeu de pièces est distribué sous **GNU GPL v2 ou ultérieure**. Une copie de la licence est fournie dans [`third-party-licenses/GPL-2.0.txt`](third-party-licenses/GPL-2.0.txt).

## Technologies

HTML, CSS et JavaScript sans étape de compilation. Les parties en ligne utilisent PeerJS pour la signalisation et une connexion directe entre navigateurs ; aucun serveur de jeu personnel n’est à héberger.
