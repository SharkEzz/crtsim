# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Le README (en français) décrit les dossiers et les règles TypeScript ; ce fichier ajoute ce qui demande d'avoir lu plusieurs modules. Le README, les messages de commit et les commentaires de `test/` et de la configuration sont en français ; les commentaires de `src/` et les textes affichés par la page sont en anglais.

## Commandes

```sh
npm run dev         # serveur de développement
npm run build       # dist/crt-workbench.html, un seul fichier autonome
npm run typecheck   # tsc deux fois : src/, puis test/ et vite.config.ts
npm run format      # Prettier, shaders .glsl compris ; pas d'autre linter
npm test            # typecheck, build, puis toute la suite dans Chromium
```

Une partie des tests (les noms sont dans `SECTIONS`, en tête de `test/smoke.ts`) :

```sh
npm run build && node test/smoke.ts dist/crt-workbench.html --only=basic,desk
TIMES=1 node test/smoke.ts dist/crt-workbench.html    # durée de chaque section
```

Le test lit le fichier construit : relancer le build avant, sinon il juge l'ancien code. Il lui faut `/usr/bin/chromium`, ou la variable `CHROMIUM`.

Pour juger un changement de rendu à l'œil, la galerie photographie chaque preset à trois distances sur la carte graphique (une minute) :

```sh
npm run build && npm run gallery -- --out=gallery/avant      # avant
npm run build && npm run gallery -- --before=gallery/avant   # après : gallery/courant/index.html
npm run gallery -- --only=vhs,off --out=<dossier>            # quelques presets ou scènes
npm run gallery -- --set=ae=1,camGrain=0.6 --out=<dossier>   # un réglage imposé à tous, pour essayer
```

La galerie donne aussi le temps moyen d'une image. Pour savoir quelle passe coûte :

```sh
npm run build && npm run bench                 # millisecondes par passe, en RGB et en composite
npm run bench -- <autre fichier construit>     # la même mesure sur une ancienne version
```

## Contraintes

