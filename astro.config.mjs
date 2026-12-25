import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://kos03tol-lgtm.github.io',
  base: '/football-predictions',
  output: 'static',
  build: {
    format: 'directory',
  },
});
