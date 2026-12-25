import { PDFDocument } from '@cantoo/pdf-lib';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { ProcessedOutput } from '../../types/tools';
import {
  extractStructuredText,
  loadPdfJsDocument,
  renderPageToCanvas,
  stripExtension
} from '../pdfjs';
import { parseRtfToHtml } from '../docFormat';
import {
  renderHtmlContainerToPdf,
  type OrientationOption,
  type PageSizeOption
} from './convertToPdfEngine';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeXml(text: string): string {
  return escapeHtml(text).replace(/'/g, '&apos;');
}

// ---------------------------------------------------------------------------
// 1. HEIC / HEIF / Multi-Page TIFF / SVG / WebP / PNG / JPG -> PDF
// ---------------------------------------------------------------------------

async function rasterizeBlobToPngBytes(blob: Blob): Promise<ArrayBuffer> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Failed to decode image into canvas.'));
    });
    const w = img.naturalWidth || 1200;
    const h = img.naturalHeight || 900;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return await fetch(canvas.toDataURL('image/png')).then((r) => r.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function decodeFileToPdfFrames(
  file: File
): Promise<{ type: 'jpg' | 'png'; bytes: ArrayBuffer }[]> {
  const name = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();

  // Standard JPG
  if (mime === 'image/jpeg' || mime === 'image/jpg' || /\.jpe?g$/.test(name)) {
    return [{ type: 'jpg', bytes: await file.arrayBuffer() }];
  }

  // Standard PNG
  if (mime === 'image/png' || name.endsWith('.png')) {
    return [{ type: 'png', bytes: await file.arrayBuffer() }];
  }

  // HEIC / HEIF (iPhone / iPad photos) via lazy-loaded heic2any
  if (mime.includes('heic') || mime.includes('heif') || /\.(heic|heif)$/.test(name)) {
    const mod = await import('heic2any');
    const heic2any = (mod.default || mod) as (opts: {
      blob: Blob;
      toType: string;
      quality?: number;
    }) => Promise<Blob | Blob[]>;
    const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 });
    const blobs = Array.isArray(converted) ? converted : [converted];
    const frames: { type: 'jpg' | 'png'; bytes: ArrayBuffer }[] = [];
    for (const b of blobs) {
      frames.push({ type: 'jpg', bytes: await b.arrayBuffer() });
    }
    return frames;
  }

  // Multi-page TIFF via lazy-loaded utif2
  if (mime.includes('tiff') || /\.(tif|tiff)$/.test(name)) {
    const mod = await import('utif2');
    const UTIF = mod.default;
    const buf = await file.arrayBuffer();
    const ifds = UTIF.decode(buf);
    if (!ifds || ifds.length === 0) {
      throw new Error(`Could not decode TIFF frames in ${file.name}.`);
    }
    const frames: { type: 'jpg' | 'png'; bytes: ArrayBuffer }[] = [];
    for (const ifd of ifds) {
      UTIF.decodeImage(buf, ifd);
      const rgba = UTIF.toRGBA8(ifd);
      const canvas = document.createElement('canvas');
      canvas.width = ifd.width;
      canvas.height = ifd.height;
      const ctx = canvas.getContext('2d')!;
      const imgData = ctx.createImageData(ifd.width, ifd.height);
      imgData.data.set(rgba);
      ctx.putImageData(imgData, 0, 0);
      const pngBytes = await fetch(canvas.toDataURL('image/png')).then((r) => r.arrayBuffer());
      frames.push({ type: 'png', bytes: pngBytes });
    }
    return frames;
  }

  // SVG vector -> crisp 2x raster PNG via Blob URL
  if (mime === 'image/svg+xml' || name.endsWith('.svg')) {
    const svgText = await file.text();
    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    try {
      const img = new Image();
      img.src = url;
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error(`Failed to render SVG ${file.name}`));
      });
      const baseW = img.naturalWidth || 1000;
      const baseH = img.naturalHeight || 1000;
      const scale = Math.min(3, Math.max(1, 2000 / Math.max(baseW, baseH)));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(baseW * scale);
      canvas.height = Math.round(baseH * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const pngBytes = await fetch(canvas.toDataURL('image/png')).then((r) => r.arrayBuffer());
      return [{ type: 'png', bytes: pngBytes }];
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // WebP, BMP, GIF, AVIF fallback via browser Image decoder
  return [{ type: 'png', bytes: await rasterizeBlobToPngBytes(file) }];
}