- Node ≥ 26 exécute les `.ts` directement, sans transpilation : syntaxe effaçable seulement (ni `enum`, ni `namespace`, ni propriété déclarée dans les paramètres d'un constructeur), extension `.ts` dans les imports, `import type` pour les types, `#/` pour `src/`.
- Les shaders sont importés avec `with { type: 'text' }`, que seul le petit plugin de `vite.config.ts` rend possible. Un module qui les importe (`tube.ts`) ne se charge donc pas tel quel dans Node.
- À partir de Vite 8.5, `experimental: { importAttributes: true }` devrait remplacer ce plugin (vu dans la bêta, pas essayé).

## Architecture

À chaque image, `step()` dans `src/main.ts` enchaîne : musique, `Computer.tick()` (la machine peint `px`, une image RGBA), `Tube.frame()` (la transforme en écran cathodique), puis le son, qui dépend de l'état du tube.

**Machine et page.** `src/machine/` ne touche pas à la page : tout passe par l'interface `Host` (`machine/types.ts`), implémentée par `ui/host.ts`. Une nouvelle capacité demande les deux. Seule exception, `localStorage` (disque, meilleurs scores), lu et écrit sur place.

**`Computer`** (`machine/computer.ts`) est une machine à états sans `await` :

- `out` est la file de ce qui reste à afficher : caractères, pauses, fonctions à lancer. `say`, `wait` et `do` y ajoutent ; `tick()` la vide au rythme du réglage `baud`. Une commande qui doit suivre un affichage passe par `do()`.
- `rd` attend une ligne à l'invite (`ask`), `job` est un traitement qui avance par `step()` (BASIC, chat), `prog` est le programme qui occupe l'écran.
- `idle()` remet l'invite. Toute commande doit y revenir, sinon la machine reste muette.
- `choose(touches, suite)` attend une touche (O/N, « Abort, Retry, Fail? », `-- More --`) : c'est un `job`, et `idle()` reprend après.
- L'octet d'attribut d'une case est celui du PC : encre (bits 0 à 3), fond (4 à 6), clignotement (7). Le bit 8, ajouté, souligne ; le harnais des tests ramène les attributs à un octet quand rien n'est souligné, pour garder les empreintes d'avant. Les séquences ANSI ne sont lues par `put()` que si `ANSI.SYS` est chargé par `CONFIG.SYS`.

**Shell** (`machine/shell.ts`) : variables (`%NOM%`, `%1`), redirection (`>`, `>>`), filtres (`| MORE`, `SORT`, `FIND`), fichiers de commandes (`IF`, `GOTO`, `CALL`, `SHIFT`, `FOR`) et recherche de la commande. Une redirection reprend dans `out` ce que la commande vient d'y mettre : seul ce qui est affiché tout de suite est capté, pas ce qu'un `do()` affichera plus tard. Les commandes sont dans `machine/commands.ts` : `INTERNAL` pour celles du shell, `COMMANDS` pour celles qui sont des fichiers de `C:\DOS`. Un fichier de programme commence par une ligne qui dit ce qu'il lance (`runs()`), donc le renommer ne casse rien et l'effacer retire la commande. Une nouvelle commande demande une entrée dans `COMMANDS` (ou `INTERNAL`) et son texte dans `HELP` (`machine/help.ts`), sans quoi `HELP` et la touche Tab l'ignorent.

**Applications** (`src/apps/`, un fichier chacune). C'est la façon d'ajouter quelque chose ; les commandes, programmes et fenêtres d'avant restent tels quels et passent à cette écriture quand on y touche.

- `os/found.ts` les trouve (`import.meta.glob`) et les donne à `os/registry.ts`, que `commands.ts` écoute avec `watch()` pour remplir `COMMANDS`, `HELP`, `ALIAS` et la ROM. En développement, `found.ts` s'exécute à nouveau à chaque changement ; `registry.ts` jamais. Ne rien garder d'une application ailleurs que par `watch()` ou `applications`.
- `main()` est une fonction `async`. Elle n'attend que des promesses faites par `Task.wait()` (`os/task.ts`) : c'est là que l'application est arrêtée, par une exception `Stop`. Une nouvelle fonction de `os/os.ts` qui attend doit passer par `wait()`, et une qui affiche par `check()`, sinon une application arrêtée continue d'agir.
- `os/launch.ts` fait d'une commande un `job`. Ce qu'elle affiche n'existe pas encore quand `exec()` se termine : avec un filtre ou une redirection, le shell le reçoit à la fin par `launched`.
- `program()` (même fichier) en fait un `Program` pour celles qui prennent l'écran. `tick()` y réveille `frame()` et `sleep()` ; l'application dessine donc entre deux images, pas dans `draw()`. `key()` rend `Resize` quand le mode vidéo change : tout redessiner. `os.run(p)` prête l'écran à un autre programme et le reprend.
- Au bureau, `desktop/running.ts` met l'application dans une fenêtre. Elle dessine dans sa propre image (`os/pane.ts`), entre deux images du bureau, qui ne montre que la dernière terminée (`shown`, copiée par `frame()`). Un clic compte pour une seule image : `press` est remis à chaque `frame()`.
- Les icônes du bureau sont relues chaque seconde (`Desk.look()`) : celles de `APPS`, puis les applications qui ont encore leur fichier dans `C:\DOS`. Un fichier `C:\ICONS\<nom>.ICN` remplace n'importe laquelle.
- Un `.EXE` fait par `tools/app.ts` a une première ligne `OX:app {…}` (nom, sorte, aide, icône), lue sans rien exécuter ; le reste est son code, lancé par `Host.evaluate()` à l'ouverture seulement. `os/installed.ts` les trouve sur le disque : passer par `sh.apps()`, qui les réunit à celles de `src/apps/`, plutôt que par `applications`.
- Réseau : `Computer.online` dit si la ligne est ouverte. La fenêtre `apps/modem.ts` la tient et raccroche en se fermant, quelle qu'en soit la façon (`task.after`) ; `DIAL` la prend depuis l'invite. `Computer.call` dit quelle étape d'un appel on entend, et `received()` compte ce qui arrive. Sans ligne, `os.fetch()` (`os/os.ts`) échoue (`cut()`, `said` vaut `NO CARRIER`), sauf pour une commande (`dials`) : la vraie demande part tout de suite et `dial()` (`os/line.ts`) joue l'appel pendant qu'elle avance, sonne jusqu'à la réponse, puis raccroche à la fin. Côté page, `ui/net.ts` passe par le modem (`tools/modem.ts`, numéro dans `cmos.phone`), sinon directement. Une réponse du modem lui-même porte l'en-tête `x-modem` ; sans lui, c'est celle du site. `os.pause()` attend, mais une touche l'abrège. Les sons sont dans `audio/modem.ts`, que Node charge seul : `talk()` donne les étapes de la négociation, entières (V.8bis, V.8, V.34, V.90 ; `full`) ou résumées en une seule.
- `WEB` (`apps/web.ts`) : `apps/web/layout.ts` change le HTML, lu par `DOMParser`, en boîtes sur une grille de caractères (`lay()`), refaite quand le mode change ou qu'une image sans taille arrive ; `apps/web/picture.ts` trame les images. Les fichiers d'un sous-dossier de `src/apps/` ne sont pas des applications. Les articles de Wikipédia passent par son API, qui accepte toute page ; `os/plain.ts` ramène un texte aux lettres de la police. Les pages de 1984 sont dans `machine/pages.ts`.
- `WRITER` (`apps/writer.ts`) : `apps/writer/text.ts` tient le texte, des paragraphes jamais modifiés sur place. Une retouche en fait de nouveaux, donc défaire revient à une ancienne liste, et les lignes d'un paragraphe ne sont calculées qu'une fois. Les pages sont toujours comptées sur 62 colonnes, même quand l'écran en a 40. Ce qui n'est pas enregistré est gardé dans `UNSAVED.DOC` après trois secondes, et proposé au lancement suivant.
- `ctrl: 'bz'` donne à une application Ctrl+B et Ctrl+Z (`^B`, `^Z`). Avec `c`, Ctrl+C ne l'arrête plus ; avec `v`, un texte collé arrive d'un bloc, derrière `^V`.
- La molette rapproche de l'écran, sauf pour un programme qui a `wheel` ; Ctrl la rend au zoom.
- `os.tube` passe par `Host.lend()` (`ui/settings.ts`) : `lent` garde ce que valait chaque réglage, le rend à la fin sauf si la personne y a touché depuis, et `save()` n'enregistre jamais une valeur prêtée.
- Une promesse n'avance pas pendant une boucle synchrone : `T.run()` ne fait donc pas avancer une application, il faudra une variante `async` au harnais.

**Démarrage** (`boot()`, `post()`, puis `load()`) : `machine/post.ts` affiche les tests et le tableau de configuration, puis `load()` lit `ORISON.SYS` et `COMMAND.COM` sur le disque (absents : « Non-system disk »), `CONFIG.SYS`, `AUTOEXEC.BAT`. Tant que `Computer.post` est vrai, Suppr ouvre le setup (`machine/setup.ts`), et rien d'autre ne l'ouvre : même le démarrage rapide attend donc une seconde. Il travaille sur une copie des réglages (`Values`), écrite seulement à l'enregistrement, et redémarre la machine en sortant. Il sait remettre les fichiers d'origine : c'est la sortie de secours d'un disque formaté. Il est toujours en 80 colonnes. `setup.ts` et `computer.ts` s'importent l'un l'autre : rien de l'un ne doit servir à l'autre au chargement du module.

- L'ordinateur a son alimentation (`Computer.on`, `turn()`), le moniteur la sienne (`pow()`). `pc()` (`ui/actions.ts`) est le seul à l'appeler : il s'occupe aussi du son. Éteint, `key()`, `text()` et `tick()` ne font rien. `boot()` commence par `halt()`, qui arrête tout ce qui tournait.
- Sans `turbo`, `tick()` ne fait rien une image sur deux : tout est donc deux fois moins vite, sans que rien d'autre ait à le savoir. Ce qui doit garder la durée du monde réel et se compte en temps de la machine se multiplie par `pace` (l'appel du modem). Les minuteries et la musique ont leur propre horloge.
- `Host.disk()` allume aussi le voyant du lecteur, par `work()` : `leds` donne les voyants de la façade.
- Un démarrage à froid dure 18 secondes : écran noir (`dark`), carte vidéo, BIOS, mémoire, lecteurs, tableau, DOS. À la fin du noir, `light()` (`post.ts`) prévient le moniteur (`Host.signal()`) si le courant vient d'arriver (`fresh`). Échap abrège le compte de la mémoire. `boot(true)` prend une seconde, sans rien de tout cela.
- La machine attend son disque : une commande qui lit ou écrit passe par `Computer.read(secondes)`, qui fait le bruit et retient la suite dans `out`. Le bruit dure exactement ce qui est demandé, `PIECE` par morceau, et ce qui s'ouvre attend le silence : `reading` dit ce qu'il en reste, `settle()` l'attend dans `out`, `busy` puis `after` au bureau. Rien ne doit donc appeler `snd.disk()` sans passer par `Host.disk()`, ni faire gratter le disque une fois affiché. `Shell.loads()` donne la durée du chargement d'un programme d'après la taille de son fichier.
- BASIC exécute `SPEED` instructions par seconde de la machine (`machine/basic.ts`), pas autant que le navigateur peut.
- Rien ne doit boucler sans limite dans un `tick()`, l'onglet se figerait : `Basic.slice()` s'arrête après quelques millisecondes et `tick()` limite les fonctions lancées par image.

