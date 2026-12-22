import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { createWorker } from 'tesseract.js';
import { ProcessedOutput } from '../../types/tools';
import { formatBytes, loadPdfJsDocument, renderPageToCanvas, stripExtension } from '../pdfjs';

export type CompressionLevel = 'low' | 'recommended' | 'extreme' | 'target-size';

async function rasterCompressWithParams(
  pdfJsDoc: Awaited<ReturnType<typeof loadPdfJsDocument>>,
  scale: number,
  quality: number,
  onProgress?: (pct: number) => void
): Promise<Uint8Array<ArrayBuffer>> {
  const outDoc = await PDFDocument.create();
  for (let i = 1; i <= pdfJsDoc.numPages; i++) {
    const page = await pdfJsDoc.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const canvas = await renderPageToCanvas(pdfJsDoc, i, scale);
    const jpegUrl = canvas.toDataURL('image/jpeg', quality);
    const jpegBytes = await fetch(jpegUrl).then((r) => r.arrayBuffer());
    const img = await outDoc.embedJpg(jpegBytes);
    const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
    outPage.drawImage(img, {
      x: 0,
      y: 0,
      width: baseVp.width,
      height: baseVp.height
    });
    onProgress?.(Math.round((i / pdfJsDoc.numPages) * 90));
  }
  return new Uint8Array(await outDoc.save({ useObjectStreams: true }));
}