export async function richImagesToPdf(
  files: File[],
  pageSize: PageSizeOption,
  orientation: OrientationOption,
  marginPt: number,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (files.length === 0) throw new Error('Upload one or more image files.');
  const pdfDoc = await PDFDocument.create();
  let totalOriginal = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    totalOriginal += file.size;
    const frames = await decodeFileToPdfFrames(file);

    for (const frame of frames) {
      const embedded =
        frame.type === 'jpg'
          ? await pdfDoc.embedJpg(frame.bytes)
          : await pdfDoc.embedPng(frame.bytes);

      let pw = embedded.width + marginPt * 2;
      let ph = embedded.height + marginPt * 2;

      if (pageSize === 'a4') {
        pw = orientation === 'portrait' ? 595.28 : 841.89;
        ph = orientation === 'portrait' ? 841.89 : 595.28;
      } else if (pageSize === 'letter') {
        pw = orientation === 'portrait' ? 612 : 792;
        ph = orientation === 'portrait' ? 792 : 612;
      }

      const page = pdfDoc.addPage([pw, ph]);
      const maxW = Math.max(10, pw - marginPt * 2);
      const maxH = Math.max(10, ph - marginPt * 2);
      const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;

      page.drawImage(embedded, {
        x: (pw - drawW) / 2,
        y: (ph - drawH) / 2,
        width: drawW,
        height: drawH
      });
    }
    onProgress?.(Math.round(((i + 1) / files.length) * 90));
  }

  const outBytes = await pdfDoc.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: files.length === 1 ? `${stripExtension(files[0].name)}.pdf` : 'images_converted.pdf',
    originalSize: totalOriginal,
    summary: `Converted ${files.length} image file(s) into a ${pdfDoc.getPageCount()}-page PDF.`
  };
}

// ---------------------------------------------------------------------------
// 2. EPUB to PDF (Pure client-side via JSZip + OPF spine)
// ---------------------------------------------------------------------------

function resolveZipPath(baseDir: string, href: string): string {
  const cleanHref = decodeURIComponent(href.split('#')[0].split('?')[0]);
  const combined = baseDir ? `${baseDir}/${cleanHref}` : cleanHref;
  const parts = combined.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') resolved.pop();
    else resolved.push(part);
  }
  return resolved.join('/');
}

