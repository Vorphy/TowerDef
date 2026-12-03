import { defineConfig } from 'vite';

// base = nazwa repo, bo GitHub Pages serwuje z https://vorphy.github.io/TowerDef/
export default defineConfig({
  base: '/TowerDef/',
  build: { target: 'es2022' },
});
