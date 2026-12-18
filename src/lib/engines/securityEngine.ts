import { PDFDocument } from '@cantoo/pdf-lib';
import { ProcessedOutput } from '../../types/tools';
import { extractStructuredText, loadPdfJsDocument, renderPageToCanvas, stripExtension } from '../pdfjs';

export async function unlockPdf(
  file: File,
  password: string,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const baseName = stripExtension(file.name);

  try {
    // First attempt native pdf-lib unlock
    const doc = await PDFDocument.load(bytes, {
      password: password || undefined,
      ignoreEncryption: !password
    });
    const out = await PDFDocument.create();
    const pages = await out.copyPages(doc, doc.getPageIndices());
    pages.forEach((p) => out.addPage(p));
    onProgress?.(85);
    const outBytes = await out.save();
    onProgress?.(100);
    return {
      blob: new Blob([outBytes], { type: 'application/pdf' }),
      filename: `${baseName}_unlocked.pdf`,
      originalSize: file.size,
      summary: `Removed password protection (${out.getPageCount()} pages unlocked).`
    };
  } catch {
    // Fallback via pdf.js with user password -> reconstruct unlocked PDF
    const pdfJsDoc = await loadPdfJsDocument(bytes, password);
    const out = await PDFDocument.create();
    for (let i = 1; i <= pdfJsDoc.numPages; i++) {
      const page = await pdfJsDoc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const canvas = await renderPageToCanvas(pdfJsDoc, i, 2.0);
      const jpegBytes = await fetch(canvas.toDataURL('image/jpeg', 0.92)).then((r) => r.arrayBuffer());
      const img = await out.embedJpg(jpegBytes);
      const p = out.addPage([vp.width, vp.height]);
      p.drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
      onProgress?.(Math.round((i / pdfJsDoc.numPages) * 90));
    }
    const outBytes = await out.save();
    onProgress?.(100);
    return {
      blob: new Blob([outBytes], { type: 'application/pdf' }),
      filename: `${baseName}_unlocked.pdf`,
      originalSize: file.size,
      summary: `Decrypted and saved unlocked PDF (${pdfJsDoc.numPages} pages).`
    };
  }
}

export async function protectPdf(
  file: File,
  userPassword: string,
  ownerPassword: string,
  allowPrinting: boolean,
  allowCopying: boolean,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (!userPassword.trim()) {
    throw new Error('Please enter a password to protect the PDF.');
  }
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  onProgress?.(40);

  await doc.encrypt({
    userPassword,
    ownerPassword: ownerPassword.trim() || userPassword,
    permissions: {
      printing: allowPrinting ? 'highResolution' : false,
      modifying: false,
      copying: allowCopying,
      annotating: false,
      fillingForms: true,
      contentAccessibility: true,
      documentAssembly: false
    }
  });

  onProgress?.(85);
  const outBytes = await doc.save();
  onProgress?.(100);

  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_protected.pdf`,
    originalSize: file.size,
    summary: `Encrypted PDF with password protection (${doc.getPageCount()} pages).`
  };
}

export interface SignaturePlacement {
  pageIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
  imageDataUrl: string;
}

export async function signPdf(
  file: File,
  placements: SignaturePlacement[],
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (placements.length === 0) throw new Error('Place at least one signature on the document.');
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();

  for (let i = 0; i < placements.length; i++) {
    const pl = placements[i];
    const page = pages[pl.pageIndex];
    if (!page) continue;
    const { width, height } = page.getSize();
    const imgBytes = await fetch(pl.imageDataUrl).then((r) => r.arrayBuffer());
    const embedded = await doc.embedPng(imgBytes);
    const sw = pl.w * width;
    const sh = pl.h * height;
    page.drawImage(embedded, {
      x: pl.x * width,
      y: height - pl.y * height - sh,
      width: sw,
      height: sh
    });
    onProgress?.(Math.round(((i + 1) / placements.length) * 90));
  }

  const outBytes = await doc.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_signed.pdf`,
    originalSize: file.size,
    summary: `Embedded ${placements.length} signature(s) into the PDF.`
  };
}