export async function epubToPdf(
  file: File,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(10);
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  // Locate OPF rootfile via META-INF/container.xml
  let opfPath = '';
  const containerFile = zip.file('META-INF/container.xml');
  if (containerFile) {
    const containerXml = await containerFile.async('string');
    const doc = parser.parseFromString(containerXml, 'application/xml');
    opfPath = doc.querySelector('rootfile')?.getAttribute('full-path') || '';
  }

  if (!opfPath) {
    opfPath = Object.keys(zip.files).find((k) => k.toLowerCase().endsWith('.opf')) || '';
  }

  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const chapterPaths: string[] = [];
  let bookTitle = stripExtension(file.name);

  if (opfPath && zip.file(opfPath)) {
    const opfXml = await zip.file(opfPath)!.async('string');
    const opfDoc = parser.parseFromString(opfXml, 'application/xml');
    const titleEl = opfDoc.getElementsByTagName('dc:title')[0] || opfDoc.querySelector('title');
    if (titleEl?.textContent?.trim()) bookTitle = titleEl.textContent.trim();

    const manifest = new Map<string, string>();
    Array.from(opfDoc.querySelectorAll('manifest > item, item')).forEach((item) => {
      const id = item.getAttribute('id');
      const href = item.getAttribute('href');
      if (id && href) manifest.set(id, href);
    });

    Array.from(opfDoc.querySelectorAll('spine > itemref, itemref')).forEach((ref) => {
      const idref = ref.getAttribute('idref');
      if (idref && manifest.has(idref)) {
        chapterPaths.push(resolveZipPath(opfDir, manifest.get(idref)!));
      }
    });
  }

  if (chapterPaths.length === 0) {
    const fallback = Object.keys(zip.files)
      .filter((k) => /\.(xhtml|html|htm)$/i.test(k) && !k.toLowerCase().includes('nav'))
      .sort();
    chapterPaths.push(...fallback);
  }

  if (chapterPaths.length === 0) {
    throw new Error('Could not find readable XHTML chapters inside this EPUB archive.');
  }

  const htmlChapters: string[] = [
    `<h1 style="font-size:28px;margin-bottom:20px;border-bottom:1px solid #e4e4e7;padding-bottom:10px;">${escapeHtml(bookTitle)}</h1>`
  ];

  const maxChapters = Math.min(chapterPaths.length, 60);
  for (let i = 0; i < maxChapters; i++) {
    const chPath = chapterPaths[i];
    const entry = zip.file(chPath);
    if (!entry) continue;
    const raw = await entry.async('string');
    const chDoc = parser.parseFromString(raw, 'text/html');
    chDoc.querySelectorAll('script, style, link, meta, head, iframe').forEach((el) => el.remove());

    // Inline relative images from the EPUB zip
    const chDir = chPath.includes('/') ? chPath.slice(0, chPath.lastIndexOf('/')) : '';
    const imgs = Array.from(chDoc.querySelectorAll('img'));
    for (const img of imgs) {
      const src = img.getAttribute('src');
      if (!src || src.startsWith('data:') || src.startsWith('http')) continue;
      const imgPath = resolveZipPath(chDir, src);
      const imgEntry = zip.file(imgPath);
      if (imgEntry) {
        const b64 = await imgEntry.async('base64');
        const ext = imgPath.split('.').pop()?.toLowerCase() || 'png';
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : `image/${ext}`;
        img.setAttribute('src', `data:${mime};base64,${b64}`);
      }
    }

    const bodyHtml = chDoc.body?.innerHTML?.trim();
    if (bodyHtml) {
      htmlChapters.push(`<section style="margin-bottom:24px;">${bodyHtml}</section>`);
    }
    onProgress?.(10 + Math.round(((i + 1) / maxChapters) * 45));
  }

  const styledHtml = `
    <style>
      h1 { font-size: 24px; font-weight: 700; margin: 16px 0 10px; }
      h2 { font-size: 19px; font-weight: 600; margin: 16px 0 8px; }
      h3 { font-size: 16px; font-weight: 600; margin: 12px 0 6px; }
      p { margin: 0 0 10px; text-align: justify; }
      img { max-width: 100%; height: auto; display: block; margin: 12px auto; }
      ul, ol { margin: 0 0 12px 22px; }
      blockquote { margin: 10px 0; padding-left: 12px; border-left: 3px solid #d4d4d8; color: #52525b; }
    </style>
    ${htmlChapters.join('\n<hr style="border:none;border-top:1px solid #f4f4f5;margin:16px 0;" />\n')}
  `;

  const result = await renderHtmlContainerToPdf(styledHtml, `${stripExtension(file.name)}.pdf`, file.size);
  onProgress?.(100);
  return {
    ...result,
    summary: `Converted EPUB "${bookTitle}" (${maxChapters} chapter(s)) to PDF.`
  };
}

// ---------------------------------------------------------------------------
// 3. PDF to EPUB (Standards-compliant EPUB 3 via JSZip)
// ---------------------------------------------------------------------------

