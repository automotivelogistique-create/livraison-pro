import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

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
        VitePWA({
          registerType: 'autoUpdate',
          includeAssets: ['favicon.ico', 'robots.txt'],
          manifest: {
            name: 'Pointage Pro - Livraison',
            short_name: 'PointagePro',
            description: 'Application de pointage et livraison',
            theme_color: '#1e293b',
            background_color: '#f8fafc',
            display: 'standalone',
            scope: '/',
            start_url: '/',
            icons: [
              {
                src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">📦</text></svg>',
                sizes: 'any',
                type: 'image/svg+xml',
                purpose: 'any maskable'
              }
            ]
          },
          workbox: {
            globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
            runtimeCaching: [
              {
                urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
                handler: 'NetworkOnly',
                options: {
                  cacheName: 'api-cache-no-store'
                }
              }
            ]
          }
        })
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
        minify: 'terser',
        terserOptions: {
          compress: {
            pure_getters: true,
            unsafe: false,
            unsafe_comps: false,
            unsafe_math: false,
            unsafe_proto: false,
            unsafe_regexp: false,
          },
          mangle: {
            safari10: true,
          },
        },
        cssCodeSplit: true,
        chunkSizeWarningLimit: 500,
        rollupOptions: {
          output: {
            entryFileNames: 'assets/[name].[hash].js',
            chunkFileNames: 'assets/[name].[hash].js',
            assetFileNames: ({ name }) => {
              if (/\.(gif|jpe?g|png|svg|webp|ico)$/.test(name ?? '')) return 'assets/[name].[hash][extname]';
              return 'assets/[name].[hash][extname]';
            },
            manualChunks(id) {
              // React core — priorité haute
              if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/react-router-dom/') || id.includes('node_modules/scheduler/')) {
                return 'vendor-react';
              }
              // Charts (recharts + dépendances d3)
              if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-') || id.includes('node_modules/d3/')) {
                return 'vendor-charts';
              }
              // PDF, canvas et Excel sont importés dynamiquement (lazy):
              // Rollup les splitte automatiquement sans les forcer dans manualChunks (évite la fuite de __vitePreload)
              // QR code
              if (id.includes('node_modules/html5-qrcode') || id.includes('node_modules/qrcode')) {
                return 'vendor-qr';
              }
              // Icônes lucide (évite de les embarquer dans le bundle principal)
              if (id.includes('node_modules/lucide-react')) {
                return 'vendor-icons';
              }
              // Date utils
              if (id.includes('node_modules/date-fns')) {
                return 'vendor-date';
              }
              // Sécurité / sanitize
              if (id.includes('node_modules/dompurify') || id.includes('node_modules/isomorphic-dompurify')) {
                return 'vendor-dompurify';
              }
            }
          }
        }
      }
    };
});