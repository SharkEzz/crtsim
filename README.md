# CRT workbench

Simulateur d'écran cathodique, avec un ordinateur imaginaire de 1984 (l'ORISON-16) qui tourne dessus.

    npm install
    npm run dev      # serveur de développement
    npm run build    # dist/crt-workbench.html, un seul fichier, à ouvrir par double-clic
    npm test         # construit, puis rejoue un scénario complet dans Chromium
    npm run format   # Prettier

## Organisation

| Dossier        | Contenu                                                                           |
| -------------- | --------------------------------------------------------------------------------- |
| `js/main.js`   | démarrage et boucle d'affichage                                                   |
| `js/config/`   | réglages du moniteur et presets                                                   |
| `js/tube/`     | moteur WebGL ; `shaders/` a un fichier par passe                                  |
| `js/audio/`    | sons du moniteur, lecteur de musique                                              |
| `js/machine/`  | ordinateur, disque, fichiers d'origine, police, éditeur, BASIC, chat, aide        |
| `js/programs/` | dessin, jeux, effets, images et vidéos                                            |
| `js/desktop/`  | bureau, fenêtres et applications                                                  |
| `js/ui/`       | page autour de l'écran : état partagé, panneau, vue, saisie, lien avec la machine |

La machine ne connaît la page qu'à travers `js/ui/host.js`. Les variables que plusieurs modules
de `js/ui/` réassignent sont dans `state` (`js/ui/state.js`).

## Tests

`test/smoke.mjs` compare la page à `test/golden.json`, enregistré sur la version d'origine en un seul
fichier. Il utilise `/usr/bin/chromium`, ou le chemin donné dans la variable `CHROMIUM`.

- `node test/smoke.mjs <url|fichier> --only=basic,desk` : quelques sections seulement.
- `--write` : enregistre une nouvelle référence, après un changement de comportement voulu.
- `--gl` : compare aussi l'image du tube au pixel près. Cela dépend de la machine : enregistrer
  d'abord une référence à part avec `--write --gl --golden=<fichier>`.