export interface RedactionBox {
  id: string;
  pageIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export async function redactPdf(
  file: File,
  boxes: RedactionBox[],
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (boxes.length === 0) throw new Error('Draw at least one redaction box to permanently remove content.');
  const bytes = await file.arrayBuffer();
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const outDoc = await PDFDocument.create();

  const redactedPages = new Set(boxes.map((b) => b.pageIndex));

  for (let i = 0; i < pdfJsDoc.numPages; i++) {
    if (!redactedPages.has(i)) {
      const [copied] = await outDoc.copyPages(srcDoc, [i]);
      outDoc.addPage(copied);
    } else {
      // Permanently burn redactions into a rasterized page so underlying text is completely destroyed
      const page = await pdfJsDoc.getPage(i + 1);
      const baseVp = page.getViewport({ scale: 1 });
      const canvas = await renderPageToCanvas(pdfJsDoc, i + 1, 2.0);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#000000';
      for (const box of boxes.filter((b) => b.pageIndex === i)) {
        ctx.fillRect(
          box.x * canvas.width,
          box.y * canvas.height,
          box.w * canvas.width,
          box.h * canvas.height
        );
      }
      const jpegBytes = await fetch(canvas.toDataURL('image/jpeg', 0.92)).then((r) => r.arrayBuffer());
      const img = await outDoc.embedJpg(jpegBytes);
      const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
      newPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
    }
    onProgress?.(Math.round(((i + 1) / pdfJsDoc.numPages) * 90));
  }

  const outBytes = await outDoc.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_redacted.pdf`,
    originalSize: file.size,
    summary: `Permanently redacted ${boxes.length} region(s) across ${redactedPages.size} page(s).`
  };
}

export interface PageComparisonResult {
  pageNumber: number;
  leftImage: string | null;
  rightImage: string | null;
  diffImage: string | null;
  diffPercentage: number;
  addedLines: string[];
  removedLines: string[];
}

export async function comparePdfs(
  fileA: File,
  fileB: File,
  onProgress?: (pct: number) => void
): Promise<PageComparisonResult[]> {
  const [bufA, bufB, textA, textB] = await Promise.all([
    fileA.arrayBuffer(),
    fileB.arrayBuffer(),
    extractStructuredText(fileA),
    extractStructuredText(fileB)
  ]);

  const docA = await loadPdfJsDocument(bufA);
  const docB = await loadPdfJsDocument(bufB);
  const maxPages = Math.max(docA.numPages, docB.numPages);
  const results: PageComparisonResult[] = [];

  for (let p = 1; p <= maxPages; p++) {
    const canvasA = p <= docA.numPages ? await renderPageToCanvas(docA, p, 1.0) : null;
    const canvasB = p <= docB.numPages ? await renderPageToCanvas(docB, p, 1.0) : null;

    let diffImage: string | null = null;
    let diffPercentage = 0;

    if (canvasA && canvasB) {
      const w = Math.max(canvasA.width, canvasB.width);
      const h = Math.max(canvasA.height, canvasB.height);
      const diffCanvas = document.createElement('canvas');
      diffCanvas.width = w;
      diffCanvas.height = h;
      const dCtx = diffCanvas.getContext('2d')!;

      const normA = document.createElement('canvas');
      normA.width = w;
      normA.height = h;
      const ctxA = normA.getContext('2d')!;
      ctxA.fillStyle = '#ffffff';
      ctxA.fillRect(0, 0, w, h);
      ctxA.drawImage(canvasA, 0, 0);

      const normB = document.createElement('canvas');
      normB.width = w;
      normB.height = h;
      const ctxB = normB.getContext('2d')!;
      ctxB.fillStyle = '#ffffff';
      ctxB.fillRect(0, 0, w, h);
      ctxB.drawImage(canvasB, 0, 0);

      const dataA = ctxA.getImageData(0, 0, w, h).data;
      const dataB = ctxB.getImageData(0, 0, w, h).data;
      const outData = dCtx.createImageData(w, h);

      let changedPixels = 0;
      const totalPixels = w * h;

      for (let i = 0; i < dataA.length; i += 4) {
        const dr = Math.abs(dataA[i] - dataB[i]);
        const dg = Math.abs(dataA[i + 1] - dataB[i + 1]);
        const db = Math.abs(dataA[i + 2] - dataB[i + 2]);
        if (dr + dg + db > 45) {
          changedPixels++;
          outData.data[i] = 225;
          outData.data[i + 1] = 29;
          outData.data[i + 2] = 72;
          outData.data[i + 3] = 255;
        } else {
          // Dimmed monochrome base
          const gray = Math.round((dataA[i] + dataA[i + 1] + dataA[i + 2]) / 3);
          const faded = Math.min(255, gray + 40);
          outData.data[i] = faded;
          outData.data[i + 1] = faded;
          outData.data[i + 2] = faded;
          outData.data[i + 3] = 255;
        }
      }

      dCtx.putImageData(outData, 0, 0);
      diffImage = diffCanvas.toDataURL('image/png');
      diffPercentage = Number(((changedPixels / totalPixels) * 100).toFixed(2));
    } else {
      diffPercentage = 100;
    }

    const linesA = new Set((textA[p - 1]?.plainText || '').split('\n').map((l) => l.trim()).filter(Boolean));
    const linesB = new Set((textB[p - 1]?.plainText || '').split('\n').map((l) => l.trim()).filter(Boolean));
    const addedLines = Array.from(linesB).filter((l) => !linesA.has(l));
    const removedLines = Array.from(linesA).filter((l) => !linesB.has(l));

    results.push({
      pageNumber: p,
      leftImage: canvasA ? canvasA.toDataURL('image/jpeg', 0.8) : null,
      rightImage: canvasB ? canvasB.toDataURL('image/jpeg', 0.8) : null,
      diffImage,
      diffPercentage,
      addedLines,
      removedLines
    });
    onProgress?.(Math.round((p / maxPages) * 100));
  }

  return results;
}
