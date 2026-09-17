import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// ATTENTION : le front-end de dev doit rester sur un port DIFFÉRENT de l'API.
// L'API (server.cjs / Docker) tourne sur 3025 — si vite prend ce port, il
// écrabouille le backend et l'écran devient blanc / la synchro échoue.
// Accès normal à l'app : http://<IP>:8080 (nginx) — API : http://<IP>:3025.
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      base: './',
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [react()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});