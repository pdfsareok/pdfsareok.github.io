import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  StandardFonts,
  degrees
} from '@cantoo/pdf-lib';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import { ProcessedOutput } from '../../types/tools';
import {
  extractStructuredText,
  formatBytes,
  loadPdfJsDocument,
  renderPageToCanvas,
  stripExtension
} from '../pdfjs';
import { hexToRgb, type PageNumberPosition } from './editEngine';

// ---------------------------------------------------------------------------
// 1. Split PDF in Half (Vertical / Horizontal spreads -> Single Pages)
// ---------------------------------------------------------------------------

export async function splitPdfInHalf(
  file: File,
  options: {
    direction: 'vertical' | 'horizontal';
    splitRatioPct: number; // 25..75, default 50
    gutterPct: number; // 0..10, trims center binding shadow
    rtlOrder: boolean;
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const srcPages = src.getPages();
  const embedded = await out.embedPages(srcPages);

  const ratio = Math.min(0.75, Math.max(0.25, options.splitRatioPct / 100));
  const gutter = Math.min(0.1, Math.max(0, options.gutterPct / 100));

  for (let i = 0; i < embedded.length; i++) {
    const emb = embedded[i];
    const w = emb.width;
    const h = emb.height;

    if (options.direction === 'vertical') {
      const splitX = w * ratio;
      const halfGutter = (w * gutter) / 2;
      const leftW = Math.max(20, splitX - halfGutter);
      const rightStart = Math.min(w - 20, splitX + halfGutter);
      const rightW = Math.max(20, w - rightStart);

      const drawLeft = () => {
        const p = out.addPage([leftW, h]);
        p.drawPage(emb, { x: 0, y: 0, width: w, height: h });
      };
      const drawRight = () => {
        const p = out.addPage([rightW, h]);
        p.drawPage(emb, { x: -rightStart, y: 0, width: w, height: h });
      };

      if (options.rtlOrder) {
        drawRight();
        drawLeft();
      } else {
        drawLeft();
        drawRight();
      }
    } else {
      const splitYFromTop = h * ratio;
      const halfGutter = (h * gutter) / 2;
      const topH = Math.max(20, splitYFromTop - halfGutter);
      const bottomH = Math.max(20, h - splitYFromTop - halfGutter);

      // Top half first, then bottom half (PDF origin is bottom-left)
      const topPage = out.addPage([w, topH]);
      topPage.drawPage(emb, { x: 0, y: -(h - topH), width: w, height: h });

      const bottomPage = out.addPage([w, bottomH]);
      bottomPage.drawPage(emb, { x: 0, y: 0, width: w, height: h });
    }

    onProgress?.(Math.round(((i + 1) / embedded.length) * 90));
  }

  const outBytes = await out.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_split_half.pdf`,
    originalSize: file.size,
    summary: `Split ${embedded.length} page(s) ${options.direction}ly into ${out.getPageCount()} individual pages.`
  };
}

// ---------------------------------------------------------------------------
// 2. Whiteout PDF (Erase / Cover Regions + Optional Replacement Text)
// ---------------------------------------------------------------------------

export interface WhiteoutBox {
  id: string;
  pageIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
  fillColor: string;
  replacementText?: string;
  textColor?: string;
  fontSize?: number;
}

export async function whiteoutPdf(
  file: File,
  boxes: WhiteoutBox[],
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (boxes.length === 0) {
    throw new Error('Draw at least one whiteout box on the PDF first.');
  }

  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();

  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    const page = pages[box.pageIndex];
    if (!page) continue;
    const { width, height } = page.getSize();
    const rx = box.x * width;
    const rw = box.w * width;
    const rh = box.h * height;
    const ry = height - box.y * height - rh;

    page.drawRectangle({
      x: rx,
      y: ry,
      width: rw,
      height: rh,
      color: hexToRgb(box.fillColor || '#ffffff')
    });

    if (box.replacementText && box.replacementText.trim()) {
      const sz = box.fontSize || Math.min(18, Math.max(9, rh * 0.65));
      page.drawText(box.replacementText.trim(), {
        x: rx + 3,
        y: ry + Math.max(2, (rh - sz) / 2),
        size: sz,
        font,
        color: hexToRgb(box.textColor || '#18181b')
      });
    }
    onProgress?.(Math.round(((i + 1) / boxes.length) * 90));
  }

  const outBytes = await doc.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_whiteout.pdf`,
    originalSize: file.size,
    summary: `Applied ${boxes.length} whiteout cover(s) cleanly.`
  };
}

// ---------------------------------------------------------------------------
// 3. Remove Watermark from PDF (Annotations, OCG Layers, Form XObjects, Light-BG Cleanup)
// ---------------------------------------------------------------------------

