import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      base: './',
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [
        react(),
        {
          name: 'cache-busting-html',
          transformIndexHtml(html) {
            const v = Date.now().toString();
            let out = html
              .replace(/\.(js|css)"/g, '.$1?v=' + v + '"');
            out = out.replace(
              /<head>/,
              '<head><meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate"/><meta http-equiv="Pragma" content="no-cache"/><meta http-equiv="Expires" content="0"/>'
            );
            return out;
          }
        }
      ],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
        minify: true,
        rollupOptions: {
          output: {
            entryFileNames: 'assets/[name].[hash].js',
            chunkFileNames: 'assets/[name].[hash].js',
            assetFileNames: ({ name }) => {
              if (/\.(gif|jpe?g|png|svg|webp|ico)$/.test(name ?? '')) return 'assets/[name].[hash][extname]';
              return 'assets/[name].[hash][extname]';
            }
          }
        }
      }
    };
});