**Programmes** (`Program` dans `machine/types.ts`). Un `CellProgram` écrit des caractères (l'éditeur, le setup du BIOS) avec les fonctions de `machine/cells.ts` ; `fkeys` lui donne les touches de fonction, que la page laisse sinon au navigateur. Un programme qui en ouvre un autre et veut revenir lui donne un `then` et rend lui-même l'écran d'origine dans `end()` (`os.run()` le fait pour une application) ; un `PixelProgram` peint `px` lui-même (jeux, effets, médias, bureau). Les commandes graphiques sont dans `PROGS` (`programs/effects.ts`), les jeux dans `programs/games.ts` (`SNAKE` est une application ; ce que les jeux partagent est dans `os/arcade.ts`). `init(c, again)` est rappelé avec `again` quand le mode vidéo change en cours de route.

**Bureau.** `Desk` est un `PixelProgram`. Il n'a que les seize couleurs de la machine : `Gx.rect()` trame les autres, le texte prend la plus proche. Tout appel à une application passe par `guard()`, qui ferme la fenêtre et montre une bombe si elle échoue. Il ignore la souris pendant son chargement. Ses fenêtres sont des classes `App` (`desktop/apps.ts`, sauf les applications) qui gardent une référence au `Desk` qui les a ouvertes : ne pas les confier à un autre. Les zones cliquables sont redéclarées à chaque image par `zone()` et `btn()`.

**Tube** (`tube/tube.ts`). Les passes s'enchaînent ainsi : `enc` (signal composite), `dec`, `spot`, `phos`, `down`, `hal` (anneau de halation, au quart de la taille), `fin` (l'image telle qu'elle sort du verre, à plat et vue de face, en lumière linéaire), la scène en volume (`draw3()`, voir plus bas), puis l'appareil photo : `mtr` et `met` (posemètre et mise au point), `coc`, `til` et `bok` (profondeur de champ), `cam` (objectif, exposition, capteur, encodage). `mrk` (`marks.glsl`) dessine ce qui est posé sur le verre (poussière, rayures, traces, fêlures), gardé en cache. `room.glsl` porte ce que `mrk` et la vitre partagent (reflet de la pièce, traces de doigts). Ce qui tient au tube va dans `fin` ou avant, ce qui l'entoure dans la scène, ce qui tient à la prise de vue dans `cam`. Les sources sont assemblées dans le constructeur (`COMMON + GLASS + …`), donc un fichier de passe ne compile pas seul. Un uniforme `p_xxx` reçoit automatiquement le réglage `xxx`. Un réglage qui change les marques sur le verre doit figurer dans `MARKS`. Les passes à plat dessinent la zone donnée par `flatView()`, qui couvre ce que la caméra voit du phosphore et reste la même tant que possible pendant qu'elle tourne (la bouger brouille la rémanence), et non la vue elle-même : `uC` et `uS` sont ceux de cette zone, et `toFlat()` fait passer de l'image finale à elle. `phos` écrit dans l'alpha de sa sortie ce que l'écran renvoie de lumière à cet endroit (phosphore ou matrice noire) : `fin` s'en sert pour l'écran éteint et pour la halation. La rémanence (`Af`) garde dans son alpha la chaleur du masque.

L'allumage et l'extinction sont dans `tube/power.ts`, des fonctions du temps sans état, que Node peut charger seules : `rising()` et `falling()` donnent haute tension, courant de chaque canon, taille de la trame et lumière du tube nu (`glow`), que rien n'éteint tant que l'alimentation n'est pas stable. Le réglage `strike` les dose. Avec `safe`, l'écran entier ne doit jamais dépasser trois éclairs par seconde. `tube.pt = 99` donne un tube chaud ; `left` est la chaleur qui restait au dernier allumage.

La profondeur de champ suit l'ouverture (`fnum`) ; à 22, ses passes ne tournent pas. `focus.glsl` tire le flou de chaque point de la profondeur de la scène, recopiée avec l'image par `Solid.draw()`. L'alpha de cette image vaut 0 sur la vitre : là, c'est le luminophore derrière qui compte, pas le verre. La mise au point se fait sur ce qui est au milieu de l'image ; elle est gardée dans l'alpha de `met`, en part de la distance de visée, pour ne pas décrocher pendant un zoom. `bok` travaille à la moitié de la taille et sépare ce qui est derrière la mise au point de ce qui est devant. La poussière sur la vitre a son propre flou (`uDof`), car elle est dessinée à plat, et le reflet de la pièce le sien (`uSoft`).

Un réglage à zéro ne doit rien coûter. Un `if` sur un uniforme ne suffit pas quand il entoure une boucle de longueur fixe : le pilote la déroule et l'exécute quand même (mesuré sur Mesa radeonsi, où le décodeur coûtait le double). Borner la boucle par un uniforme, comme `uTaps` dans `dec.glsl`, et vérifier avec `npm run bench`. Ce qui peut se faire dans les passes du signal (1280 points par ligne) plutôt que dans `phos` (tout l'écran) y est presque gratuit : le repli vertical est dans `spot`.

