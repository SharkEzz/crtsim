# Découpage en modules : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Découper `crt-workbench.html` en modules ES, avec un build Vite qui redonne un seul fichier HTML, sans changer le comportement.

**Architecture:** Un test de référence capture d'abord le comportement de l'original dans Chromium. Le code est ensuite déplacé tel quel, bloc par bloc ; seul le bloc « Page » est réorganisé autour d'un objet d'état. Le formatage vient en dernier, dans son propre commit.

**Tech Stack:** Vite 8, vite-plugin-singlefile 2, Prettier 3, playwright-core 1 (pilote `/usr/bin/chromium`, ne télécharge aucun navigateur).

**Spec:** `docs/superpowers/specs/2026-12-25-split-modules-design.md`

## Global Constraints

- Comportement identique ; un bug rencontré est signalé, pas corrigé.
- Clés `localStorage` inchangées : `crt.set`, `crt.user`, `crt.disk`, `crt.llm`, `crt.hi.*`.
- `window.CRT` garde les mêmes membres : `P, host, pl, media, take_, set, preset, tube, comp, snd, step, zoom, PRESETS, tv, halt, view`.
- La licence BSD-2-Clause de Spleen reste dans les sources et dans le build.
- Pas de framework, pas de TypeScript, aucune dépendance à l'exécution.
- Les numéros de ligne ci-dessous désignent `crt-workbench.html` au commit `4e23047`.

## Review Focus

Chaque ligne a son test dans la tâche 1 ou 3.

1. Build ouvert en `file://` : la page démarre sans erreur console.
2. Données déjà enregistrées (réglages, preset perso, fichier sur A:) : elles sont relues.
3. `window.claude` présent : `CHAT` annonce « Connected to Claude » et non une adresse locale.
4. Fichier texte déposé sur l'écran : il arrive sur le disque A.
5. JSON de réglages invalide : message « That is not valid JSON. », rien d'autre ne change.

## Correspondance des fichiers

