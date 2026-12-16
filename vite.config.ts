import { defineConfig } from 'vite';

// GitHub Pages serwuje projekt pod /TowerDef/. Własny serwer (towerdef.jgd.waw.pl): BASE_PATH=/ npm run build
export default defineConfig({
  base: process.env.BASE_PATH ?? '/TowerDef/',
  build: { target: 'es2022' },
});