export async function removeWatermarkFromPdf(
  file: File,
  options: {
    stripAnnotations: boolean;
    stripWatermarkLayers: boolean;
    cleanLightBackground: boolean;
    lightThreshold: number; // 170..240
    scale: number;
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  let removedAnns = 0;
  let removedXObjs = 0;
  let removedLayers = 0;

  // Step 1: Strip Watermark / Stamp / PrinterMark annotations and Form XObject watermarks
  const pages = doc.getPages();
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];

    if (options.stripAnnotations) {
      const annots = page.node.Annots();
      if (annots) {
        const keep: unknown[] = [];
        for (let a = 0; a < annots.size(); a++) {
          const refOrDict = annots.get(a);
          const dict = doc.context.lookupMaybe(refOrDict, PDFDict);
          const subtype = dict?.get(PDFName.of('Subtype'))?.toString() || '';
          if (
            subtype === '/Watermark' ||
            subtype === '/Stamp' ||
            subtype === '/PrinterMark' ||
            subtype === '/TrapNet'
          ) {
            removedAnns++;
            continue;
          }
          keep.push(refOrDict);
        }
        if (keep.length !== annots.size()) {
          if (keep.length === 0) {
            page.node.delete(PDFName.of('Annots'));
          } else {
            const nextArr = PDFArray.withContext(doc.context);
            keep.forEach((item) => nextArr.push(item as PDFRef));
            page.node.set(PDFName.of('Annots'), nextArr);
          }
        }
      }
    }

    if (options.stripWatermarkLayers) {
      // Remove XObject Form resources explicitly tagged as Watermark / Artifact
      const resources = page.node.Resources();
      const xObjects = resources?.lookupMaybe(PDFName.of('XObject'), PDFDict);
      if (xObjects) {
        const keys = xObjects.keys();
        for (const key of keys) {
          const keyName = key.toString().toLowerCase();
          const obj = xObjects.lookup(key);
          const objDict = obj instanceof PDFDict ? obj : (obj as { dict?: PDFDict })?.dict;
          const pieceInfo = objDict?.get(PDFName.of('PieceInfo'))?.toString().toLowerCase() || '';
          const oc = objDict?.get(PDFName.of('OC'));
          let ocIsWatermark = false;
          if (oc) {
            const ocDict = doc.context.lookupMaybe(oc, PDFDict);
            const ocName = ocDict?.get(PDFName.of('Name'))?.toString().toLowerCase() || '';
            if (ocName.includes('watermark') || ocName.includes('background') || ocName.includes('draft')) {
              ocIsWatermark = true;
            }
          }
          if (
            keyName.includes('wm') ||
            keyName.includes('watermark') ||
            pieceInfo.includes('watermark') ||
            ocIsWatermark
          ) {
            xObjects.delete(key);
            removedXObjs++;
          }
        }
      }
    }

    onProgress?.(Math.round(((i + 1) / pages.length) * (options.cleanLightBackground ? 35 : 85)));
  }

  // Turn off Watermark Optional Content Groups in Catalog OCProperties
  if (options.stripWatermarkLayers) {
    const ocProps = doc.catalog.lookupMaybe(PDFName.of('OCProperties'), PDFDict);
    const ocgs = ocProps?.lookupMaybe(PDFName.of('OCGs'), PDFArray);
    const dDict = ocProps?.lookupMaybe(PDFName.of('D'), PDFDict);
    if (ocgs && dDict) {
      const offArr = dDict.lookupMaybe(PDFName.of('OFF'), PDFArray) || PDFArray.withContext(doc.context);
      for (let k = 0; k < ocgs.size(); k++) {
        const ref = ocgs.get(k);
        const ocDict = doc.context.lookupMaybe(ref, PDFDict);
        const name = ocDict?.get(PDFName.of('Name'))?.toString().toLowerCase() || '';
        if (name.includes('watermark') || name.includes('background') || name.includes('draft')) {
          offArr.push(ref);
          removedLayers++;
        }
      }
      if (removedLayers > 0) {
        dDict.set(PDFName.of('OFF'), offArr);
      }
    }
  }

  let intermediateBytes = new Uint8Array(await doc.save({ useObjectStreams: true }));

  // Step 2 (optional): Clean faint/light-colored background watermarks on rendered pages
  if (options.cleanLightBackground) {
    const pdfJsDoc = await loadPdfJsDocument(intermediateBytes);
    const cleanDoc = await PDFDocument.create();
    const thr = Math.min(245, Math.max(150, options.lightThreshold));

    for (let i = 1; i <= pdfJsDoc.numPages; i++) {
      const page = await pdfJsDoc.getPage(i);
      const baseVp = page.getViewport({ scale: 1 });
      const canvas = await renderPageToCanvas(pdfJsDoc, i, options.scale);
      const ctx = canvas.getContext('2d')!;
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;

      for (let p = 0; p < d.length; p += 4) {
        const r = d[p];
        const g = d[p + 1];
        const b = d[p + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        // Faint light gray / pastel watermark pixels get snapped to crisp white
        if (lum >= thr) {
          d[p] = 255;
          d[p + 1] = 255;
          d[p + 2] = 255;
        }
      }

      ctx.putImageData(imgData, 0, 0);
      const jpegBytes = await fetch(canvas.toDataURL('image/jpeg', 0.9)).then((r) => r.arrayBuffer());
      const img = await cleanDoc.embedJpg(jpegBytes);
      const outPage = cleanDoc.addPage([baseVp.width, baseVp.height]);
      outPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
      onProgress?.(35 + Math.round((i / pdfJsDoc.numPages) * 60));
    }

    intermediateBytes = new Uint8Array(await cleanDoc.save({ useObjectStreams: true }));
  }

  onProgress?.(100);
  const notes: string[] = [];
  if (removedAnns > 0) notes.push(`${removedAnns} annotation(s)`);
  if (removedXObjs > 0) notes.push(`${removedXObjs} watermark XObject(s)`);
  if (removedLayers > 0) notes.push(`${removedLayers} OCG layer(s)`);
  if (options.cleanLightBackground) notes.push(`light-background cleanup (threshold ${options.lightThreshold})`);

  return {
    blob: new Blob([intermediateBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_cleaned.pdf`,
    originalSize: file.size,
    summary:
      notes.length > 0
        ? `Removed ${notes.join(', ')}.`
        : 'No standard watermark annotations or layers were detected. Try enabling "Clean light/faint background watermarks" for baked-in watermarks.'
  };
}

// ---------------------------------------------------------------------------
// 4. Bookmarks / Table of Contents Editor & Split by Bookmarks
// ---------------------------------------------------------------------------

export interface PdfBookmarkItem {
  id: string;
  title: string;
  pageNumber: number; // 1-based
}

export async function extractPdfBookmarks(file: File): Promise<PdfBookmarkItem[]> {
  const bytes = await file.arrayBuffer();
  const pdfDoc = await loadPdfJsDocument(bytes);
  const outline = await pdfDoc.getOutline();
  if (!outline || outline.length === 0) return [];

  const results: PdfBookmarkItem[] = [];

  const visit = async (items: typeof outline, prefix = '') => {
    for (const item of items) {
      let pageNum = 1;
      try {
        let dest = item.dest;
        if (typeof dest === 'string') {
          dest = await pdfDoc.getDestination(dest);
        }
        if (Array.isArray(dest) && dest[0]) {
          const idx = await pdfDoc.getPageIndex(dest[0] as Parameters<typeof pdfDoc.getPageIndex>[0]);
          pageNum = idx + 1;
        }
      } catch {
        pageNum = 1;
      }
      results.push({
        id: crypto.randomUUID(),
        title: `${prefix}${item.title || 'Untitled'}`,
        pageNumber: Math.max(1, Math.min(pdfDoc.numPages, pageNum))
      });
      if (item.items && item.items.length > 0) {
        await visit(item.items, prefix + '  ');
      }
    }
  };

  await visit(outline);
  return results;
}

export async function autoDetectBookmarks(file: File): Promise<PdfBookmarkItem[]> {
  const pages = await extractStructuredText(file);
  const allSizes = pages.flatMap((p) => p.items.map((it) => it.fontSize)).sort((a, b) => a - b);
  const bodySize = allSizes.length > 0 ? allSizes[Math.floor(allSizes.length * 0.5)] : 12;

  const detected: PdfBookmarkItem[] = [];
  for (const page of pages) {
    const lines = page.plainText.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (line.length < 3 || line.length > 95) continue;
      const match = page.items.find((it) => line.startsWith(it.str.trim()));
      if (match && match.fontSize >= bodySize * 1.28) {
        detected.push({
          id: crypto.randomUUID(),
          title: line,
          pageNumber: page.pageNumber
        });
        break; // pick primary heading per page
      }
    }
  }
  return detected;
}

export async function savePdfBookmarks(
  file: File,
  bookmarks: PdfBookmarkItem[],
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const valid = bookmarks
    .filter((b) => b.title.trim().length > 0)
    .map((b) => ({
      title: b.title.trim(),
      pageIndex: Math.max(0, Math.min(pages.length - 1, b.pageNumber - 1))
    }));

  onProgress?.(40);

  if (valid.length === 0) {
    doc.catalog.delete(PDFName.of('Outlines'));
  } else {
    const outlineRootRef = doc.context.nextRef();
    const itemRefs = valid.map(() => doc.context.nextRef());

    for (let i = 0; i < valid.length; i++) {
      const entry = valid[i];
      const pageRef = pages[entry.pageIndex].ref;
      const destArr = PDFArray.withContext(doc.context);
      destArr.push(pageRef);
      destArr.push(PDFName.of('Fit'));

      const dict = doc.context.obj({
        Title: PDFString.of(entry.title),
        Parent: outlineRootRef,
        Dest: destArr
      });

      if (i > 0) dict.set(PDFName.of('Prev'), itemRefs[i - 1]);
      if (i < valid.length - 1) dict.set(PDFName.of('Next'), itemRefs[i + 1]);
      doc.context.assign(itemRefs[i], dict);
    }

    const rootDict = doc.context.obj({
      Type: PDFName.of('Outlines'),
      First: itemRefs[0],
      Last: itemRefs[itemRefs.length - 1],
      Count: PDFNumber.of(valid.length)
    });
    doc.context.assign(outlineRootRef, rootDict);
    doc.catalog.set(PDFName.of('Outlines'), outlineRootRef);
    doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  }

  onProgress?.(85);
  const outBytes = await doc.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_bookmarked.pdf`,
    originalSize: file.size,
    summary: `Saved PDF with ${valid.length} clickable bookmark(s).`
  };
}

export async function splitPdfByBookmarks(
  file: File,
  bookmarks: PdfBookmarkItem[],
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const totalPages = src.getPageCount();
  const baseName = stripExtension(file.name);

  // Deduplicate by start page and sort ascending
  const byStart = new Map<number, string>();
  for (const bm of bookmarks) {
    const p = Math.max(1, Math.min(totalPages, bm.pageNumber));
    if (!byStart.has(p)) byStart.set(p, bm.title.trim() || `Section_${p}`);
  }
  const sections = Array.from(byStart.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([startPage, title]) => ({ startPage, title }));

  if (sections.length === 0) {
    throw new Error('Add or detect at least one bookmark before splitting.');
  }

  // If first bookmark starts after page 1, include Cover/Intro section
  if (sections[0].startPage > 1) {
    sections.unshift({ startPage: 1, title: '00_Intro' });
  }

  const zip = new JSZip();
  for (let i = 0; i < sections.length; i++) {
    const startIdx = sections[i].startPage - 1;
    const endIdx = i + 1 < sections.length ? sections[i + 1].startPage - 2 : totalPages - 1;
    if (endIdx < startIdx) continue;
    const indices: number[] = [];
    for (let p = startIdx; p <= endIdx; p++) indices.push(p);

    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, indices);
    copied.forEach((pg) => out.addPage(pg));
    const safeTitle = sections[i].title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48) || `part_${i + 1}`;
    const numPrefix = String(i + 1).padStart(2, '0');
    zip.file(`${numPrefix}_${safeTitle}.pdf`, await out.save({ useObjectStreams: true }));
    onProgress?.(Math.round(((i + 1) / sections.length) * 90));
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  onProgress?.(100);
  return {
    blob: zipBlob,
    filename: `${baseName}_chapters.zip`,
    originalSize: file.size,
    summary: `Split PDF into ${sections.length} chapter file(s) by bookmarks.`
  };
}

// ---------------------------------------------------------------------------
// 5. Bates Numbering (Continuous Sequential Stamping across 1 or Multiple PDFs)
// ---------------------------------------------------------------------------

export async function batesNumberPdfs(
  files: File[],
  options: {
    prefix: string;
    suffix: string;
    startNumber: number;
    digits: number;
    position: PageNumberPosition;
    fontSize: number;
    margin: number;
    color: string;
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (files.length === 0) throw new Error('Upload one or more PDF files.');
  let counter = Math.max(0, options.startNumber);
  const startBates = counter;
  const color = hexToRgb(options.color);
  let totalPages = 0;
  let totalOriginal = 0;

  const stampSingle = async (file: File): Promise<{ name: string; bytes: Uint8Array<ArrayBuffer> }> => {
    totalOriginal += file.size;
    const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
    const font = await doc.embedFont(StandardFonts.CourierBold);
    const pages = doc.getPages();

    for (const page of pages) {
      const padded = String(counter).padStart(Math.max(1, options.digits), '0');
      const label = `${options.prefix}${padded}${options.suffix}`;
      const { width, height } = page.getSize();
      const tw = font.widthOfTextAtSize(label, options.fontSize);

      let x = (width - tw) / 2;
      if (options.position.endsWith('left')) x = options.margin;
      if (options.position.endsWith('right')) x = width - tw - options.margin;
      const y = options.position.startsWith('top')
        ? height - options.margin - options.fontSize
        : options.margin;

      page.drawText(label, { x, y, size: options.fontSize, font, color });
      counter++;
      totalPages++;
    }

    return {
      name: `${stripExtension(file.name)}_bates.pdf`,
      bytes: new Uint8Array(await doc.save({ useObjectStreams: true }))
    };
  };

  const endNum = () => String(counter - 1).padStart(Math.max(1, options.digits), '0');
  const startStr = `${options.prefix}${String(startBates).padStart(Math.max(1, options.digits), '0')}${options.suffix}`;

  if (files.length === 1) {
    const out = await stampSingle(files[0]);
    onProgress?.(100);
    const endStr = `${options.prefix}${endNum()}${options.suffix}`;
    return {
      blob: new Blob([out.bytes], { type: 'application/pdf' }),
      filename: out.name,
      originalSize: totalOriginal,
      summary: `Stamped Bates range ${startStr} to ${endStr} (${totalPages} pages).`
    };
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();
  for (let i = 0; i < files.length; i++) {
    const out = await stampSingle(files[i]);
    let entryName = out.name;
    let suffix = 2;
    while (usedNames.has(entryName)) {
      entryName = `${stripExtension(out.name)}_${suffix}.pdf`;
      suffix++;
    }
    usedNames.add(entryName);
    zip.file(entryName, out.bytes);
    onProgress?.(Math.round(((i + 1) / files.length) * 90));
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  onProgress?.(100);
  const endStr = `${options.prefix}${endNum()}${options.suffix}`;
  return {
    blob: zipBlob,
    filename: `bates_${startBates}_to_${counter - 1}.zip`,
    originalSize: totalOriginal,
    summary: `Stamped continuous Bates sequence ${startStr} -> ${endStr} across ${files.length} files (${totalPages} pages).`
  };
}

// ---------------------------------------------------------------------------
// 6. Deskew / Straighten Scanned PDF (Projection-Profile Variance Auto-Detect)
// ---------------------------------------------------------------------------

function estimateSkewAngle(canvas: HTMLCanvasElement): number {
  const targetW = Math.min(360, canvas.width);
  const scale = targetW / canvas.width;
  const targetH = Math.max(40, Math.round(canvas.height * scale));

  const small = document.createElement('canvas');
  small.width = targetW;
  small.height = targetH;
  const sCtx = small.getContext('2d')!;
  sCtx.fillStyle = '#ffffff';
  sCtx.fillRect(0, 0, targetW, targetH);
  sCtx.drawImage(canvas, 0, 0, targetW, targetH);

  const data = sCtx.getImageData(0, 0, targetW, targetH).data;
  // Collect coordinates of dark ink pixels (subsample step 2 for speed)
  const ptsX: number[] = [];
  const ptsY: number[] = [];
  const cx = targetW / 2;
  const cy = targetH / 2;
  for (let y = 0; y < targetH; y += 2) {
    for (let x = 0; x < targetW; x += 2) {
      const idx = (y * targetW + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (lum < 170) {
        ptsX.push(x - cx);
        ptsY.push(y - cy);
      }
    }
  }

  if (ptsX.length < 40) return 0;

  const scoreAngle = (deg: number) => {
    const rad = (-deg * Math.PI) / 180;
    const sin = Math.sin(rad);
    const cos = Math.cos(rad);
    const bins = new Int32Array(targetH);
    for (let i = 0; i < ptsX.length; i++) {
      const ry = Math.round(ptsX[i] * sin + ptsY[i] * cos + cy);
      if (ry >= 0 && ry < targetH) bins[ry]++;
    }
    let sumSq = 0;
    for (let y = 0; y < targetH; y++) {
      sumSq += bins[y] * bins[y];
    }
    return sumSq;
  };

  // Coarse search -10..+10 deg in 1-deg steps
  let bestAngle = 0;
  let bestScore = scoreAngle(0);
  for (let a = -10; a <= 10; a += 1) {
    const s = scoreAngle(a);
    if (s > bestScore) {
      bestScore = s;
      bestAngle = a;
    }
  }

  // Fine search around bestAngle in 0.25-deg steps
  let fineBest = bestAngle;
  for (let a = bestAngle - 1; a <= bestAngle + 1; a += 0.25) {
    const s = scoreAngle(a);
    if (s > bestScore) {
      bestScore = s;
      fineBest = a;
    }
  }

  return Math.abs(fineBest) < 0.25 ? 0 : Number(fineBest.toFixed(2));
}

export async function deskewPdf(
  file: File,
  options: {
    mode: 'auto' | 'manual';
    manualAngle: number;
    scale: number;
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const outDoc = await PDFDocument.create();
  const angles: number[] = [];

  for (let i = 1; i <= pdfJsDoc.numPages; i++) {
    const page = await pdfJsDoc.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const srcCanvas = await renderPageToCanvas(pdfJsDoc, i, options.scale);
    const angle = options.mode === 'auto' ? estimateSkewAngle(srcCanvas) : options.manualAngle;
    angles.push(angle);

    const dstCanvas = document.createElement('canvas');
    dstCanvas.width = srcCanvas.width;
    dstCanvas.height = srcCanvas.height;
    const ctx = dstCanvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dstCanvas.width, dstCanvas.height);
    ctx.translate(dstCanvas.width / 2, dstCanvas.height / 2);
    ctx.rotate((-angle * Math.PI) / 180);
    ctx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);

    const jpegBytes = await fetch(dstCanvas.toDataURL('image/jpeg', 0.9)).then((r) => r.arrayBuffer());
    const img = await outDoc.embedJpg(jpegBytes);
    const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
    outPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
    onProgress?.(Math.round((i / pdfJsDoc.numPages) * 90));
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  onProgress?.(100);
  const adjusted = angles.filter((a) => Math.abs(a) >= 0.25).length;
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_deskewed.pdf`,
    originalSize: file.size,
    summary:
      options.mode === 'auto'
        ? `Analyzed ${pdfJsDoc.numPages} page(s); straightened ${adjusted} tilted page(s) (angles: ${angles.slice(0, 8).map((a) => `${a}°`).join(', ')}${angles.length > 8 ? '...' : ''}).`
        : `Rotated all ${pdfJsDoc.numPages} page(s) by ${-options.manualAngle}° to straighten.`
  };
}

// ---------------------------------------------------------------------------
// 7. Multi-PDF Word & Page Counter
// ---------------------------------------------------------------------------

export interface PdfCountRow {
  filename: string;
  fileSize: number;
  pageCount: number;
  wordCount: number;
  charCount: number;
  readMinutes: number;
  primarySize: string;
}

export interface MultiPdfCountReport {
  rows: PdfCountRow[];
  totalFiles: number;
  totalPages: number;
  totalWords: number;
  totalChars: number;
  totalBytes: number;
  csvBlob: Blob;
}

export async function countMultiplePdfs(
  files: File[],
  onProgress?: (pct: number) => void
): Promise<MultiPdfCountReport> {
  if (files.length === 0) throw new Error('Upload one or more PDF files to count.');
  const rows: PdfCountRow[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const pages = await extractStructuredText(file);
    const fullText = pages.map((p) => p.plainText).join(' ').trim();
    const wordCount = fullText ? fullText.split(/\s+/).length : 0;
    const charCount = fullText.length;
    const first = pages[0];
    const primarySize = first ? `${Math.round(first.width)}x${Math.round(first.height)}pt` : 'n/a';

    rows.push({
      filename: file.name,
      fileSize: file.size,
      pageCount: pages.length,
      wordCount,
      charCount,
      readMinutes: Math.max(1, Math.round(wordCount / 220)),
      primarySize
    });
    onProgress?.(Math.round(((i + 1) / files.length) * 100));
  }

  const totalPages = rows.reduce((s, r) => s + r.pageCount, 0);
  const totalWords = rows.reduce((s, r) => s + r.wordCount, 0);
  const totalChars = rows.reduce((s, r) => s + r.charCount, 0);
  const totalBytes = rows.reduce((s, r) => s + r.fileSize, 0);

  const csvLines = [
    'Filename,Pages,Words,Characters,Est_Read_Mins,Primary_Size,File_Size',
    ...rows.map(
      (r) =>
        `"${r.filename.replace(/"/g, '""')}",${r.pageCount},${r.wordCount},${r.charCount},${r.readMinutes},"${r.primarySize}","${formatBytes(r.fileSize)}"`
    ),
    `"TOTAL (${rows.length} files)",${totalPages},${totalWords},${totalChars},${Math.max(1, Math.round(totalWords / 220))},"","${formatBytes(totalBytes)}"`
  ].join('\r\n');

  return {
    rows,
    totalFiles: rows.length,
    totalPages,
    totalWords,
    totalChars,
    totalBytes,
    csvBlob: new Blob(['\uFEFF' + csvLines], { type: 'text/csv;charset=utf-8' })
  };
}

// ---------------------------------------------------------------------------
// 8. Add Blank Pages
// ---------------------------------------------------------------------------

export async function addBlankPagesToPdf(
  file: File,
  options: {
    mode: 'start' | 'end' | 'after-every' | 'custom' | 'pad-even';
    count: number;
    customPositions: string; // e.g. "1, 3, 5" (insert blank page AFTER these 1-based pages; 0 = before page 1)
    pageSize: 'match' | 'a4' | 'letter';
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const total = src.getPageCount();
  const copied = await out.copyPages(src, src.getPageIndices());

  const getBlankDims = (refIdx: number): [number, number] => {
    if (options.pageSize === 'a4') return [595.28, 841.89];
    if (options.pageSize === 'letter') return [612, 792];
    const ref = copied[Math.max(0, Math.min(copied.length - 1, refIdx))];
    const { width, height } = ref.getSize();
    return [width, height];
  };

  let inserted = 0;
  const repeat = Math.max(1, Math.min(20, options.count || 1));

  if (options.mode === 'start') {
    for (let k = 0; k < repeat; k++) {
      out.addPage(getBlankDims(0));
      inserted++;
    }
    copied.forEach((p) => out.addPage(p));
  } else if (options.mode === 'end') {
    copied.forEach((p) => out.addPage(p));
    for (let k = 0; k < repeat; k++) {
      out.addPage(getBlankDims(copied.length - 1));
      inserted++;
    }
  } else if (options.mode === 'pad-even') {
    copied.forEach((p) => out.addPage(p));
    if (total % 2 !== 0) {
      out.addPage(getBlankDims(copied.length - 1));
      inserted++;
    }
  } else if (options.mode === 'after-every') {
    copied.forEach((p, idx) => {
      out.addPage(p);
      out.addPage(getBlankDims(idx));
      inserted++;
    });
  } else if (options.mode === 'custom') {
    const positions = new Set(
      options.customPositions
        .split(',')
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => !Number.isNaN(n) && n >= 0 && n <= total)
    );
    if (positions.has(0)) {
      out.addPage(getBlankDims(0));
      inserted++;
    }
    copied.forEach((p, idx) => {
      out.addPage(p);
      if (positions.has(idx + 1)) {
        out.addPage(getBlankDims(idx));
        inserted++;
      }
    });
  }

  onProgress?.(85);
  const outBytes = await out.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_with_blanks.pdf`,
    originalSize: file.size,
    summary: `Inserted ${inserted} blank page(s) (${out.getPageCount()} pages total).`
  };
}

// ---------------------------------------------------------------------------
// 9. Change Page Background Color (Cream / Sepia / Mint / Dark Slate / Custom)
// ---------------------------------------------------------------------------

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) || 255,
    parseInt(clean.slice(2, 4), 16) || 255,
    parseInt(clean.slice(4, 6), 16) || 255
  ];
}

export async function changePageBackground(
  file: File,
  options: {
    backgroundColor: string;
    textColor?: string;
    scale: number;
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const outDoc = await PDFDocument.create();
  const [bgR, bgG, bgB] = parseHexColor(options.backgroundColor);
  const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  const isDarkBg = bgLum < 128;
  const [fgR, fgG, fgB] = parseHexColor(options.textColor || (isDarkBg ? '#f4f4f5' : '#18181b'));

  for (let i = 1; i <= pdfJsDoc.numPages; i++) {
    const page = await pdfJsDoc.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const canvas = await renderPageToCanvas(pdfJsDoc, i, options.scale);
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;

    if (!isDarkBg) {
      // Multiply blend: white paper becomes exact background tint, black text stays crisp black
      for (let p = 0; p < d.length; p += 4) {
        d[p] = Math.round((d[p] * bgR) / 255);
        d[p + 1] = Math.round((d[p + 1] * bgG) / 255);
        d[p + 2] = Math.round((d[p + 2] * bgB) / 255);
      }
    } else {
      // Smooth luminance remapping for dark-mode backgrounds
      for (let p = 0; p < d.length; p += 4) {
        const lum = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255;
        // lum=1 (paper) -> bg, lum=0 (ink) -> fg
        d[p] = Math.round(fgR + (bgR - fgR) * lum);
        d[p + 1] = Math.round(fgG + (bgG - fgG) * lum);
        d[p + 2] = Math.round(fgB + (bgB - fgB) * lum);
      }
    }

    ctx.putImageData(imgData, 0, 0);
    const jpegBytes = await fetch(canvas.toDataURL('image/jpeg', 0.9)).then((r) => r.arrayBuffer());
    const img = await outDoc.embedJpg(jpegBytes);
    const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
    outPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
    onProgress?.(Math.round((i / pdfJsDoc.numPages) * 90));
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_recolored.pdf`,
    originalSize: file.size,
    summary: `Applied ${options.backgroundColor} page background across ${pdfJsDoc.numPages} page(s).`
  };
}

