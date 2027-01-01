import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const rawBase = (process.env.VITE_BASE_PATH || '/').trim();
  const cleanSegment = rawBase.replace(/^\/+|\/+$/g, '');
  const base = cleanSegment ? `/${cleanSegment}/` : '/';

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'prefix-subpath-html-links',
        apply: 'build',
        transformIndexHtml(html: string): string {
          if (base === '/') return html;
          return html
            .replace(/((?:href|src|content)=["'])\/favicon\.ico(["'])/g, `$1${base}favicon.ico$2`)
            .replace(/(href=["'])\/(["'])/g, `$1${base}$2`)
            .replace(/(href=["'])\/(downloads|guides|tools|wikis)(["'])/g, `$1${base}$2$3`);
        },
      },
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
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Supports clean extensionless URLs (/, /downloads, /guides, /tools, /wikis)
      // in dev, preview, and static hosts like GitHub Pages (bedrocklab.org).
      {
        name: 'clean-extensionless-urls',
        configureServer(server) {
          const pages = new Set(['downloads', 'guides', 'tools', 'wikis']);
          server.middlewares.use((req, _res, next) => {
            if (req.url) {
              const [rawPath, qs] = req.url.split('?');
              const cleaned = rawPath.replace(/^\/+|\/+$/g, '');
              if (pages.has(cleaned)) {
                req.url = `/${cleaned}.html${qs ? `?${qs}` : ''}`;
              }
            }
            next();
          });
        },
        configurePreviewServer(server) {
          const pages = new Set(['downloads', 'guides', 'tools', 'wikis']);
          server.middlewares.use((req, _res, next) => {
            if (req.url) {
              const [rawPath, qs] = req.url.split('?');
              const cleaned = rawPath.replace(/^\/+|\/+$/g, '');
              if (pages.has(cleaned)) {
                req.url = `/${cleaned}.html${qs ? `?${qs}` : ''}`;
              }
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          for (const page of ['downloads', 'guides', 'tools', 'wikis']) {
            const srcFile = path.join(distDir, `${page}.html`);
            const targetDir = path.join(distDir, page);
            if (fs.existsSync(srcFile)) {
              fs.mkdirSync(targetDir, {recursive: true});
              fs.copyFileSync(srcFile, path.join(targetDir, 'index.html'));
            }
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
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
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          downloads: path.resolve(__dirname, 'downloads.html'),
          guides: path.resolve(__dirname, 'guides.html'),
          tools: path.resolve(__dirname, 'tools.html'),
          wikis: path.resolve(__dirname, 'wikis.html'),
        },
      },
    },
  };
});