export async function pdfToEpub(
  file: File,
  options: { title?: string; author?: string },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(15);
  const pages = await extractStructuredText(file);
  const baseName = stripExtension(file.name);
  const bookTitle = options.title?.trim() || baseName;
  const bookAuthor = options.author?.trim() || 'Unknown Author';
  const bookId = `urn:uuid:${crypto.randomUUID()}`;
  const modifiedIso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

  const allSizes = pages.flatMap((p) => p.items.map((it) => it.fontSize)).sort((a, b) => a - b);
  const bodySize = allSizes.length > 0 ? allSizes[Math.floor(allSizes.length * 0.5)] : 12;

  const zip = new JSZip();
  // EPUB spec requires mimetype to be stored uncompressed first
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  zip.file(
    'OEBPS/style.css',
    `body { font-family: Georgia, serif; line-height: 1.6; margin: 1.2em; color: #18181b; }
h1, h2 { font-family: sans-serif; line-height: 1.25; margin-top: 1.2em; }
p { margin: 0 0 0.8em; }`
  );

  const manifestItems: string[] = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="style.css" media-type="text/css"/>'
  ];
  const spineItems: string[] = [];
  const navLinks: string[] = [];

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const chId = `page_${i + 1}`;
    const chHref = `${chId}.xhtml`;
    const lines = page.plainText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    let chapterTitle = `Page ${page.pageNumber}`;
    const bodyParts: string[] = [];
    for (const line of lines) {
      const match = page.items.find((it) => line.startsWith(it.str.trim()));
      const isHeading = Boolean(match && match.fontSize >= bodySize * 1.28 && line.length < 110);
      if (isHeading) {
        if (chapterTitle === `Page ${page.pageNumber}`) chapterTitle = line;
        bodyParts.push(`<h2>${escapeXml(line)}</h2>`);
      } else {
        bodyParts.push(`<p>${escapeXml(line)}</p>`);
      }
    }

    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">
<head>
  <title>${escapeXml(chapterTitle)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  ${bodyParts.length > 0 ? bodyParts.join('\n  ') : '<p>(Empty page)</p>'}
</body>
</html>`;

    zip.file(`OEBPS/${chHref}`, xhtml);
    manifestItems.push(`<item id="${chId}" href="${chHref}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="${chId}"/>`);
    navLinks.push(`<li><a href="${chHref}">${escapeXml(chapterTitle)}</a></li>`);
    onProgress?.(20 + Math.round(((i + 1) / pages.length) * 65));
  }

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head>
  <title>Table of Contents</title>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
      ${navLinks.join('\n      ')}
    </ol>
  </nav>
</body>
</html>`
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${escapeXml(bookId)}</dc:identifier>
    <dc:title>${escapeXml(bookTitle)}</dc:title>
    <dc:creator>${escapeXml(bookAuthor)}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${modifiedIso}</meta>
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine>
    ${spineItems.join('\n    ')}
  </spine>
</package>`
  );

  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
  onProgress?.(100);
  return {
    blob,
    filename: `${baseName}.epub`,
    originalSize: file.size,
    summary: `Exported ${pages.length} PDF page(s) to an EPUB 3 e-book ("${bookTitle}").`
  };
}

// ---------------------------------------------------------------------------
// 4. PDF to HTML (Semantic HTML or Visual Embedded Pages)
// ---------------------------------------------------------------------------

