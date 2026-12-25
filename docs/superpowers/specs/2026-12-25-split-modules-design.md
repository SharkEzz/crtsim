# Découpage de crt-workbench.html en modules

## Intention
Tout le projet tient dans un fichier HTML de 1 634 lignes. Il va évoluer : on le découpe
de manière logique pour pouvoir le lire et le modifier facilement.

## Objectifs
- Modules ES, un sujet par fichier, dépendances explicites (`import` / `export`).
- `npm run dev` pour développer, `npm run build` pour produire un fichier HTML unique,
  utilisable par double-clic (`file://`) ou publiable sur claude.ai.
- Code formaté avec Prettier, dans un commit séparé du découpage.

## Hors périmètre
- Nouvelles fonctions, corrections de bugs, framework, TypeScript.
- Les bugs rencontrés sont signalés, pas corrigés.

## Contraintes
- Comportement identique : mêmes clés `localStorage` (`crt.set`, `crt.user`, `crt.disk`,
  `crt.llm`, `crt.hi.*`), mêmes presets, même objet de débogage `window.CRT`.
- La licence BSD-2-Clause de la police Spleen reste dans les sources et dans le build.

## Approches
- A. Modules natifs seuls : le plus simple, mais plus d'ouverture en `file://`.
- **B. Modules + Vite, build en un seul fichier : retenue.** Le projet va évoluer et aura
  sans doute besoin de Vite ou de Node.
- C. Scripts classiques : pas d'outil, mais tout reste global.

## Structure
    index.html          balisage seul
    css/style.css
    js/
      main.js           démarrage + boucle d'affichage
      config/           réglages, presets
      tube/             moteur WebGL, shaders (un fichier par passe)
      audio/            sons du moniteur, lecteur de musique
      machine/          ordinateur, disque, fichiers d'origine, éditeur, police, BASIC, chat, aide
      programs/         dessin, jeux, effets, média
      desktop/          bureau, fenêtres, applications
      ui/               état partagé, panneau, vue/zoom, saisie, hôte

Les variables partagées du bloc « Page » passent dans un objet d'état commun (`ui/`),
car un `import` ne peut pas être réassigné.

## Vérification
Même scénario dans Chromium sur l'original, la version dev et le build : démarrage,
commandes, BASIC, bureau, jeux, presets, erreurs console. Le build est testé en `file://`.

## Laissé au développeur
Découpage fin à l'intérieur de chaque dossier, noms des fichiers, outil de pilotage de Chromium.