export async function compressPdf(
  file: File,
  level: CompressionLevel,
  onProgress?: (pct: number) => void,
  targetSizeMb = 2
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const baseName = stripExtension(file.name);

  if (level === 'low') {
    // Lossless structural re-serialization with object streams
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    onProgress?.(50);
    const outBytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });
    onProgress?.(100);
    const savedPct = Math.max(0, Math.round((1 - outBytes.byteLength / file.size) * 100));
    return {
      blob: new Blob([outBytes], { type: 'application/pdf' }),
      filename: `${baseName}_compressed.pdf`,
      originalSize: file.size,
      summary: `Lossless optimization complete (${formatBytes(file.size)} -> ${formatBytes(outBytes.byteLength)}, ${savedPct}% smaller).`
    };
  }

  if (level === 'target-size') {
    const targetBytes = Math.max(0.05, targetSizeMb) * 1024 * 1024;
    // Try lossless first if it already meets the target
    try {
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const losslessBytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });
      if (losslessBytes.byteLength <= targetBytes) {
        onProgress?.(100);
        return {
          blob: new Blob([losslessBytes], { type: 'application/pdf' }),
          filename: `${baseName}_compressed.pdf`,
          originalSize: file.size,
          summary: `Met ${targetSizeMb} MB target losslessly (${formatBytes(file.size)} -> ${formatBytes(losslessBytes.byteLength)}).`
        };
      }
    } catch {
      // fall through to raster search
    }

    const pdfJsDoc = await loadPdfJsDocument(bytes);
    // Ordered ladder from highest quality to smallest footprint for binary search
    const profiles: { scale: number; quality: number }[] = [
      { scale: 1.8, quality: 0.85 },
      { scale: 1.6, quality: 0.78 },
      { scale: 1.45, quality: 0.72 },
      { scale: 1.35, quality: 0.65 },
      { scale: 1.2, quality: 0.58 },
      { scale: 1.1, quality: 0.5 },
      { scale: 1.0, quality: 0.44 },
      { scale: 0.9, quality: 0.38 },
      { scale: 0.8, quality: 0.32 },
      { scale: 0.7, quality: 0.25 },
      { scale: 0.6, quality: 0.2 }
    ];

    let lo = 0;
    let hi = profiles.length - 1;
    let bestBytes: Uint8Array | null = null;
    let smallestBytes: Uint8Array | null = null;
    let step = 0;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      step++;
      const prof = profiles[mid];
      const candidate = await rasterCompressWithParams(pdfJsDoc, prof.scale, prof.quality, (p) => {
        onProgress?.(Math.min(95, Math.round(((step - 1) * 20) + p * 0.2)));
      });
      if (!smallestBytes || candidate.byteLength < smallestBytes.byteLength) {
        smallestBytes = candidate;
      }
      if (candidate.byteLength <= targetBytes) {
        bestBytes = candidate;
        hi = mid - 1; // try higher quality
      } else {
        lo = mid + 1; // need stronger compression
      }
    }

    const finalBytes = new Uint8Array(bestBytes || smallestBytes!);
    onProgress?.(100);
    const met = finalBytes.byteLength <= targetBytes;
    return {
      blob: new Blob([finalBytes], { type: 'application/pdf' }),
      filename: `${baseName}_compressed.pdf`,
      originalSize: file.size,
      summary: met
        ? `Compressed under ${targetSizeMb} MB target (${formatBytes(file.size)} -> ${formatBytes(finalBytes.byteLength)}).`
        : `Reached minimum size ${formatBytes(finalBytes.byteLength)} (target was ${targetSizeMb} MB).`
    };
  }

  // Recommended or Extreme: rasterize & re-compress pages cleanly
  const scale = level === 'recommended' ? 1.35 : 0.95;
  const quality = level === 'recommended' ? 0.68 : 0.45;
  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const outBytes = await rasterCompressWithParams(pdfJsDoc, scale, quality, onProgress);
  onProgress?.(100);
  const savedPct = Math.round((1 - outBytes.byteLength / file.size) * 100);
  const deltaText = savedPct >= 0 ? `${savedPct}% smaller` : `${Math.abs(savedPct)}% larger (original was already compact)`;
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${baseName}_compressed.pdf`,
    originalSize: file.size,
    summary: `${formatBytes(file.size)} -> ${formatBytes(outBytes.byteLength)} (${deltaText}).`
  };
}

export async function repairPdf(
  file: File,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const baseName = stripExtension(file.name);

  try {
    // First attempt: clean structural rebuild via pdf-lib
    const src = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      throwOnInvalidObject: false
    });
    const rebuilt = await PDFDocument.create();
    const pages = await rebuilt.copyPages(src, src.getPageIndices());
    pages.forEach((p) => rebuilt.addPage(p));
    onProgress?.(70);
    const outBytes = await rebuilt.save({ useObjectStreams: true });
    onProgress?.(100);
    return {
      blob: new Blob([outBytes], { type: 'application/pdf' }),
      filename: `${baseName}_repaired.pdf`,
      originalSize: file.size,
      summary: `Rebuilt PDF cross-reference table and object streams (${rebuilt.getPageCount()} pages recovered).`
    };
  } catch {
    // Fallback: pdf.js tolerant parser -> visual page recovery
    const pdfJsDoc = await loadPdfJsDocument(bytes);
    const rebuilt = await PDFDocument.create();
    for (let i = 1; i <= pdfJsDoc.numPages; i++) {
      const page = await pdfJsDoc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const canvas = await renderPageToCanvas(pdfJsDoc, i, 1.8);
      const jpegBytes = await fetch(canvas.toDataURL('image/jpeg', 0.9)).then((r) => r.arrayBuffer());
      const img = await rebuilt.embedJpg(jpegBytes);
      const p = rebuilt.addPage([vp.width, vp.height]);
      p.drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
      onProgress?.(Math.round((i / pdfJsDoc.numPages) * 90));
    }
    const outBytes = await rebuilt.save();
    onProgress?.(100);
    return {
      blob: new Blob([outBytes], { type: 'application/pdf' }),
      filename: `${baseName}_repaired.pdf`,
      originalSize: file.size,
      summary: `Recovered ${pdfJsDoc.numPages} page(s) using deep visual reconstruction.`
    };
  }
}

export async function ocrPdf(
  file: File,
  language: string,
  onProgress?: (pct: number, status?: string) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const baseName = stripExtension(file.name);
  const pdfJsDoc = await loadPdfJsDocument(bytes);

  onProgress?.(5, `Loading OCR language model (${language})...`);
  const worker = await createWorker(language);

  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);
  const extractedPages: string[] = [];

  try {
    for (let i = 1; i <= pdfJsDoc.numPages; i++) {
      onProgress?.(
        Math.round(((i - 1) / pdfJsDoc.numPages) * 85) + 10,
        `Running OCR on page ${i} of ${pdfJsDoc.numPages}...`
      );
      const page = await pdfJsDoc.getPage(i);
      const baseVp = page.getViewport({ scale: 1 });
      const scale = 2.0;
      const canvas = await renderPageToCanvas(pdfJsDoc, i, scale);

      const { data } = await worker.recognize(canvas);
      extractedPages.push(`--- Page ${i} ---\n${data.text.trim()}`);

      const jpegBytes = await fetch(canvas.toDataURL('image/jpeg', 0.85)).then((r) => r.arrayBuffer());
      const img = await outDoc.embedJpg(jpegBytes);
      const outPage = outDoc.addPage([baseVp.width, baseVp.height]);

      // Draw invisible searchable text layer underneath the scanned image
      const blocks = data.blocks || [];
      for (const block of blocks) {
        for (const para of block.paragraphs) {
          for (const line of para.lines) {
            const text = line.text.replace(/[^\x20-\x7E]/g, ' ').trim();
            if (!text) continue;
            const x = line.bbox.x0 / scale;
            const lineH = Math.max(6, (line.bbox.y1 - line.bbox.y0) / scale);
            const y = baseVp.height - line.bbox.y1 / scale;
            outPage.drawText(text, {
              x,
              y,
              size: Math.min(28, lineH * 0.85),
              font,
              color: rgb(0, 0, 0),
              opacity: 0.01
            });
          }
        }
      }

      // Overlay the crisp scanned page image
      outPage.drawImage(img, {
        x: 0,
        y: 0,
        width: baseVp.width,
        height: baseVp.height
      });
    }
  } finally {
    await worker.terminate();
  }

  const outBytes = await outDoc.save();
  onProgress?.(100, 'OCR complete.');

  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${baseName}_ocr.pdf`,
    originalSize: file.size,
    summary: `OCR completed on ${pdfJsDoc.numPages} page(s). Searchable PDF ready.`,
    previewText: extractedPages.join('\n\n')
  };
}
