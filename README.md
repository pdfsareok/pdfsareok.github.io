# pdfsareok.

Minimalist, 100% client-side PDF suite with 66 tools running entirely in your browser. Zero uploads, zero ads, zero watermarks.

**Live site:** [https://pdfsareok.github.io/](https://pdfsareok.github.io/)

## Highlights

- **100% client-side:** All PDF processing runs locally in the browser. Files never leave your device.
- **66 PDF tools:** Organize, optimize, convert, edit, secure, inspect, and automate PDFs in one workspace.
- **Workflows:** Chain multiple PDF operations together in a single local pipeline.
- **Offline PWA:** Installable progressive web app with service worker support.
- **Fast and minimalist:** Clean light/dark UI with instant keyboard search (`/`).

## Tool Categories

- **Organize:** Merge, Split, Split in Half, Split by Size, Remove Pages, Remove Blank Pages, Add Blank Pages, Extract Pages, Organize, Reverse/Interleave, Bookmarks, Scan to PDF
- **Optimize:** Compress, Repair, Deskew PDF, OCR (`tesseract.js`)
- **Convert to PDF:** JPG, HEIC, Word (`.doc`/`.docx`), PowerPoint, Excel, HTML, Markdown, TXT/RTF, EPUB
- **Convert from PDF:** PDF to JPG, Extract Images, Word, PowerPoint, Excel, CSV, HTML, EPUB, Text, PDF/A
- **Edit:** Rotate, Page Numbers, Header & Footer, Bates Numbering, Watermark, Remove Watermark, Crop, Resize Pages, N-Up, Booklet, Grayscale, Page Background, Flatten, Whiteout, QR Stamp, Edit PDF, PDF Forms
- **Security:** Unlock, Protect, Metadata, Links & Attachments, Sign, Redact, Compare
- **Intelligence:** Chat with PDF, AI Summarizer, Translate PDF, PDF to Audio, PDF to Markdown, Word & Page Counter
- **Workflows:** Custom multi-step PDF automation pipelines

## Tech Stack

- **UI & Build:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide icons
- **PDF & Document Engines:** `@cantoo/pdf-lib`, `pdfjs-dist`, `jspdf`, `jspdf-autotable`, `tesseract.js`, `docx`, `mammoth`, `pptxgenjs`, `xlsx`, `heic2any`, `utif2`, `html2canvas`, `jszip`, `qrcode`

## Local Development

```bash
npm install
npm run dev
```

Build for production (also generates `robots.txt`, `sitemap.xml`, and static per-tool SEO routes in `dist/`):

```bash
npm run build
npm run preview
```

## Deployment

Pushes to `main` automatically build and deploy to GitHub Pages via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
