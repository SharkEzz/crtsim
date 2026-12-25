import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/* import … from './x.glsl' with { type: 'text' } : Vite 8.4 ne lit pas encore cet attribut,
   et prendrait le fichier pour du JavaScript. */
const glsl: Plugin = {
  name: 'glsl-text',
  transform: {
    filter: { id: /\.glsl$/ },
    handler: (source) => ({
      code: `export default ${JSON.stringify(source)};`,
      moduleType: 'js',
      map: null,
    }),
  },
};

/* Le build tient dans un seul fichier, à ouvrir par double-clic ou à publier. */
export default defineConfig({
  plugins: [glsl, viteSingleFile({ outputFileName: 'crt-workbench.html' })],
  build: {
    // garde les commentaires de licence (/*! … */), que la minification retire sinon
    rolldownOptions: { output: { comments: { legal: true } } },
  },
});