**Scène en volume** (`scene/scene.ts`, Three.js). `Solid` dessine boîtier, support, bureau et mur dans le contexte WebGL du tube, et pose l'image de `fin` sur une dalle bombée et épaisse (`slab.frag.glsl`).

- Trois boîtiers (réglage `shape`) : moniteur, téléviseur, portable. Leurs mesures communes (façade, ouverture, boutons, voyant, textes, bureau) sont dans `scene/shapes.json`, lu à la fois par Blender, le dessin, la souris (`controlAt()`, `onCase()`) et le cadrage (`Tube.fit()`) : ne pas les recopier ailleurs. Passer par `caseOf(P)`.
- Les modèles viennent de Blender : `blender --background --factory-startup --python blender/boitiers.py` refait `src/scene/models.glb` en entier, une retouche à la main y serait perdue. À relancer après tout changement de `shapes.json` ou du script, puis reconstruire. `glb.ts` lit ce fichier sans attente (les tests et la galerie comptent dessus), mais seulement les formes et la place de chaque objet : ni couleurs, ni textures, ni parent.
- Les objets de la pièce (réglage `decor` : bureau, salon, salle de jeux) sont faits par `blender/decors.py`, qui refait `src/scene/decors.glb` : chacun autour de son propre pied. `scene/decor.ts` décide où les poser, leur matière, ce qui est imprimé dessus (peint sur un canvas) et les lampes ; déplacer un objet ne demande donc pas Blender. `briques.py` porte les formes simples communes aux deux scripts. Les lettres du clavier et ses touches viennent de `scene/keys.json`. Une feuille sans épaisseur se fait avec `piece(…, sens=False)`, sinon elle peut sortir à l'envers et rester invisible.
- Le modem à côté de l'écran est dans toutes les pièces (`LINE` dans `decor.ts`), sur un annuaire sans lequel le clavier cacherait ses voyants. `scene/modem.json` donne les mesures de sa façade à Blender et à l'impression. Ses voyants suivent `Computer.lamps`, que la fenêtre Modem lit aussi. Ils peuvent changer à chaque image : `blink()` les éteint dans la partie gardée, et `light()` les ajoute (`uOwn`, `uDot…`). `Tube.dotV` en donne l'éclat, de 0 à 1 : POWER et TURBO s'éteignent lentement, avec l'alimentation, les autres suivent les données.
- Une diode, un segment et le filtre rouge de l'afficheur sont des matières `prop` avec un mot en plus (`SORT` dans `scene.ts` : `DIODE`, `SEGMENT`, `FILTER`). `chip()` (`matter.glsl`) les rend plus vifs au milieu ; il lit `vP`, l'endroit sur la face, de -1 à 1, que `faced()` calcule pour une diode et Blender pour un segment.
- La tour est de l'autre côté, dans toutes les pièces aussi (`TOWER_` dans `decor.ts`). `scene/tower.json` donne à Blender, à l'impression, aux voyants et à la souris les mesures de sa façade. Ses voyants (`Computer.leds`) sont à la suite de ceux du modem. L'afficheur et la place des boutons changent rarement : `Shot.front` est dans la clé `key`. Les segments sont faits par groupes (`groups` dans `tower.json` : `seg0` jamais allumé, `seg1` toujours, `seg2` à 12 MHz, `seg3` à 6), au fond d'un creux ; ils suivent l'éclat de POWER et sont, comme les voyants, hors de la partie gardée.
- La façade de la tour est inclinée : la souris la cherche avec son propre rayon (`Tube.ray()`, `towerAt()`), pas avec `toTube()`. `press()` et `release()` (`ui/actions.ts`) font ce que font les boutons ; `tube.finger` est celui qu'on tient, et l'enfonce à l'image.
- Le cadrage a trois crans (`Tube.mode`) : `glass`, `monitor`, `desk`, ce dernier pour voir la tour dans une fenêtre étroite (`around()` dans `scene/tower.ts`). `whole()` (`ui/view.ts`) dit si le moniteur entier est dans le cadre.
- `x` d'un objet est donné pour le moniteur et suit le bord d'un boîtier plus large. Ceux qui ont un `rest` assombrissent le bureau à leur pied, y cachent l'écran et adoucissent leur ombre : le shader en connaît huit au plus (`RESTS`).
- Deux lumières de Three, présentes même sans décor (en ajouter une recompilerait toutes les matières) : `sun` (fenêtre) et `lamp` (suit `lampL` et `ambient`, comme son reflet dans la vitre). Les néons et l'abat-jour éclairent sans ombre, dans `picture()` (`uGlow…`). Le réglage `sun` découpe la lumière de la fenêtre en stores, dans `shadow.glsl`.
- Un objet s'appelle « boîtier/pièce » ; `MATTER` donne sa matière d'après la pièce, et une pièce absente de cette liste prend la couleur du boîtier.
- La vitre et le bord intérieur du cadre sont construits en code (`slab()`, `bezel()`), car leur forme suit `curveX`, `curveY` et `corner`. `zGlass()` et `edge()` y répètent `slab.frag.glsl` et `glass.glsl` : les garder identiques. De même `Tube.eye()` et la caméra de `draw()`, `toTube()` et la réfraction de `slab.frag.glsl`.
- L'angle de la caméra (`camYaw`, `camPitch`) est un choix personnel (`KEEP`), comme le zoom. Les réglages disent où elle va, `tube.yaw` et `tube.pitch` où elle est : `step()` l'y amène, `CRT.view()` l'y met d'un coup. `fit()` cadre pour l'angle demandé, et `aim()` recadre quand il change. `hold()` garde un point du tube sous un point de la page.
- Quand rien ne change dans la pièce ni dans la vue, la scène n'est pas refaite. `keep()` garde ce qui ne bouge pas (une image, puis la réponse au soleil seul, car l'écran y ajoute un peu par `amb`), et `light()` n'y ajoute que la vitre et la lumière de l'écran, avec les matières allégées de `lit()`. Une lumière qui change à chaque image doit donc passer par `picture()` et `lit()`, ou figurer dans la clé `key`, sinon elle reste figée. Tout ce qui est dans `P` y est déjà. `CRT.tube.solid.whole = true` redessine tout à chaque image, pour comparer.
- `resetState()` avant et après Three, puis le tube relie son VAO. Ne jamais affecter `outputColorSpace` : le canvas perdrait le Display P3. Les couleurs se donnent par `setRGB()`, déjà linéaires en P3 ; une couleur hexadécimale serait convertie.
- Le reflet de la pièce et le grain du verre dépoli (`matte`) sont dans `slab.frag.glsl`, le voile du dépoli dans `marks.glsl`.
- Three divise par pi ce qu'une surface renvoie, pas les shaders du tube : d'où les `Math.PI` des lumières.
- La carte d'ombres n'est refaite que sur `shadowMap.needsUpdate`, et la carte de la pièce (`sky.frag.glsl`, lue par les matières comme lumière ambiante et reflets) que si la lumière de la pièce change.
- `surface()` greffe `matter.glsl` sur le matériau standard de Three, après des lignes `#include` précises (il échoue si une version de Three les retire) : grain, bois, poussière, occlusion, et la lumière de l'écran, lue dans la pyramide `tP`. Ce que l'écran envoie sur le bureau y est en deux parts, `scattered()` (lumière diffuse) et `mirrored()` (reflet étiré vers l'œil, calculé par rangées de l'image) ; leur niveau a été réglé sur un rendu de Cycles, pas à l'œil. `KIND` dit quelle surface est compilée ; ses numéros sont dans `KINDS` et en tête du fichier. `shadow.glsl` remplace `getShadow()` partout ; sur le bureau, le mur et les objets, l'ombre y est plus douce au loin. Il reconnaît la lampe à son `radius` négatif.

