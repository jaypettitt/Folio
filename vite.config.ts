import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {viteSingleFile} from 'vite-plugin-singlefile';

export default defineConfig(() => {
  const isSingleFile = process.env.SINGLE_FILE === 'true';

  return {
    publicDir: isSingleFile ? (false as const) : 'public',
    plugins: [
      react(),
      tailwindcss(),
      ...(isSingleFile
        ? [
            // Provide a no-op stub for virtual:pwa-register in standalone HTML builds
            {
              name: 'singlefile-pwa-stub',
              resolveId(id: string) {
                if (id === 'virtual:pwa-register') {
                  return '\0virtual:pwa-register';
                }
              },
              load(id: string) {
                if (id === '\0virtual:pwa-register') {
                  return 'export function registerSW() { return () => Promise.resolve(); }';
                }
              },
            },
            // Inline the SVG favicon and strip root-relative icon links for file:// portability
            {
              name: 'singlefile-html-cleanup',
              transformIndexHtml(html: string) {
                const svgPath = path.resolve(__dirname, 'public/icon.svg');
                const svgContent = fs.existsSync(svgPath)
                  ? fs.readFileSync(svgPath, 'utf-8')
                  : '';
                const dataUri = svgContent
                  ? `data:image/svg+xml,${encodeURIComponent(svgContent)}`
                  : '';

                let cleaned = html.replace(
                  /<link[^>]*rel="apple-touch-icon"[^>]*>\s*/g,
                  ''
                );
                if (dataUri) {
                  cleaned = cleaned.replace(
                    /href="\/icon\.svg"/,
                    `href="${dataUri}"`
                  );
                }
                return cleaned;
              },
            },
            viteSingleFile(),
            // Rename dist-single/index.html -> dist-single/folio.html for easy sharing
            {
              name: 'rename-singlefile-output',
              apply: 'build',
              closeBundle(error?: Error): void {
                if (error) return;
                const distSingleDir = path.resolve(__dirname, 'dist-single');
                const indexHtml = path.resolve(distSingleDir, 'index.html');
                const folioHtml = path.resolve(distSingleDir, 'folio.html');
                if (fs.existsSync(indexHtml)) {
                  fs.renameSync(indexHtml, folioHtml);
                }
              },
            },
          ]
        : [
            VitePWA({
              registerType: 'autoUpdate',
              includeAssets: [
                'icon.svg',
                'apple-touch-icon.png',
                'pwa-192x192.png',
                'pwa-512x512.png',
                'pwa-maskable-512x512.png',
              ],
              manifest: {
                id: '/',
                name: 'Folio — Writing Studio',
                short_name: 'Folio',
                description:
                  'A vibe-coded, embeddable WYSIWYG rich text editor with a lean UI. Based on Tiptap and ProseMirror, and saves files as HTML for high document portability. MIT licensed.',
                theme_color: '#FFFFFF',
                background_color: '#F7F8FA',
                display: 'standalone',
                start_url: '/',
                scope: '/',
                icons: [
                  {
                    src: '/pwa-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: '/pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: '/pwa-maskable-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
              workbox: {
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
                runtimeCaching: [
                  {
                    urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'google-fonts-cache',
                      expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                      },
                      cacheableResponse: {statuses: [0, 200]},
                    },
                  },
                  {
                    urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'gstatic-fonts-cache',
                      expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                      },
                      cacheableResponse: {statuses: [0, 200]},
                    },
                  },
                ],
              },
              devOptions: {
                enabled: true,
                type: 'module',
              },
            }),
            // Copies src/assets into dist/ so root-relative URLs like
            // "/src/assets/images/..." (e.g. generate_image output) still resolve
            // in production builds. Do not remove.
            {
              name: 'copy-unbundled-src-assets',
              apply: 'build',
              closeBundle(error?: Error): void {
                if (error) {
                  return;
                }
                const distDir = path.resolve(__dirname, 'dist');
                const srcAssets = path.resolve(__dirname, 'src/assets');
                const distAssets = path.resolve(distDir, 'src/assets');
                if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
                  fs.cpSync(srcAssets, distAssets, {
                    recursive: true,
                    force: true,
                  });
                }
              },
            },
          ]),
    ],
    build: isSingleFile
      ? {
          outDir: 'dist-single',
          emptyOutDir: true,
        }
      : undefined,
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
