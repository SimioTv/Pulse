import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json';

export default defineConfig({
  plugins: [
    react(),
    {
      // `ws://localhost` ne sert qu'au rechargement à chaud pendant le développement : retiré de l'app livrée.
      name: 'pulse-csp-prod',
      apply: 'build',
      transformIndexHtml: (html) => html.replace(' ws://localhost:*', ''),
    },
  ],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
  },
  server: { host: true, port: 5173 },
});
