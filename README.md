# CRT workbench

Simulateur d'écran cathodique, avec un ordinateur imaginaire de 1984 (l'ORISON-16) qui tourne dessus.

Il faut Node 26 ou plus récent.

    npm install
    npm run dev      # serveur de développement
    npm run build    # dist/crt-workbench.html, un seul fichier, à ouvrir par double-clic
    npm test         # vérifie les types, construit, puis rejoue un scénario complet dans Chromium
    npm run typecheck
    npm run format   # Prettier

## La tour

L'ordinateur est à gauche de l'écran, et se commande à la souris. Dans une fenêtre étroite, le bouton
Zoom ou la molette recule jusqu'à voir tout le bureau.

- **ON/OFF** : coupe l'ordinateur, pas le moniteur, qui a son propre bouton. Recharger la page le
  rallume toujours.
- **RESET** : redémarre, en comptant à nouveau la mémoire. Ctrl+Alt+Suppr va plus vite.
- **TURBO** : 12 ou 6 MHz. À 6, tout va deux fois moins vite, sauf la musique, l'heure et le modem.

Le démarrage prend 18 secondes, comme sur une machine de l'époque : Échap abrège le compte de la
mémoire, et « Skip the memory test », dans les réglages ou le setup, démarre en une seconde. Suppr,
pendant le démarrage, ouvre le setup du BIOS. Le disque C: garde les fichiers dans le
navigateur : sa vraie place est donc bien plus petite que les 500 Mo affichés.

## Organisation

| Dossier         | Contenu                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `src/main.ts`   | démarrage et boucle d'affichage                                                                      |
| `src/config/`   | réglages du moniteur et presets                                                                      |
| `src/tube/`     | moteur WebGL ; `shaders/` a un fichier par passe                                                     |
| `src/scene/`    | boîtiers, bureau, mur et objets de la pièce (Three.js) ; modèles faits par les scripts de `blender/` |
| `src/audio/`    | sons du moniteur, lecteur de musique                                                                 |
| `src/machine/`  | ordinateur, shell, commandes, disque, BIOS, éditeur, gestionnaire de fichiers, BASIC, chat, aide     |
| `src/programs/` | dessin, jeux, effets, images et vidéos                                                               |
| `src/desktop/`  | bureau, fenêtres et applications                                                                     |
| `src/apps/`     | applications : un fichier chacune, trouvées toutes seules                                            |
| `src/os/`       | ce que le système prête aux applications, et leur vie du lancement à la fin                          |
| `src/ui/`       | page autour de l'écran : état partagé, panneau, vue, saisie, lien avec la machine                    |

La machine ne connaît la page qu'à travers `src/ui/host.ts`. Les variables que plusieurs modules
de `src/ui/` réassignent sont dans `state` (`src/ui/state.ts`).

## Écrire une application

Un fichier dans `src/apps/`, et c'est tout : son nom est celui de la commande. `HELP`, la touche Tab et
`C:\DOS` la connaissent aussitôt. Par exemple `src/apps/hello.ts` :

```ts
import { app } from '#/os/app.ts';

export default app({
  kind: 'command',
  help: 'HELLO name says hello.',
  async main(os, [name]) {
    name ??= await os.ask('Your name? ');
    os.print(`Hello, ${name}!`, 14);
  },
});
```

`main` se lit de haut en bas : elle attend une ligne (`os.ask`), une touche (`os.key`) ou un moment
(`os.sleep`) avec `await`, et la commande est finie quand elle se termine. Ctrl+C l'arrête à l'`await` où
elle en est ; un bloc `finally` s'exécute quand même.

`kind` dit où elle vit : `command` à l'invite, `text` pour tout l'écran en caractères (`os.screen`), `pixels`
pour tout l'écran en points (`os.screen`, ou `os.grid` en 320 x 200 pour un jeu). Celles qui prennent l'écran
dessinent, puis attendent une touche ou l'image suivante :

```ts
for (;;) {
  draw();
  const k = await os.key(); // un caractère, ou un nom : Enter, ArrowUp, Escape…
  if (!k || k === 'Escape') return; // '' : l'écran s'en va, c'est le moment d'enregistrer
}
```

```ts
while (await os.frame()) {
  os.grid.clr();
  os.grid.disc(160 + 80 * Math.sin(os.time), 100, 12, 14);
}
```

Esc ferme une application qui ne lit jamais le clavier. Ce qu'elle change au moniteur avec `os.tube`
revient à sa place quand elle s'arrête, même sur une erreur.

`window` met l'application dans une fenêtre du bureau, qui a ses propres coordonnées. Son nom, tapé à
l'invite, ouvre le bureau sur elle. Un bouton se dessine à chaque image et dit s'il vient d'être pressé :

```ts
export default app({
  kind: 'window',
  help: 'Counts clicks.',
  size: [16, 5], // en caractères
  async main(os) {
    const { win } = os;
    let n = 0;
    while (await os.frame()) {
      win.clear();
      if (win.button(8, 8, 'Count')) n++;
      win.text(8, 28, String(n));
    }
  },
});
```

`icon` est l'icône du bureau : la dessiner avec `ICONS`, puis recopier le fichier `.ICN` (`EXPORT` le donne).
`opens` dit quels fichiers l'application ouvre, au bureau, dans `FILER` et à l'invite.

`src/apps/` contient un exemple de chaque sorte : `cal.ts`, `filer.ts`, `snake.ts` et `mines.ts`. Tout ce que le système prête est dans
`src/os/os.ts`. Pendant `npm run dev`, enregistrer le fichier suffit : la commande suivante lance la
nouvelle version, sans redémarrer la machine.