| Fichier | Lignes | Exporte |
|---|---|---|
| `css/style.css` | 10-73 | |
| `js/tube/shaders/common.js` | 109-140 | `GL_COMMON, GL_TUBE, VS` |
| `js/tube/shaders/{enc,dec,spot,phos,down,case,final}.js` | 141, 161, 211, 217, 306, 314, 417 (jusqu'au suivant ; fin 471) | `FS_ENC` … `FS_FINAL` |
| `js/tube/tube.js` | 1400-1502 | `Tube, CASEP` |
| `js/config/settings.js` | 504-659 | `GROUPS, DEF, META` |
| `js/config/presets.js` | 660-697 | `KEEP, PRESETS` |
| `js/machine/font.js` | 474-503, 705 | `GL8, GL16` |
| `js/machine/video.js` | 703-704 | `PAL, MODES` |
| `js/machine/rom.js` | 706-824 | `ROM` |
| `js/machine/disk.js` | 825-835 | `Disk` |
| `js/machine/buffer.js` | 836-849 | `Buf` |
| `js/machine/help.js` | 850-866 | `HELP, ALIAS` |
| `js/machine/computer.js` | 700-702, 867-994 | `Computer` |
| `js/machine/editor.js` | 995-1003 | `Editor` |
| `js/machine/basic.js` | 1006-1097 | `Basic, KEYS` |
| `js/machine/chat.js` | 1113-1123 | `Chat` |
| `js/audio/music.js` | 1098-1112 | `Player` |
| `js/audio/sound.js` | 1273-1397 | `Sound` |
| `js/programs/draw.js` | 1126-1133 | `K, G2` |
| `js/programs/games.js` | 1134-1158 | `GAMES` |
| `js/programs/effects.js` | 1159-1184 | `PROGS` |
| `js/programs/media.js` | 1185-1192 | `Media` |
| `js/desktop/gfx.js` | 1195-1217 | `Gx`, couleurs, `ICON, ICC, PTR` |
| `js/desktop/apps.js` | 1218-1240 | `APPS` |
| `js/desktop/desk.js` | 1241-1270 | `Desk` |
| `js/ui/*.js`, `js/main.js` | 1505-1631 | voir tâche 2 |

Un symbole utilisé ailleurs et absent du tableau est exporté depuis le fichier qui le définit.

---

### Task 1: Outillage et référence de comportement

**Files:** Create `package.json`, `vite.config.js`, `.gitignore`, `test/smoke.mjs`, `test/golden.json`

**Interfaces:**
- Produces: `node test/smoke.mjs <url|chemin> [--write]`. Sans `--write`, compare à `test/golden.json` et sort en code 1 au premier écart, en nommant l'étape.

- [ ] **Step 1:** `package.json` (`private`, `type: module`) ; `npm i -D vite@8 vite-plugin-singlefile@2 prettier@3 playwright-core@1`. Scripts : `dev`, `build`, `preview`, `format`, `test`. `.gitignore` : `node_modules`, `dist`.
- [ ] **Step 2:** Écrire `test/smoke.mjs`. Pour être reproductible, il fige `Math.random` (graine) et l'horloge avant le chargement, bloque le réseau externe, appelle `CRT.halt()` puis avance avec `CRT.step(1/60)`. À chaque étape il enregistre le texte de `CRT.comp.cells`, un hash de `CRT.comp.px` et les erreurs console :
  - démarrage ; `HELP`, `DIR`, `TYPE README.TXT`, `CALC 2^10/3`, `SYSINFO` ;
  - `BASIC` avec `LOAD "FERN"` puis `RUN` ; `EDIT` avec saisie et sauvegarde ;
  - chaque entrée de `PROGS` listée par `HELP`, dont `DESK` avec ouverture de chaque application ;
  - `PLAY` d'un morceau après un clic (son démarré) ;
  - chaque preset : valeurs de `CRT.P`, et image WebGL non noire ;
  - panneau : nombre de réglages, recherche, enregistrement et suppression d'un preset ; zoom, Power, Degauss ;
  - les points 2 à 5 de « Review Focus ».
- [ ] **Step 3:** Capturer : `node test/smoke.mjs crt-workbench.html --write`, puis relancer deux fois sans `--write`. Attendu : `OK` deux fois. Une étape instable est rendue déterministe, pas retirée ; si c'est impossible, le signaler.
- [ ] **Step 4:** Vérifier que le test détecte un écart : sur une copie dans le scratchpad, changer un mot de `README.TXT`. Attendu : échec sur `TYPE README.TXT`.
- [ ] **Step 5:** Commit `test: référence de comportement avant découpage`.

### Task 2: Découpage en modules

**Files:** Create `index.html`, `css/style.css`, tous les `js/**` du tableau. Delete `crt-workbench.html` (il reste dans l'historique git).

**Interfaces:**
- Consumes: `test/smoke.mjs`
- Produces, dans `js/ui/` :
  - `state.js` : `$`, `store`, `calm`, `P`, `all()`, `base()`, et `S = {tube, snd, comp, pl, cur, user, tv, ptr, awake, magOn, autoD, pic, stop}`. Toute variable réassignée depuis plusieurs fichiers vit dans `S`.
  - `settings.js` : `pos, val, fmt, clean, set, save, preset, diff`
  - `panel.js` : `E, build, show, showAll, list, pan, initPanel()`
  - `view.js` : `fit, zoom, togZ, lims, pick, xy, hit`
  - `actions.js` : `wake, note, deg, pow, media, take_, show_`
  - `host.js` : `host` ; `llm.js` : `llm, ask`, rattachées à `host`
  - `input.js` : `initInput()` (souris, clavier, glisser-déposer, boutons de la barre)
- `js/main.js` : `step`, `loop`, démarrage, `window.CRT`. Il appelle `initInput()` et `initPanel()` avant le bloc `try`, comme l'original.

- [ ] **Step 1:** Extraire les blocs avec un script du scratchpad à partir des numéros de ligne, pour que le code soit copié et non retapé. Ajouter `import` / `export`.
- [ ] **Step 2:** Répartir le bloc « Page » selon les interfaces ci-dessus.
- [ ] **Step 3:** `index.html` : balisage d'origine, `<link>` vers `css/style.css`, `<script type="module" src="/js/main.js">`. Garder les balises `meta` et la police Google.
- [ ] **Step 4:** Chercher les imports oubliés avec la règle ESLint `no-undef` (config dans le scratchpad, hors projet). Attendu : 0 erreur.
- [ ] **Step 5:** Lancer Vite et `node test/smoke.mjs http://localhost:5173/`. Attendu : `OK`.
- [ ] **Step 6:** Commit `refactor: découpe crt-workbench.html en modules`.

### Task 3: Build en un seul fichier

**Files:** Modify `vite.config.js`, `js/machine/font.js`, `package.json`. Create `README.md`.

**Interfaces:**
- Produces: `npm run build` écrit `dist/crt-workbench.html`. `npm test` construit puis lance le test sur ce fichier en `file://`.

- [ ] **Step 1:** `viteSingleFile({ outputFileName: 'crt-workbench.html' })`. Licence : commentaire `/*! … */` et `build.rolldownOptions.output.comments: { legal: true }`, car Vite 8 retire ces commentaires quand il minifie.
- [ ] **Step 2:** `npm run build`, puis vérifier que `dist/` ne contient que ce fichier, sans référence à `assets/`, et que `grep -c "Frederic Cambus" dist/crt-workbench.html` donne au moins 1.
- [ ] **Step 3:** `npm test`. Attendu : `OK` en `file://`.
- [ ] **Step 4:** `README.md` court : lancer, construire, tester, plan des dossiers.
- [ ] **Step 5:** Commit `build: génère un fichier HTML unique`.

### Task 4: Formatage

**Files:** Create `.prettierrc.json` (`printWidth: 100`, `singleQuote: true`), `.prettierignore` (`dist`, `docs`, `test/golden.json`). Modify `js/**`, `css/**`, `index.html`.

- [ ] **Step 1:** `npm run format`. Le GLSL reste tel quel : Prettier ne touche pas au contenu des chaînes.
- [ ] **Step 2:** `npm test`, puis le même test sur le serveur de dev. Attendu : `OK` deux fois.
- [ ] **Step 3:** Regarder la page dans Chromium : une capture du démarrage et une du bureau, comparées à l'original.
- [ ] **Step 4:** Commit `style: formate avec Prettier`.