// ---------------------------------------------------------------------------
// 10. Links & Attachments Inspector, Extractor, and Link Stripper
// ---------------------------------------------------------------------------

export interface ExtractedPdfLink {
  pageNumber: number;
  url: string;
}

export interface ExtractedPdfAttachment {
  filename: string;
  size: number;
  content: Uint8Array;
}

export async function inspectLinksAndAttachments(file: File): Promise<{
  links: ExtractedPdfLink[];
  attachments: ExtractedPdfAttachment[];
}> {
  const bytes = await file.arrayBuffer();
  const pdfDoc = await loadPdfJsDocument(bytes);
  const links: ExtractedPdfLink[] = [];

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const annots = await page.getAnnotations();
    for (const ann of annots) {
      const url = ann.url || ann.unsafeUrl;
      if (typeof url === 'string' && url.trim()) {
        links.push({ pageNumber: i, url: url.trim() });
      }
    }
  }

  const attachments: ExtractedPdfAttachment[] = [];
  try {
    const rawAtt = await pdfDoc.getAttachments();
    if (rawAtt && typeof rawAtt === 'object') {
      for (const [key, val] of Object.entries(rawAtt)) {
        const entry = val as { filename?: string; content?: Uint8Array };
        if (entry?.content) {
          attachments.push({
            filename: entry.filename || key,
            size: entry.content.byteLength,
            content: entry.content
          });
        }
      }
    }
  } catch {
    // Ignore PDFs without attachment trees
  }

  return { links, attachments };
}

