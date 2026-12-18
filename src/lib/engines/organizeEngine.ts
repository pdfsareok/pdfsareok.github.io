import { PDFDocument, degrees } from '@cantoo/pdf-lib';
import JSZip from 'jszip';
import { ProcessedOutput } from '../../types/tools';
import { stripExtension } from '../pdfjs';

export function parsePageRange(input: string, maxPages: number): number[] {
  const result = new Set<number>();
  const parts = input.split(',').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-').map((s) => s.trim());
      const start = Math.max(1, parseInt(startStr, 10) || 1);
      const end = Math.min(maxPages, parseInt(endStr, 10) || maxPages);
      for (let i = start; i <= end; i++) result.add(i - 1);
    } else {
      const num = parseInt(part, 10);
      if (num >= 1 && num <= maxPages) result.add(num - 1);
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

export async function mergePdfs(
  files: File[],
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const merged = await PDFDocument.create();
  let totalOriginal = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    totalOriginal += file.size;
    const bytes = await file.arrayBuffer();
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach((p) => merged.addPage(p));
    onProgress?.(Math.round(((i + 1) / files.length) * 90));
  }

  const outBytes = await merged.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: 'merged.pdf',
    originalSize: totalOriginal,
    summary: `Merged ${files.length} files (${merged.getPageCount()} pages total).`
  };
}

export async function splitPdf(
  file: File,
  mode: 'ranges' | 'fixed' | 'all',
  rangeString: string,
  fixedStep: number,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const baseName = stripExtension(file.name);

  if (mode === 'ranges') {
    const groups = rangeString
      .split(';')
      .map((g) => g.trim())
      .filter(Boolean);

    if (groups.length <= 1) {
      const indices = parsePageRange(groups[0] || `1-${total}`, total);
      if (indices.length === 0) throw new Error('No valid pages in specified range.');
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, indices);
      copied.forEach((p) => out.addPage(p));
      const outBytes = await out.save();
      onProgress?.(100);
      return {
        blob: new Blob([outBytes], { type: 'application/pdf' }),
        filename: `${baseName}_split.pdf`,
        originalSize: file.size,
        summary: `Extracted ${indices.length} pages from ${total}.`
      };
    }

    const zip = new JSZip();
    for (let g = 0; g < groups.length; g++) {
      const indices = parsePageRange(groups[g], total);
      if (indices.length === 0) continue;
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, indices);
      copied.forEach((p) => out.addPage(p));
      zip.file(`${baseName}_part_${g + 1}.pdf`, await out.save());
      onProgress?.(Math.round(((g + 1) / groups.length) * 90));
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    onProgress?.(100);
    return {
      blob: zipBlob,
      filename: `${baseName}_split.zip`,
      originalSize: file.size,
      summary: `Split into ${groups.length} PDF files inside a ZIP archive.`
    };
  }

  const step = mode === 'all' ? 1 : Math.max(1, fixedStep);
  const zip = new JSZip();
  let partNum = 1;
  for (let start = 0; start < total; start += step) {
    const indices: number[] = [];
    for (let j = start; j < Math.min(start + step, total); j++) indices.push(j);
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, indices);
    copied.forEach((p) => out.addPage(p));
    zip.file(`${baseName}_part_${partNum}.pdf`, await out.save());
    partNum++;
    onProgress?.(Math.round((Math.min(start + step, total) / total) * 90));
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  onProgress?.(100);
  return {
    blob: zipBlob,
    filename: `${baseName}_split.zip`,
    originalSize: file.size,
    summary: `Split ${total} pages into ${partNum - 1} separate PDF files.`
  };
}

