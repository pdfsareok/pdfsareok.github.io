import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export { pdfjsLib };

export interface ExtractedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

export interface PageTextContent {
  pageNumber: number;
  width: number;
  height: number;
  items: ExtractedTextItem[];
  plainText: string;
}

export async function loadPdfJsDocument(data: ArrayBuffer | Uint8Array, password?: string) {
  const bytes = data instanceof Uint8Array ? data.slice() : new Uint8Array(data).slice();
  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    password: password || undefined,
    useSystemFonts: true
  });
  return await loadingTask.promise;
}

export async function renderPageToCanvas(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  scale = 1.5
): Promise<HTMLCanvasElement> {
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas context');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return canvas;
}

export async function renderPdfThumbnails(
  file: File,
  scale = 0.35,
  password?: string
): Promise<{ pageCount: number; thumbnails: string[]; dimensions: { width: number; height: number }[] }> {
  const buffer = await file.arrayBuffer();
  const pdfDoc = await loadPdfJsDocument(buffer, password);
  const thumbnails: string[] = [];
  const dimensions: { width: number; height: number }[] = [];

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    dimensions.push({ width: baseVp.width, height: baseVp.height });
    const canvas = await renderPageToCanvas(pdfDoc, i, scale);
    thumbnails.push(canvas.toDataURL('image/jpeg', 0.72));
  }

  return { pageCount: pdfDoc.numPages, thumbnails, dimensions };
}

export async function extractStructuredText(
  file: File,
  password?: string
): Promise<PageTextContent[]> {
  const buffer = await file.arrayBuffer();
  const pdfDoc = await loadPdfJsDocument(buffer, password);
  const pages: PageTextContent[] = [];

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const items: ExtractedTextItem[] = [];
    for (const raw of textContent.items) {
      if ('str' in raw && raw.str.trim().length > 0) {
        const tx = raw.transform;
        const fontSize = Math.hypot(tx[0], tx[1]) || raw.height || 12;
        items.push({
          str: raw.str,
          x: tx[4],
          y: viewport.height - tx[5],
          width: raw.width,
          height: raw.height || fontSize,
          fontSize
        });
      }
    }

    // Group items into visual lines by Y proximity
    const sorted = [...items].sort((a, b) => {
      if (Math.abs(a.y - b.y) > 4) return a.y - b.y;
      return a.x - b.x;
    });

    const lines: string[] = [];
    let currentLine: ExtractedTextItem[] = [];
    let lastY = -1;

    for (const item of sorted) {
      if (lastY === -1 || Math.abs(item.y - lastY) <= Math.max(5, item.fontSize * 0.5)) {
        currentLine.push(item);
        lastY = lastY === -1 ? item.y : (lastY + item.y) / 2;
      } else {
        currentLine.sort((a, b) => a.x - b.x);
        lines.push(currentLine.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim());
        currentLine = [item];
        lastY = item.y;
      }
    }
    if (currentLine.length > 0) {
      currentLine.sort((a, b) => a.x - b.x);
      lines.push(currentLine.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim());
    }

    pages.push({
      pageNumber: i,
      width: viewport.width,
      height: viewport.height,
      items,
      plainText: lines.join('\n')
    });
  }

  return pages;
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function stripExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '');
}
