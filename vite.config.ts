import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { TOOLS } from './src/types/tools';

const SITE_URL = 'https://pdfsareok.arjunramphal.dev';

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function pdfsareokSeoPlugin(): Plugin {
  return {
    name: 'pdfsareok-seo-prerender',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist');
      const indexPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexPath)) return;

      const baseHtml = fs.readFileSync(indexPath, 'utf8');
      const today = new Date().toISOString().slice(0, 10);

      // 1. robots.txt
      const robotsTxt = [
        'User-agent: *',
        'Allow: /',
        '',
        `Sitemap: ${SITE_URL}/sitemap.xml`,
        ''
      ].join('\n');
      fs.writeFileSync(path.join(distDir, 'robots.txt'), robotsTxt, 'utf8');

      // 2. sitemap.xml
      const urls = [
        `  <url>\n    <loc>${SITE_URL}/</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>`,
        ...TOOLS.map(
          (t) =>
            `  <url>\n    <loc>${SITE_URL}/${t.id}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>`
        )
      ];
      const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
      fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf8');

      // 3. Per-tool static route HTML with tailored SEO/OpenGraph/canonical meta tags
      for (const tool of TOOLS) {
        const toolUrl = `${SITE_URL}/${tool.id}`;
        const title = `${tool.name} Online Free (100% Client-Side) | pdfsareok.`;
        const desc = `${tool.description} Runs 100% locally in your browser with zero uploads or watermarks.`;
        const seoBlock = [
          `<link rel="canonical" href="${escapeAttr(toolUrl)}" />`,
          `<meta property="og:type" content="website" />`,
          `<meta property="og:site_name" content="pdfsareok." />`,
          `<meta property="og:title" content="${escapeAttr(title)}" />`,
          `<meta property="og:description" content="${escapeAttr(desc)}" />`,
          `<meta property="og:url" content="${escapeAttr(toolUrl)}" />`,
          `<meta property="og:image" content="${SITE_URL}/icon-512.png" />`,
          `<meta name="twitter:card" content="summary" />`,
          `<meta name="twitter:title" content="${escapeAttr(title)}" />`,
          `<meta name="twitter:description" content="${escapeAttr(desc)}" />`,
          `<meta name="twitter:image" content="${SITE_URL}/icon-512.png" />`
        ].join('\n    ');

        const routeHtml = baseHtml
          .replace(/<link rel="canonical" href="[^"]*"\s*\/>\s*/g, '')
          .replace(/<meta property="og:[^"]+" content="[^"]*"\s*\/>\s*/g, '')
          .replace(/<meta name="twitter:[^"]+" content="[^"]*"\s*\/>\s*/g, '')
          .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeAttr(title)}</title>`)
          .replace(
            /<meta name="description" content="[^"]*"\s*\/>/,
            `<meta name="description" content="${escapeAttr(desc)}" />\n    ${seoBlock}`
          );

        const routeDir = path.join(distDir, tool.id);
        fs.mkdirSync(routeDir, { recursive: true });
        fs.writeFileSync(path.join(routeDir, 'index.html'), routeHtml, 'utf8');
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfsareokSeoPlugin()],
  base: '/',
  optimizeDeps: {
    exclude: ['pdfjs-dist']
  },
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks: {
          'pdf-core': ['@cantoo/pdf-lib', 'pdfjs-dist'],
          'office-conv': ['docx', 'mammoth', 'pptxgenjs', 'xlsx'],
          'pdf-gen': ['jspdf', 'jspdf-autotable', 'html2canvas', 'jszip', 'qrcode']
        }
      }
    }
  }
});
