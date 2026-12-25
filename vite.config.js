import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/* Le build tient dans un seul fichier, à ouvrir par double-clic ou à publier. */
export default defineConfig({
  plugins: [viteSingleFile({ outputFileName: 'crt-workbench.html' })],
  build: {
    // garde les commentaires de licence (/*! … */), que la minification retire sinon
    rolldownOptions: { output: { comments: { legal: true } } },
  },
});