export async function pdfToHtml(
  file: File,
  mode: 'semantic' | 'visual',
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const baseName = stripExtension(file.name);
  let bodyContent = '';
  let pageCount = 0;

  if (mode === 'visual') {
    const bytes = await file.arrayBuffer();
    const pdfDoc = await loadPdfJsDocument(bytes);
    pageCount = pdfDoc.numPages;
    const sections: string[] = [];
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const canvas = await renderPageToCanvas(pdfDoc, i, 1.5);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      sections.push(
        `<figure class="page"><img src="${dataUrl}" alt="Page ${i}" /><figcaption>Page ${i}</figcaption></figure>`
      );
      onProgress?.(Math.round((i / pdfDoc.numPages) * 90));
    }
    bodyContent = sections.join('\n');
  } else {
    const pages = await extractStructuredText(file);
    pageCount = pages.length;
    const allSizes = pages.flatMap((p) => p.items.map((it) => it.fontSize)).sort((a, b) => a - b);
    const bodySize = allSizes.length > 0 ? allSizes[Math.floor(allSizes.length * 0.5)] : 12;

    const sections = pages.map((page, idx) => {
      const lines = page.plainText.split('\n').map((l) => l.trim()).filter(Boolean);
      const inner = lines
        .map((line) => {
          const match = page.items.find((it) => line.startsWith(it.str.trim()));
          const fs = match ? match.fontSize : bodySize;
          if (fs >= bodySize * 1.5 && line.length < 120) return `<h1>${escapeHtml(line)}</h1>`;
          if (fs >= bodySize * 1.25 && line.length < 120) return `<h2>${escapeHtml(line)}</h2>`;
          return `<p>${escapeHtml(line)}</p>`;
        })
        .join('\n    ');
      onProgress?.(Math.round(((idx + 1) / pages.length) * 90));
      return `<article class="page-text" data-page="${page.pageNumber}">\n    ${inner || '<p>(No text detected)</p>'}\n  </article>`;
    });
    bodyContent = sections.join('\n');
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(baseName)}</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; max-width: 860px; margin: 32px auto; padding: 0 20px; line-height: 1.65; color: #18181b; background: #fafafa; }
    article.page-text { background: #fff; border: 1px solid #e4e4e7; border-radius: 10px; padding: 32px; margin-bottom: 24px; }
    figure.page { margin: 0 0 24px; background: #fff; border: 1px solid #e4e4e7; border-radius: 10px; padding: 12px; text-align: center; }
    figure.page img { max-width: 100%; height: auto; display: block; margin: 0 auto; }
    figcaption { margin-top: 8px; font-size: 12px; color: #71717a; }
    h1 { font-size: 1.6rem; margin: 0 0 12px; }
    h2 { font-size: 1.25rem; margin: 18px 0 8px; }
    p { margin: 0 0 10px; }
  </style>
</head>
<body>
${bodyContent}
</body>
</html>`;

  onProgress?.(100);
  return {
    blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
    filename: `${baseName}.html`,
    originalSize: file.size,
    summary: `Converted ${pageCount} page(s) to standalone ${mode === 'visual' ? 'visual' : 'semantic'} HTML.`,
    previewText: mode === 'semantic' ? html.slice(0, 12000) : undefined
  };
}

// ---------------------------------------------------------------------------
// 5. TXT / RTF to PDF
// ---------------------------------------------------------------------------

export async function txtOrRtfToPdf(
  textInput: string,
  options: {
    filename: string;
    isRtf: boolean;
    fontFamily: 'helvetica' | 'times' | 'courier';
    fontSize: number;
    lineSpacing: number;
    marginPt: number;
    pageSize: 'a4' | 'letter';
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(20);
  const trimmed = textInput.trimStart();
  const isRtf = options.isRtf || trimmed.startsWith('{\\rtf');

  if (isRtf) {
    const html = parseRtfToHtml(textInput);
    const fontCss =
      options.fontFamily === 'times'
        ? 'Georgia, Times New Roman, serif'
        : options.fontFamily === 'courier'
          ? 'JetBrains Mono, Courier New, monospace'
          : 'Inter, Arial, sans-serif';
    const styled = `<div style="font-family:${fontCss};font-size:${options.fontSize}px;line-height:${options.lineSpacing};">${html}</div>`;
    const res = await renderHtmlContainerToPdf(styled, `${stripExtension(options.filename)}.pdf`);
    onProgress?.(100);
    return { ...res, summary: `Converted RTF document to PDF.` };
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: options.pageSize });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const maxW = pageW - options.marginPt * 2;

  pdf.setFont(options.fontFamily, 'normal');
  pdf.setFontSize(options.fontSize);
  pdf.setTextColor(24, 24, 27);

  const lineHeight = options.fontSize * options.lineSpacing;
  const paragraphs = textInput.replace(/\r\n/g, '\n').split('\n');
  let y = options.marginPt + options.fontSize;

  for (let i = 0; i < paragraphs.length; i++) {
    const para = paragraphs[i];
    if (!para.trim()) {
      y += lineHeight * 0.7;
      if (y > pageH - options.marginPt) {
        pdf.addPage();
        y = options.marginPt + options.fontSize;
      }
      continue;
    }
    const wrapped = pdf.splitTextToSize(para, maxW);
    for (const line of wrapped) {
      if (y > pageH - options.marginPt) {
        pdf.addPage();
        y = options.marginPt + options.fontSize;
      }
      pdf.text(line, options.marginPt, y);
      y += lineHeight;
    }
    if (i % 40 === 0) {
      onProgress?.(20 + Math.round((i / Math.max(1, paragraphs.length)) * 75));
    }
  }

  onProgress?.(100);
  return {
    blob: pdf.output('blob'),
    filename: `${stripExtension(options.filename)}.pdf`,
    summary: `Converted text to a ${pdf.getNumberOfPages()}-page ${options.pageSize.toUpperCase()} PDF.`
  };
}

// ---------------------------------------------------------------------------
// 6. PDF to CSV (Tabular extractor with delimiter + RFC 4180 escaping)
// ---------------------------------------------------------------------------

function quoteCsvCell(cell: string, delimiter: string): string {
  if (cell.includes('"') || cell.includes('\n') || cell.includes('\r') || cell.includes(delimiter)) {
    return `"${cell.replace(/"/g, '""')}"`;
  }
  return cell;
}

