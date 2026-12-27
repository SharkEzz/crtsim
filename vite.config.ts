import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/* import … from './x.glsl' with { type: 'text' }: Vite 8.4 does not read this attribute yet,
   and would take the file for JavaScript. */
const glsl: Plugin = {
  name: 'glsl-text',
  transform: {
    filter: { id: /\.glsl(\?.*)?$/ },
    handler: (source) => ({
      code: `export default ${JSON.stringify(source)};`,
      moduleType: 'js',
      map: null,
    }),
  },
};

/* The build fits in a single file, to open by double-clicking or to publish. */
export default defineConfig({
  plugins: [glsl, viteSingleFile({ outputFileName: 'crt-workbench.html' })],
  build: {
    // keeps the licence comments (/*! … */), which minification would otherwise remove
    rolldownOptions: { output: { comments: { legal: true } } },
  },
});
