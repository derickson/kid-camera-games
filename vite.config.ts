import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: Object.fromEntries(
        ['index', 'space', 'monster', 'dino', 'trex'].map((n) => [n, resolve(import.meta.dirname, `${n}.html`)]),
      ),
    },
  },
});
