/// <reference types="vite/client" />
import type { App } from './app.ts';
import { install } from './registry.ts';

/* every file of src/apps/ is an application */
install(import.meta.glob<App>('../apps/*.ts', { eager: true, import: 'default' }));
/* a file that changes, comes or goes runs this module again, and the machine stays on */
if (import.meta.hot) import.meta.hot.accept();