export async function pdfToCsv(
  file: File,
  delimiter: ',' | ';' | '\t' = ',',
  includePageColumn = false,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(20);
  const pages = await extractStructuredText(file);
  const allRows: string[][] = [];

  pages.forEach((page, idx) => {
    const sorted = [...page.items].sort((a, b) => {
      if (Math.abs(a.y - b.y) > 5) return a.y - b.y;
      return a.x - b.x;
    });

    let currentRow: typeof sorted = [];
    let lastY = -1;

    const flushRow = () => {
      if (currentRow.length === 0) return;
      currentRow.sort((a, b) => a.x - b.x);
      const cells: string[] = includePageColumn ? [`Page ${page.pageNumber}`] : [];
      let cellBuf = currentRow[0].str;
      let prevEnd = currentRow[0].x + currentRow[0].width;

      for (let k = 1; k < currentRow.length; k++) {
        const item = currentRow[k];
        const gap = item.x - prevEnd;
        if (gap > Math.max(12, item.fontSize * 1.1)) {
          cells.push(cellBuf.trim());
          cellBuf = item.str;
        } else {
          cellBuf += (gap > 2 ? ' ' : '') + item.str;
        }
        prevEnd = Math.max(prevEnd, item.x + item.width);
      }
      cells.push(cellBuf.trim());
      allRows.push(cells);
      currentRow = [];
    };

    for (const item of sorted) {
      if (lastY === -1 || Math.abs(item.y - lastY) <= 5) {
        currentRow.push(item);
        lastY = lastY === -1 ? item.y : (lastY + item.y) / 2;
      } else {
        flushRow();
        currentRow.push(item);
        lastY = item.y;
      }
    }
    flushRow();
    onProgress?.(20 + Math.round(((idx + 1) / pages.length) * 70));
  });

  const csvText = allRows
    .map((row) => row.map((c) => quoteCsvCell(c, delimiter)).join(delimiter))
    .join('\r\n');

  onProgress?.(100);
  return {
    blob: new Blob(['\uFEFF' + csvText], { type: 'text/csv;charset=utf-8' }),
    filename: `${stripExtension(file.name)}.csv`,
    originalSize: file.size,
    summary: `Extracted ${allRows.length} row(s) across ${pages.length} page(s) to CSV.`,
    previewText: csvText.slice(0, 15000)
  };
}