`WRITER` (`src/apps/writer.ts`) est l'exemple le plus complet d'application en texte : menus, souris,
raccourcis avec Ctrl, questions, fichiers. C'est un traitement de texte. Ses `.DOC` restent des fichiers
lisibles, que `TYPE` montre et qu'`EDIT` modifie, et `Export for Word` en fait un `.RTF`.

### Aller sur le réseau

Il faut une ligne : l'application `Modem` du bureau la tient tant que sa fenêtre est ouverte, et la
fermer raccroche. Les voyants du boîtier posé à côté de l'écran sont ceux de cette fenêtre. À l'invite, `DIAL` fait la même chose jusqu'à `DIAL /H`. `os.fetch()` lit alors une
adresse ; une commande, comme `WEATHER`, qui ne trouve pas de ligne passe elle-même un appel bref :

```ts
const page = await os.fetch('https://fr.wikipedia.org/wiki/Minitel');
if (page.ok) os.print(page.text().length);
```

Le navigateur ne laisse une page lire que les sites qui l'acceptent (la météo, Wikipédia). Pour les
autres, il faut un relais, un petit programme à lancer sur le même ordinateur :

```sh
npm run modem              # donne un numéro, à taper une fois dans la fenêtre du Modem
npm run modem -- --new     # change de numéro
```

Il va chercher les pages et les rend telles quelles. Il n'écoute que cet ordinateur (port 1984), ne
répond qu'à qui connaît son numéro (gardé dans `.modem`, hors de git) et refuse les adresses du réseau
local. Rien d'autre n'en dépend. La vitesse de la ligne se règle dans le
setup du BIOS.

`WEB` est le navigateur : `WEB` seul ouvre des pages de 1984, qui sont des fichiers `.HTM` de `C:\WEB`
à modifier avec `EDIT` ; `WEB fr.wikipedia.org/wiki/Minitel` ouvre une adresse et `WEB deux mots` les
cherche. Texte, liens, tableaux et images en seize couleurs, sans feuille de style ni JavaScript.

### La donner à quelqu'un

```sh
npm run app -- icons        # exe/ICONS.EXE, avec tout ce qu'il importe
npm run app -- ~/essai.ts   # un fichier d'ailleurs convient aussi
```

Déposé sur la page, même ouverte par double-clic, le `.EXE` s'installe dans `C:\DOS` à la place de la
version précédente. Il contient vraiment son code : `COPY` le copie, `DEL` l'enlève. Il tourne dans la
page sans aucune barrière et peut donc tout y lire : n'installer que ce dont on connaît l'auteur.

Si une application lancée par `AUTOEXEC.BAT` bloque la machine à chaque démarrage : Ctrl+Alt+Suppr,
puis Suppr tout de suite, ouvre le setup du BIOS. Dans `ADVANCED CMOS SETUP`, `Run AUTOEXEC.BAT` se
met sur `Disabled`, et F10 enregistre.

## TypeScript et modules

Rien n'est transpilé côté Node : le test et `vite.config.ts` sont exécutés tels quels, et `tsc` ne fait
que vérifier les types. D'où quelques règles, que `tsconfig.json` fait respecter :

- pas de syntaxe qui produit du code (`enum`, `namespace`, propriétés déclarées dans un constructeur) ;
- les imports portent l'extension `.ts`, et `import type` pour les types ;
- `#/` désigne `src/` (champ `imports` de `package.json`), pour passer d'un dossier à l'autre ;
- les shaders sont des fichiers `.glsl`, importés avec `with { type: 'text' }`. Vite 8.4 ne lit pas encore
  cet attribut : un petit plugin de `vite.config.ts` s'en charge. Node le lit avec
  `--experimental-import-text`, mais rien de ce qu'il exécute ici ne charge les shaders.

Les types des réglages sont déduits de `GROUPS` (`src/config/settings.ts`) : y ajouter une ligne suffit.
Ce que la machine attend de la page est décrit par `Host` (`src/machine/types.ts`).

## Tests

`test/smoke.ts` compare la page à `test/golden.json`, enregistré sur la version d'origine en un seul
fichier. Il utilise `/usr/bin/chromium`, ou le chemin donné dans la variable `CHROMIUM`.

- `node test/smoke.ts <url|fichier> --only=basic,desk` : quelques sections seulement.
- `--write` : enregistre une nouvelle référence, après un changement de comportement voulu.
- `--gl` : compare aussi l'image du tube au pixel près. Cela dépend de la machine : enregistrer
  d'abord une référence à part avec `--write --gl --golden=<fichier>`.

`test/gallery.ts` photographie chaque preset à trois distances (moniteur, verre, gros plan), plus
quelques scènes à part (éteint, allumage, démagnétisation, aimant), sur la carte graphique :

    npm run build && npm run gallery -- --out=gallery/avant     # avant un changement de rendu
    npm run build && npm run gallery -- --before=gallery/avant  # après : gallery/courant/index.html

Dans `index.html`, un clic sur une image alterne l'ancienne et la nouvelle, et chaque image porte son
écart moyen avec l'ancienne (de 0 à 255 par canal). `--only=vhs,off` limite aux presets et scènes
dont le nom contient l'un de ces mots ; `--set=ae=1,camGrain=0.6` impose des réglages par-dessus
chaque preset, pour essayer. Le dossier `gallery/` n'est pas suivi par git.

`test/bench.ts` mesure ce que coûte chaque passe du tube, en millisecondes par image, pour un preset
en RGB et un en composite : `npm run build && npm run bench`. Lui donner un autre fichier construit
pour comparer deux versions.