**Réglages.** `GROUPS` (`config/settings.ts`) est la seule liste : panneau, valeurs par défaut et types en découlent. Un preset ne contient que ses écarts aux valeurs par défaut ; `KEEP` liste les choix personnels qu'il ne change jamais. Une couche (`LAYERS`, `config/presets.ts`) ne règle qu'une famille, Tube, Signal, Condition ou Room : la choisir remet les réglages de sa famille (`OWNS`) aux valeurs par défaut, puis applique les siens, et laisse le reste. Une scène nouvelle se compose de quatre couches avec `of()` plutôt que de recopier leurs valeurs ; les couches sont donc déclarées avant `PRESETS`. Un nouveau réglage qui dépend du tube, du signal, de l'état ou de la pièce doit être ajouté à `OWNS`, sinon aucune couche ne peut le toucher (le compilateur le refuse). Toute valeur venue de l'extérieur passe par `clean()` et `set()` (`ui/settings.ts`).

**Disque.** Tout est sur C:. A: et B: sont des lecteurs vides : `away()` reconnaît un nom qui vise un autre lecteur, et `Shell.elsewhere()` y répond. `Host.disk(n)` fait gratter le disque dur, `Host.disk(n, 'a')` un lecteur de disquettes. Un disque enregistré quand le système était sur A: est repris une fois (`fromA()`). `ROOM` est la taille affichée ; la vraie limite est celle du navigateur. `Disk.put()` et `move()` renvoient `false` quand le navigateur n'a pas pu enregistrer ; le fichier reste alors en mémoire seulement et l'appelant doit le dire (`FULL`). `path()` normalise les noms (majuscules, 20 caractères) : l'appliquer à tout nom saisi.