export async function removePagesFromPdf(
  file: File,
  pagesToRemoveZeroBased: number[],
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const removeSet = new Set(pagesToRemoveZeroBased);
  const keepIndices = src.getPageIndices().filter((i) => !removeSet.has(i));
  if (keepIndices.length === 0) throw new Error('Cannot remove all pages from the document.');

  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, keepIndices);
  copied.forEach((p) => out.addPage(p));
  onProgress?.(85);
  const outBytes = await out.save();
  onProgress?.(100);

  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_trimmed.pdf`,
    originalSize: file.size,
    summary: `Removed ${removeSet.size} page(s). ${keepIndices.length} pages remaining.`
  };
}

export async function extractPagesFromPdf(
  file: File,
  pagesToExtractZeroBased: number[],
  asSeparateZip: boolean,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (pagesToExtractZeroBased.length === 0) {
    throw new Error('Select at least one page to extract.');
  }
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const baseName = stripExtension(file.name);

  if (!asSeparateZip) {
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, pagesToExtractZeroBased);
    copied.forEach((p) => out.addPage(p));
    const outBytes = await out.save();
    onProgress?.(100);
    return {
      blob: new Blob([outBytes], { type: 'application/pdf' }),
      filename: `${baseName}_extracted.pdf`,
      originalSize: file.size,
      summary: `Extracted ${pagesToExtractZeroBased.length} page(s) into a single PDF.`
    };
  }

  const zip = new JSZip();
  for (let i = 0; i < pagesToExtractZeroBased.length; i++) {
    const idx = pagesToExtractZeroBased[i];
    const out = await PDFDocument.create();
    const [copied] = await out.copyPages(src, [idx]);
    out.addPage(copied);
    zip.file(`${baseName}_page_${idx + 1}.pdf`, await out.save());
    onProgress?.(Math.round(((i + 1) / pagesToExtractZeroBased.length) * 90));
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  onProgress?.(100);
  return {
    blob: zipBlob,
    filename: `${baseName}_extracted.zip`,
    originalSize: file.size,
    summary: `Extracted ${pagesToExtractZeroBased.length} individual PDFs into a ZIP.`
  };
}

export interface OrganizedPageItem {
  originalIndex: number;
  rotation: number;
}

export async function organizePdf(
  file: File,
  plan: OrganizedPageItem[],
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (plan.length === 0) throw new Error('At least one page must remain.');
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();

  for (let i = 0; i < plan.length; i++) {
    const item = plan[i];
    const [copied] = await out.copyPages(src, [item.originalIndex]);
    if (item.rotation) {
      const current = copied.getRotation().angle;
      copied.setRotation(degrees((current + item.rotation) % 360));
    }
    out.addPage(copied);
    onProgress?.(Math.round(((i + 1) / plan.length) * 90));
  }

  const outBytes = await out.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_organized.pdf`,
    originalSize: file.size,
    summary: `Saved organized PDF with ${plan.length} page(s).`
  };
}

export async function scanImagesToPdf(
  imageDataUrls: string[],
  enhanceContrast: boolean,
  grayscale: boolean,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (imageDataUrls.length === 0) throw new Error('Capture or upload at least one scan.');
  const pdfDoc = await PDFDocument.create();
  const a4Width = 595.28;
  const a4Height = 841.89;

  for (let i = 0; i < imageDataUrls.length; i++) {
    const img = new Image();
    img.src = imageDataUrls[i];
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Failed to load scan image'));
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    if (enhanceContrast || grayscale) {
      const filters: string[] = [];
      if (grayscale) filters.push('grayscale(100%)');
      if (enhanceContrast) filters.push('contrast(145%) brightness(106%)');
      ctx.filter = filters.join(' ');
    }
    ctx.drawImage(img, 0, 0);

    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const jpegBytes = await fetch(jpegDataUrl).then((r) => r.arrayBuffer());
    const embedded = await pdfDoc.embedJpg(jpegBytes);

    const page = pdfDoc.addPage([a4Width, a4Height]);
    const margin = 24;
    const maxW = a4Width - margin * 2;
    const maxH = a4Height - margin * 2;
    const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;

    page.drawImage(embedded, {
      x: (a4Width - drawW) / 2,
      y: (a4Height - drawH) / 2,
      width: drawW,
      height: drawH
    });
    onProgress?.(Math.round(((i + 1) / imageDataUrls.length) * 90));
  }

  const outBytes = await pdfDoc.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: 'scanned_document.pdf',
    summary: `Created scanned PDF from ${imageDataUrls.length} page(s).`
  };
}
