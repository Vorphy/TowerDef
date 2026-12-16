import { defineConfig } from 'vite';

// Na serwer (towerdef.jgd.waw.pl) budujemy z BASE_PATH=/; domyślna ścieżka została po GitHub Pages.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/TowerDef/',
  build: { target: 'es2022' },
});