export async function exportLinksOrAttachments(
  file: File,
  action: 'export-links-csv' | 'strip-links' | 'export-attachments',
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const baseName = stripExtension(file.name);

  if (action === 'strip-links') {
    const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
    let removed = 0;
    const pages = doc.getPages();
    pages.forEach((page, idx) => {
      const annots = page.node.Annots();
      if (annots) {
        const keep: unknown[] = [];
        for (let a = 0; a < annots.size(); a++) {
          const item = annots.get(a);
          const dict = doc.context.lookupMaybe(item, PDFDict);
          const subtype = dict?.get(PDFName.of('Subtype'))?.toString() || '';
          if (subtype === '/Link') {
            removed++;
            continue;
          }
          keep.push(item);
        }
        if (keep.length !== annots.size()) {
          if (keep.length === 0) page.node.delete(PDFName.of('Annots'));
          else {
            const nextArr = PDFArray.withContext(doc.context);
            keep.forEach((it) => nextArr.push(it as PDFRef));
            page.node.set(PDFName.of('Annots'), nextArr);
          }
        }
      }
      onProgress?.(Math.round(((idx + 1) / pages.length) * 90));
    });
    const outBytes = await doc.save({ useObjectStreams: true });
    onProgress?.(100);
    return {
      blob: new Blob([outBytes], { type: 'application/pdf' }),
      filename: `${baseName}_no_links.pdf`,
      originalSize: file.size,
      summary: `Removed ${removed} clickable hyperlink(s) from the PDF.`
    };
  }

  const { links, attachments } = await inspectLinksAndAttachments(file);
  onProgress?.(70);

  if (action === 'export-attachments') {
    if (attachments.length === 0) {
      throw new Error('No embedded file attachments found in this PDF.');
    }
    const zip = new JSZip();
    for (const att of attachments) {
      zip.file(att.filename, att.content);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    onProgress?.(100);
    return {
      blob: zipBlob,
      filename: `${baseName}_attachments.zip`,
      originalSize: file.size,
      summary: `Extracted ${attachments.length} embedded attachment(s) into a ZIP archive.`
    };
  }

  if (links.length === 0) {
    throw new Error('No clickable hyperlinks were found in this PDF.');
  }
  const csv = [
    'Page,URL',
    ...links.map((l) => `${l.pageNumber},"${l.url.replace(/"/g, '""')}"`)
  ].join('\r\n');
  onProgress?.(100);
  return {
    blob: new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
    filename: `${baseName}_links.csv`,
    originalSize: file.size,
    summary: `Extracted ${links.length} clickable link(s) to CSV.`,
    previewText: csv
  };
}

// ---------------------------------------------------------------------------
// 11. QR Code & Rubber Stamps (Stamp QR codes or APPROVED/PAID/DRAFT badges)
// ---------------------------------------------------------------------------

export async function generateQrDataUrl(payload: string, darkColor = '#18181b'): Promise<string> {
  if (!payload.trim()) throw new Error('Enter text or a URL to encode in the QR code.');
  return await QRCode.toDataURL(payload.trim(), {
    width: 360,
    margin: 2,
    color: { dark: darkColor, light: '#ffffff' }
  });
}

export function generateRubberStampDataUrl(
  text: string,
  colorHex = '#dc2626',
  includeDate = true
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 520;
  canvas.height = includeDate ? 180 : 140;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = colorHex;
  ctx.fillStyle = colorHex;

  // Outer & inner classic stamp border
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.lineWidth = 2.5;
  ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);

  const label = (text.trim() || 'APPROVED').toUpperCase();
  const fontSize = label.length > 14 ? 36 : label.length > 10 ? 44 : 54;
  ctx.font = `800 ${fontSize}px Inter, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width / 2, includeDate ? 76 : canvas.height / 2);

  if (includeDate) {
    const today = new Date().toISOString().slice(0, 10);
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillText(today, canvas.width / 2, 128);
  }

  return canvas.toDataURL('image/png');
}

export interface StampOverlayItem {
  id: string;
  pageIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
  imageDataUrl: string;
  rotation?: number;
}

export async function applyStampsToPdf(
  file: File,
  stamps: StampOverlayItem[],
  applyToAllPages = false,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (stamps.length === 0) {
    throw new Error('Click on the page to place at least one QR code or stamp.');
  }
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();

  for (let i = 0; i < stamps.length; i++) {
    const st = stamps[i];
    const imgBytes = await fetch(st.imageDataUrl).then((r) => r.arrayBuffer());
    const embedded = await doc.embedPng(imgBytes);
    const targetIndices = applyToAllPages ? pages.map((_, idx) => idx) : [st.pageIndex];

    for (const pIdx of targetIndices) {
      const page = pages[pIdx];
      if (!page) continue;
      const { width, height } = page.getSize();
      const sw = st.w * width;
      const sh = st.h * height;
      page.drawImage(embedded, {
        x: st.x * width,
        y: height - st.y * height - sh,
        width: sw,
        height: sh,
        rotate: st.rotation ? degrees(st.rotation) : undefined
      });
    }
    onProgress?.(Math.round(((i + 1) / stamps.length) * 90));
  }

  const outBytes = await doc.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_stamped.pdf`,
    originalSize: file.size,
    summary: `Applied ${stamps.length} QR/stamp overlay(s)${applyToAllPages ? ` across all ${pages.length} pages` : ''}.`
  };
}