## Tests

`test/smoke.ts` rejoue un scénario et compare chaque étape à `test/golden.json` (texte de l'écran, empreintes des couleurs et des pixels de la machine). Chaque section tourne dans son processus et son Chromium. Dans la page, le hasard et l'horloge sont figés et la boucle d'affichage est arrêtée : c'est `T.run(secondes)` qui fait avancer la machine. La page expose `window.CRT` pour ces tests et pour la console.

- `live` est la seule section qui utilise la vraie boucle et la vraie horloge. Elle peut échouer sur une machine chargée : la relancer seule avec `--only=live`.
- La suite lance déjà jusqu'à trois Chromium. Pour aller plus vite, deux groupes `--only` en parallèle au plus, et `live` seule ensuite.
- `--write` remplace toute la référence. Avec `--only`, le fichier ne contiendrait plus que ces sections : ajouter alors `--golden=<autre fichier>` et recopier les étapes voulues.
- Une étape qui change sans que ce soit voulu est une régression. Après un `--write`, relire `git diff test/golden.json`.
- Les noms d'étapes sont partagés entre sections. Un doublon garde la valeur de la dernière section dans l'ordre de `SECTIONS` ; c'est le cas de `> SNAKE`, donc lancer `programs` sans `files` le signale à tort.
- Le harnais installé dans la page (`T`) est dans `test/harness.ts`, que la galerie utilise aussi. Dans la galerie, toute suite d'images passe par `frames()`, qui attend la carte graphique : sinon leur coût retombe sur la mesure suivante.
- `--gl` ajoute l'image finale du tube au pixel près. Elle dépend de la machine : pour vérifier un changement de shader, enregistrer une référence à part avant (`--write --gl --golden=<fichier>`), puis comparer après.
- Les sections `fixes` et `fixes-2` rejouent des défauts corrigés : y ajouter une étape pour chaque nouveau correctif.
- Vérifier qu'une étape ajoutée échoue sur l'ancien code : `git archive HEAD | tar x -C <dossier temporaire>`, y lier `node_modules`, construire, puis lancer le nouveau `test/smoke.ts` sur ce fichier.
- `requestAnimationFrame` ne rappelle jamais dans une page figée : donner `polling: 100` à `waitForFunction`. `T` n'existe pas dans une page ouverte avec `open(…, true)`, donc ni `step()` ni `drive()`.
- Une boucle infinie dans la page bloque le test sans fin : le lancer avec `timeout 60` quand on touche à `tick()` ou à BASIC.

## Commits

Directement sur `main`, en français, préfixe conventionnel (`fix:`, `refactor:`, `test:`…). Pas de dépôt distant pour l'instant.
