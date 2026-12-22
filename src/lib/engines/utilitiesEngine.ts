import { PDFDocument, PDFName, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib';
import JSZip from 'jszip';
import { ProcessedOutput } from '../../types/tools';
import {
  extractStructuredText,
  formatBytes,
  loadPdfJsDocument,
  pdfjsLib,
  renderPageToCanvas,
  stripExtension
} from '../pdfjs';
import { hexToRgb } from './editEngine';

// ---------------------------------------------------------------------------
// 1. Metadata Inspector, Editor & Stripper (also powers PDF Inspector drawer)
// ---------------------------------------------------------------------------

export interface PdfMetadataFields {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export interface PdfDocumentInspection extends PdfMetadataFields {
  pageCount: number;
  fileSize: number;
  creationDate: string;
  modificationDate: string;
  hasXmp: boolean;
  isEncrypted: boolean;
  formFieldCount: number;
  pageDimensions: { width: number; height: number }[];
}

export async function inspectPdfDocument(file: File): Promise<PdfDocumentInspection> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });

  const creationDate = doc.getCreationDate();
  const modDate = doc.getModificationDate();
  const hasXmp = doc.catalog.has(PDFName.of('Metadata'));
  let formFieldCount = 0;
  try {
    formFieldCount = doc.getForm().getFields().length;
  } catch {
    formFieldCount = 0;
  }

  const pageDimensions = doc.getPages().map((p) => {
    const { width, height } = p.getSize();
    return { width: Math.round(width), height: Math.round(height) };
  });

  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    pageCount: doc.getPageCount(),
    fileSize: file.size,
    creationDate: creationDate ? creationDate.toISOString() : '',
    modificationDate: modDate ? modDate.toISOString() : '',
    hasXmp,
    isEncrypted: doc.isEncrypted,
    formFieldCount,
    pageDimensions
  };
}

export async function updatePdfMetadata(
  file: File,
  mode: 'edit' | 'strip',
  fields: PdfMetadataFields,
  removeXmp: boolean,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  onProgress?.(35);

  if (mode === 'strip') {
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setCreator('');
    doc.setProducer('');
    doc.setCreationDate(new Date(0));
    doc.setModificationDate(new Date(0));
    doc.catalog.delete(PDFName.of('Metadata'));
    // Remove Info dictionary reference from trailer if present for thorough sanitization
    try {
      doc.context.trailerInfo.Info = undefined;
    } catch {
      // fallback already cleared individual fields
    }
  } else {
    doc.setTitle(fields.title);
    doc.setAuthor(fields.author);
    doc.setSubject(fields.subject);
    const kwList = fields.keywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    doc.setKeywords(kwList);
    doc.setCreator(fields.creator);
    doc.setProducer(fields.producer);
    doc.setModificationDate(new Date());
    if (removeXmp) {
      doc.catalog.delete(PDFName.of('Metadata'));
    }
  }

  onProgress?.(80);
  const outBytes = await doc.save({ useObjectStreams: true });
  onProgress?.(100);

  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_${mode === 'strip' ? 'sanitized' : 'metadata'}.pdf`,
    originalSize: file.size,
    summary:
      mode === 'strip'
        ? `Stripped all document metadata and XMP streams (${doc.getPageCount()} pages).`
        : `Updated PDF metadata fields${removeXmp ? ' and removed XMP stream' : ''}.`
  };
}

// ---------------------------------------------------------------------------
// 2. Flatten PDF (AcroForms + optional full visual rasterization lock-down)
// ---------------------------------------------------------------------------

export async function flattenPdf(
  file: File,
  mode: 'forms' | 'full',
  dpiScale = 2,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const baseName = stripExtension(file.name);

  if (mode === 'forms') {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    onProgress?.(40);
    let fieldCount = 0;
    try {
      const form = doc.getForm();
      fieldCount = form.getFields().length;
      if (fieldCount > 0) {
        form.flatten();
      }
    } catch {
      // No interactive AcroForm present; proceed with clean save
    }
    const outBytes = await doc.save({ useObjectStreams: true });
    onProgress?.(100);
    return {
      blob: new Blob([outBytes], { type: 'application/pdf' }),
      filename: `${baseName}_flattened.pdf`,
      originalSize: file.size,
      summary:
        fieldCount > 0
          ? `Flattened ${fieldCount} interactive form field(s) while keeping crisp vector text.`
          : 'No interactive AcroForm fields found; saved clean flattened copy.'
    };
  }

  // Full visual flatten: rasterizes annotations, comments, signatures, forms, and layers permanently
  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const outDoc = await PDFDocument.create();

  for (let i = 1; i <= pdfJsDoc.numPages; i++) {
    const page = await pdfJsDoc.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const canvas = await renderPageToCanvas(pdfJsDoc, i, dpiScale);
    const jpegBytes = await fetch(canvas.toDataURL('image/jpeg', 0.92)).then((r) => r.arrayBuffer());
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

  const outBytes = await outDoc.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${baseName}_flattened.pdf`,
    originalSize: file.size,
    summary: `Permanently flattened all layers, forms, and annotations across ${pdfJsDoc.numPages} page(s).`
  };
}

// ---------------------------------------------------------------------------
// 3. Extract Embedded Images from PDF
// ---------------------------------------------------------------------------

interface PdfJsImageObject {
  width: number;
  height: number;
  data?: Uint8ClampedArray | Uint8Array;
  kind?: number;
  bitmap?: ImageBitmap;
}

function imageObjectToBlob(imgObj: PdfJsImageObject, format: 'png' | 'jpeg'): Promise<Blob | null> {
  return new Promise((resolve) => {
    const { width, height } = imgObj;
    if (!width || !height) return resolve(null);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return resolve(null);

    if (imgObj.bitmap) {
      ctx.drawImage(imgObj.bitmap, 0, 0, width, height);
    } else if (imgObj.data) {
      const imageData = ctx.createImageData(width, height);
      const src = imgObj.data;
      const dst = imageData.data;
      const totalPixels = width * height;

      if (src.length === totalPixels * 4) {
        dst.set(src);
      } else if (src.length === totalPixels * 3) {
        for (let p = 0, s = 0, d = 0; p < totalPixels; p++, s += 3, d += 4) {
          dst[d] = src[s];
          dst[d + 1] = src[s + 1];
          dst[d + 2] = src[s + 2];
          dst[d + 3] = 255;
        }
      } else if (src.length === totalPixels) {
        for (let p = 0, d = 0; p < totalPixels; p++, d += 4) {
          const v = src[p];
          dst[d] = v;
          dst[d + 1] = v;
          dst[d + 2] = v;
          dst[d + 3] = 255;
        }
      } else if (src.length === Math.ceil(width / 8) * height) {
        // 1-bit monochrome mask
        const rowBytes = Math.ceil(width / 8);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const byte = src[y * rowBytes + (x >> 3)];
            const bit = (byte >> (7 - (x & 7))) & 1;
            const v = bit ? 255 : 0;
            const d = (y * width + x) * 4;
            dst[d] = v;
            dst[d + 1] = v;
            dst[d + 2] = v;
            dst[d + 3] = 255;
          }
        }
      } else {
        return resolve(null);
      }
      ctx.putImageData(imageData, 0, 0);
    } else {
      return resolve(null);
    }

    canvas.toBlob((blob) => resolve(blob), format === 'png' ? 'image/png' : 'image/jpeg', 0.92);
  });
}

export async function extractImagesFromPdf(
  file: File,
  format: 'png' | 'jpeg' = 'png',
  minDimension = 24,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const pdfDoc = await loadPdfJsDocument(bytes);
  const zip = new JSZip();
  const seenNames = new Set<string>();
  const ext = format === 'png' ? 'png' : 'jpg';
  const baseName = stripExtension(file.name);
  let extractedCount = 0;

  const OPS = pdfjsLib.OPS;
  const imageOps = new Set<number>(
    [
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintImageXObjectRepeat
    ].filter((v): v is number => typeof v === 'number')
  );

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    // Render into a tiny offscreen canvas first to ensure pdf.js resolves all page image objects
    const vp = page.getViewport({ scale: 0.25 });
    const dummy = document.createElement('canvas');
    dummy.width = Math.max(1, Math.ceil(vp.width));
    dummy.height = Math.max(1, Math.ceil(vp.height));
    const ctx = dummy.getContext('2d');
    if (ctx) {
      await page.render({ canvasContext: ctx, viewport: vp, canvas: dummy }).promise;
    }

    const opList = await page.getOperatorList();
    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      if (!imageOps.has(fn)) continue;
      const arg = opList.argsArray[i]?.[0];

      let imgObj: PdfJsImageObject | null = null;
      if (typeof arg === 'string') {
        if (seenNames.has(arg)) continue;
        seenNames.add(arg);
        try {
          if (arg.startsWith('g_')) {
            imgObj = page.commonObjs.get(arg) as PdfJsImageObject;
          } else {
            imgObj = await new Promise<PdfJsImageObject | null>((res) => {
              try {
                page.objs.get(arg, (obj: unknown) => res((obj as PdfJsImageObject) || null));
              } catch {
                res(null);
              }
            });
          }
        } catch {
          imgObj = null;
        }
      } else if (arg && typeof arg === 'object' && 'width' in arg && 'height' in arg) {
        imgObj = arg as PdfJsImageObject;
      }

      if (!imgObj || imgObj.width < minDimension || imgObj.height < minDimension) continue;
      const blob = await imageObjectToBlob(imgObj, format);
      if (blob) {
        extractedCount++;
        const buf = await blob.arrayBuffer();
        zip.file(
          `${baseName}_p${String(p).padStart(2, '0')}_img${String(extractedCount).padStart(3, '0')}.${ext}`,
          buf
        );
      }
    }
    onProgress?.(Math.round((p / pdfDoc.numPages) * 90));
  }

  if (extractedCount === 0) {
    throw new Error(
      'No embedded raster images found in this PDF (pages may be pure vector/text or smaller than the minimum size filter).'
    );
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  onProgress?.(100);
  return {
    blob: zipBlob,
    filename: `${baseName}_images.zip`,
    originalSize: file.size,
    summary: `Extracted ${extractedCount} embedded image(s) as ${ext.toUpperCase()} inside a ZIP archive.`
  };
}

// ---------------------------------------------------------------------------
// 4. N-Up (Multiple Pages per Sheet)
// ---------------------------------------------------------------------------

export type SheetSizeOption = 'a4' | 'letter' | 'legal' | 'a3' | 'a5';

const SHEET_DIMENSIONS_PT: Record<SheetSizeOption, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
  a3: [841.89, 1190.55],
  a5: [419.53, 595.28]
};

export async function nupPdf(
  file: File,
  options: {
    pagesPerSheet: 2 | 4 | 6 | 9;
    sheetSize: 'a4' | 'letter';
    orientation: 'auto' | 'portrait' | 'landscape';
    marginPt: number;
    drawBorders: boolean;
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const srcPages = src.getPages();
  const embedded = await out.embedPages(srcPages);

  const [baseW, baseH] = SHEET_DIMENSIONS_PT[options.sheetSize];
  const isLandscape =
    options.orientation === 'landscape' ||
    (options.orientation === 'auto' && (options.pagesPerSheet === 2 || options.pagesPerSheet === 6));
  const sheetW = isLandscape ? baseH : baseW;
  const sheetH = isLandscape ? baseW : baseH;

  let cols = 2;
  let rows = 1;
  if (options.pagesPerSheet === 2) {
    cols = isLandscape ? 2 : 1;
    rows = isLandscape ? 1 : 2;
  } else if (options.pagesPerSheet === 4) {
    cols = 2;
    rows = 2;
  } else if (options.pagesPerSheet === 6) {
    cols = isLandscape ? 3 : 2;
    rows = isLandscape ? 2 : 3;
  } else if (options.pagesPerSheet === 9) {
    cols = 3;
    rows = 3;
  }

  const margin = options.marginPt;
  const gap = Math.max(8, margin * 0.5);
  const cellW = (sheetW - margin * 2 - gap * (cols - 1)) / cols;
  const cellH = (sheetH - margin * 2 - gap * (rows - 1)) / rows;
  const totalSheets = Math.ceil(embedded.length / options.pagesPerSheet);

  for (let s = 0; s < totalSheets; s++) {
    const sheet = out.addPage([sheetW, sheetH]);
    for (let slot = 0; slot < options.pagesPerSheet; slot++) {
      const pageIdx = s * options.pagesPerSheet + slot;
      if (pageIdx >= embedded.length) break;
      const emb = embedded[pageIdx];
      const col = slot % cols;
      const row = Math.floor(slot / cols);

      const cellX = margin + col * (cellW + gap);
      const cellY = sheetH - margin - (row + 1) * cellH - row * gap;

      const scale = Math.min(cellW / emb.width, cellH / emb.height);
      const drawW = emb.width * scale;
      const drawH = emb.height * scale;
      const drawX = cellX + (cellW - drawW) / 2;
      const drawY = cellY + (cellH - drawH) / 2;

      sheet.drawPage(emb, { x: drawX, y: drawY, width: drawW, height: drawH });
      if (options.drawBorders) {
        sheet.drawRectangle({
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
          borderColor: rgb(0.75, 0.75, 0.78),
          borderWidth: 0.75
        });
      }
    }
    onProgress?.(Math.round(((s + 1) / totalSheets) * 90));
  }

  const outBytes = await out.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_${options.pagesPerSheet}up.pdf`,
    originalSize: file.size,
    summary: `Imposed ${embedded.length} page(s) into ${totalSheets} ${options.pagesPerSheet}-up sheet(s).`
  };
}

// ---------------------------------------------------------------------------
// 5. Booklet Maker (Saddle-stitch 2-up duplex imposition)
// ---------------------------------------------------------------------------

export async function bookletPdf(
  file: File,
  options: {
    sheetSize: 'a4' | 'letter';
    binding: 'left' | 'right';
    drawFoldLine: boolean;
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const srcPages = src.getPages();
  const embedded = await out.embedPages(srcPages);

  const count = embedded.length;
  const padded = Math.ceil(count / 4) * 4;
  const [baseW, baseH] = SHEET_DIMENSIONS_PT[options.sheetSize];
  const sheetW = baseH; // Landscape sheet
  const sheetH = baseW;
  const halfW = sheetW / 2;
  const margin = 12;

  const drawHalf = (
    sheet: ReturnType<PDFDocument['addPage']>,
    oneBasedPage: number,
    isRightHalf: boolean
  ) => {
    const idx = oneBasedPage - 1;
    if (idx < 0 || idx >= embedded.length) return;
    const emb = embedded[idx];
    const maxW = halfW - margin * 2;
    const maxH = sheetH - margin * 2;
    const scale = Math.min(maxW / emb.width, maxH / emb.height);
    const drawW = emb.width * scale;
    const drawH = emb.height * scale;
    const baseX = isRightHalf ? halfW : 0;
    sheet.drawPage(emb, {
      x: baseX + (halfW - drawW) / 2,
      y: (sheetH - drawH) / 2,
      width: drawW,
      height: drawH
    });
  };

  const pairs = padded / 4;
  for (let k = 0; k < pairs; k++) {
    // Front side: [padded - 2k, 2k + 1]
    const front = out.addPage([sheetW, sheetH]);
    const frontLeft = options.binding === 'left' ? padded - 2 * k : 2 * k + 1;
    const frontRight = options.binding === 'left' ? 2 * k + 1 : padded - 2 * k;
    drawHalf(front, frontLeft, false);
    drawHalf(front, frontRight, true);

    // Back side: [2k + 2, padded - 2k - 1]
    const back = out.addPage([sheetW, sheetH]);
    const backLeft = options.binding === 'left' ? 2 * k + 2 : padded - 2 * k - 1;
    const backRight = options.binding === 'left' ? padded - 2 * k - 1 : 2 * k + 2;
    drawHalf(back, backLeft, false);
    drawHalf(back, backRight, true);

    if (options.drawFoldLine) {
      for (const s of [front, back]) {
        s.drawLine({
          start: { x: halfW, y: 8 },
          end: { x: halfW, y: sheetH - 8 },
          thickness: 0.5,
          color: rgb(0.78, 0.78, 0.82),
          dashArray: [4, 4]
        });
      }
    }
    onProgress?.(Math.round(((k + 1) / pairs) * 90));
  }

  const outBytes = await out.save({ useObjectStreams: true });
  onProgress?.(100);
  const blanksAdded = padded - count;
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_booklet.pdf`,
    originalSize: file.size,
    summary: `Created ${pairs * 2}-side duplex booklet (${pairs} folded sheet(s)${blanksAdded > 0 ? `, padded with ${blanksAdded} blank page(s)` : ''}). Print double-sided, flip on short edge.`
  };
}

// ---------------------------------------------------------------------------
// 6. Resize / Standardize Page Size
// ---------------------------------------------------------------------------

export async function resizePagesPdf(
  file: File,
  options: {
    targetSize: SheetSizeOption | 'custom';
    customWidthMm: number;
    customHeightMm: number;
    orientation: 'auto' | 'portrait' | 'landscape';
    fitMode: 'contain' | 'cover' | 'stretch';
    marginPt: number;
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const embedded = await out.embedPages(src.getPages());

  const mmToPt = (mm: number) => Math.max(72, (mm * 72) / 25.4);
  const [rawW, rawH] =
    options.targetSize === 'custom'
      ? [mmToPt(options.customWidthMm), mmToPt(options.customHeightMm)]
      : SHEET_DIMENSIONS_PT[options.targetSize];

  const shortSide = Math.min(rawW, rawH);
  const longSide = Math.max(rawW, rawH);

  for (let i = 0; i < embedded.length; i++) {
    const emb = embedded[i];
    const srcIsLandscape = emb.width > emb.height;
    const isLandscape =
      options.orientation === 'landscape' ||
      (options.orientation === 'auto' && srcIsLandscape);

    const targetW = isLandscape ? longSide : shortSide;
    const targetH = isLandscape ? shortSide : longSide;
    const page = out.addPage([targetW, targetH]);

    const availW = Math.max(10, targetW - options.marginPt * 2);
    const availH = Math.max(10, targetH - options.marginPt * 2);

    let drawW = availW;
    let drawH = availH;
    if (options.fitMode === 'contain') {
      const scale = Math.min(availW / emb.width, availH / emb.height);
      drawW = emb.width * scale;
      drawH = emb.height * scale;
    } else if (options.fitMode === 'cover') {
      const scale = Math.max(availW / emb.width, availH / emb.height);
      drawW = emb.width * scale;
      drawH = emb.height * scale;
    }

    page.drawPage(emb, {
      x: (targetW - drawW) / 2,
      y: (targetH - drawH) / 2,
      width: drawW,
      height: drawH
    });
    onProgress?.(Math.round(((i + 1) / embedded.length) * 90));
  }

  const outBytes = await out.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_resized.pdf`,
    originalSize: file.size,
    summary: `Standardized ${embedded.length} page(s) to ${options.targetSize.toUpperCase()} (${options.fitMode}).`
  };
}

// ---------------------------------------------------------------------------
// 7. Grayscale / Dark-Mode Invert / High-Contrast PDF
// ---------------------------------------------------------------------------

export type ColorTransformMode = 'grayscale' | 'invert' | 'high-contrast';

export async function transformPdfColors(
  file: File,
  mode: ColorTransformMode,
  scale = 1.75,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const outDoc = await PDFDocument.create();

  for (let i = 1; i <= pdfJsDoc.numPages; i++) {
    const page = await pdfJsDoc.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const canvas = await renderPageToCanvas(pdfJsDoc, i, scale);
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;

    if (mode === 'grayscale') {
      for (let p = 0; p < d.length; p += 4) {
        const lum = Math.round(0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]);
        d[p] = lum;
        d[p + 1] = lum;
        d[p + 2] = lum;
      }
    } else if (mode === 'invert') {
      for (let p = 0; p < d.length; p += 4) {
        d[p] = 255 - d[p];
        d[p + 1] = 255 - d[p + 1];
        d[p + 2] = 255 - d[p + 2];
      }
    } else if (mode === 'high-contrast') {
      for (let p = 0; p < d.length; p += 4) {
        const lum = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
        const v = lum > 175 ? 255 : lum < 90 ? 0 : Math.round(((lum - 90) / 85) * 255);
        d[p] = v;
        d[p + 1] = v;
        d[p + 2] = v;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    const jpegBytes = await fetch(canvas.toDataURL('image/jpeg', 0.88)).then((r) => r.arrayBuffer());
    const img = await outDoc.embedJpg(jpegBytes);
    const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
    outPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
    onProgress?.(Math.round((i / pdfJsDoc.numPages) * 90));
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  onProgress?.(100);
  const label = mode === 'grayscale' ? 'grayscale' : mode === 'invert' ? 'inverted dark mode' : 'high-contrast B&W';
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_${mode}.pdf`,
    originalSize: file.size,
    summary: `Converted ${pdfJsDoc.numPages} page(s) to ${label}.`
  };
}

// ---------------------------------------------------------------------------
// 8. Header & Footer
// ---------------------------------------------------------------------------

export interface HeaderFooterOptions {
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  footerLeft: string;
  footerCenter: string;
  footerRight: string;
  fontSize: number;
  margin: number;
  color: string;
  skipFirst: boolean;
  dividerLine: boolean;
}

export async function addHeaderFooter(
  file: File,
  options: HeaderFooterOptions,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const color = hexToRgb(options.color);
  const baseName = stripExtension(file.name);
  const today = new Date().toISOString().slice(0, 10);

  const resolveTokens = (tpl: string, pageNum: number) =>
    tpl
      .replace(/\{page\}/gi, String(pageNum))
      .replace(/\{total\}/gi, String(total))
      .replace(/\{filename\}/gi, baseName)
      .replace(/\{date\}/gi, today);

  const hasHeader = Boolean(options.headerLeft || options.headerCenter || options.headerRight);
  const hasFooter = Boolean(options.footerLeft || options.footerCenter || options.footerRight);

  pages.forEach((page, idx) => {
    if (options.skipFirst && idx === 0) return;
    const pageNum = idx + 1;
    const { width, height } = page.getSize();
    const m = options.margin;
    const sz = options.fontSize;

    const drawAligned = (text: string, align: 'left' | 'center' | 'right', y: number) => {
      if (!text.trim()) return;
      const tw = font.widthOfTextAtSize(text, sz);
      let x = m;
      if (align === 'center') x = (width - tw) / 2;
      else if (align === 'right') x = width - tw - m;
      page.drawText(text, { x, y, size: sz, font, color });
    };

    const headerY = height - m - sz;
    const footerY = m;

    drawAligned(resolveTokens(options.headerLeft, pageNum), 'left', headerY);
    drawAligned(resolveTokens(options.headerCenter, pageNum), 'center', headerY);
    drawAligned(resolveTokens(options.headerRight, pageNum), 'right', headerY);

    drawAligned(resolveTokens(options.footerLeft, pageNum), 'left', footerY);
    drawAligned(resolveTokens(options.footerCenter, pageNum), 'center', footerY);
    drawAligned(resolveTokens(options.footerRight, pageNum), 'right', footerY);

    if (options.dividerLine) {
      if (hasHeader) {
        page.drawLine({
          start: { x: m, y: headerY - 6 },
          end: { x: width - m, y: headerY - 6 },
          thickness: 0.5,
          color: rgb(0.82, 0.82, 0.85)
        });
      }
      if (hasFooter) {
        page.drawLine({
          start: { x: m, y: footerY + sz + 6 },
          end: { x: width - m, y: footerY + sz + 6 },
          thickness: 0.5,
          color: rgb(0.82, 0.82, 0.85)
        });
      }
    }
    onProgress?.(Math.round(((idx + 1) / total) * 90));
  });

  const outBytes = await doc.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${baseName}_header_footer.pdf`,
    originalSize: file.size,
    summary: `Stamped headers and footers across ${options.skipFirst ? Math.max(0, total - 1) : total} page(s).`
  };
}

// ---------------------------------------------------------------------------
// 9. Detect & Remove Blank Pages
// ---------------------------------------------------------------------------

export interface BlankPageScanResult {
  thumbnails: string[];
  inkCoveragePct: number[];
  flaggedIndices: number[];
}

export async function scanBlankPages(
  file: File,
  thresholdPct = 0.5
): Promise<BlankPageScanResult> {
  const buffer = await file.arrayBuffer();
  const pdfDoc = await loadPdfJsDocument(buffer);
  const thumbnails: string[] = [];
  const inkCoveragePct: number[] = [];
  const flaggedIndices: number[] = [];

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const canvas = await renderPageToCanvas(pdfDoc, i, 0.3);
    thumbnails.push(canvas.toDataURL('image/jpeg', 0.72));
    const ctx = canvas.getContext('2d')!;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const totalPixels = canvas.width * canvas.height;
    let darkPixels = 0;

    for (let p = 0; p < data.length; p += 4) {
      const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      if (lum < 244) darkPixels++;
    }

    const pct = Number(((darkPixels / Math.max(1, totalPixels)) * 100).toFixed(2));
    inkCoveragePct.push(pct);
    if (pct <= thresholdPct) {
      flaggedIndices.push(i - 1);
    }
  }

  return { thumbnails, inkCoveragePct, flaggedIndices };
}

export async function removeBlankPagesAuto(
  file: File,
  thresholdPct = 0.5,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(20);
  const scan = await scanBlankPages(file, thresholdPct);
  onProgress?.(60);
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const flaggedSet = new Set(scan.flaggedIndices);
  const keepIndices = src.getPageIndices().filter((idx) => !flaggedSet.has(idx));

  if (keepIndices.length === 0) {
    throw new Error('All pages were detected as blank at this threshold. Lower the threshold and retry.');
  }

  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, keepIndices);
  copied.forEach((p) => out.addPage(p));
  const outBytes = await out.save();
  onProgress?.(100);

  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_no_blanks.pdf`,
    originalSize: file.size,
    summary: `Removed ${flaggedSet.size} blank page(s). ${keepIndices.length} page(s) kept.`
  };
}

// ---------------------------------------------------------------------------
// 10. Reverse Page Order / Alternate & Interleave Two PDFs
// ---------------------------------------------------------------------------

export async function reverseOrInterleavePdf(
  files: File[],
  mode: 'reverse' | 'interleave',
  reverseSecond: boolean,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  if (mode === 'reverse') {
    const file = files[0];
    if (!file) throw new Error('Upload a PDF to reverse.');
    const bytes = await file.arrayBuffer();
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const indices = src.getPageIndices().reverse();
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, indices);
    copied.forEach((p) => out.addPage(p));
    onProgress?.(90);
    const outBytes = await out.save();
    onProgress?.(100);
    return {
      blob: new Blob([outBytes], { type: 'application/pdf' }),
      filename: `${stripExtension(file.name)}_reversed.pdf`,
      originalSize: file.size,
      summary: `Reversed all ${indices.length} page(s).`
    };
  }

  if (files.length < 2) {
    throw new Error('Upload 2 PDFs to interleave (e.g., odd pages first, even pages second).');
  }
  const [fileA, fileB] = files;
  const docA = await PDFDocument.load(await fileA.arrayBuffer(), { ignoreEncryption: true });
  const docB = await PDFDocument.load(await fileB.arrayBuffer(), { ignoreEncryption: true });
  const idxA = docA.getPageIndices();
  const idxB = reverseSecond ? docB.getPageIndices().reverse() : docB.getPageIndices();

  const out = await PDFDocument.create();
  const maxLen = Math.max(idxA.length, idxB.length);

  for (let i = 0; i < maxLen; i++) {
    if (i < idxA.length) {
      const [pA] = await out.copyPages(docA, [idxA[i]]);
      out.addPage(pA);
    }
    if (i < idxB.length) {
      const [pB] = await out.copyPages(docB, [idxB[i]]);
      out.addPage(pB);
    }
    onProgress?.(Math.round(((i + 1) / maxLen) * 90));
  }

  const outBytes = await out.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(fileA.name)}_interleaved.pdf`,
    originalSize: fileA.size + fileB.size,
    summary: `Interleaved ${idxA.length} + ${idxB.length} pages (${out.getPageCount()} pages total${reverseSecond ? ', 2nd file reversed' : ''}).`
  };
}

// ---------------------------------------------------------------------------
// 11. Split PDF by Target File Size (MB)
// ---------------------------------------------------------------------------

export async function splitPdfBySize(
  file: File,
  maxSizeMb: number,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const maxBytes = Math.max(0.1, maxSizeMb) * 1024 * 1024;
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const totalPages = src.getPageCount();
  const baseName = stripExtension(file.name);

  if (file.size <= maxBytes) {
    onProgress?.(100);
    return {
      blob: new Blob([bytes], { type: 'application/pdf' }),
      filename: `${baseName}_part_1.pdf`,
      originalSize: file.size,
      summary: `Original file (${formatBytes(file.size)}) is already under ${maxSizeMb} MB. No splitting needed.`
    };
  }

  const buildChunkBytes = async (indices: number[]) => {
    const chunkDoc = await PDFDocument.create();
    const copied = await chunkDoc.copyPages(src, indices);
    copied.forEach((p) => chunkDoc.addPage(p));
    return await chunkDoc.save({ useObjectStreams: true });
  };

  const zip = new JSZip();
  let partNum = 1;
  let cursor = 0;
  let oversizedSingles = 0;

  // Estimate average bytes per page to jump close to target size faster
  const avgPageBytes = file.size / Math.max(1, totalPages);

  while (cursor < totalPages) {
    let low = 1;
    let high = Math.min(totalPages - cursor, Math.max(2, Math.ceil((maxBytes / Math.max(1, avgPageBytes)) * 2)));

    // Expand high if needed so we don't artificially cap small pages
    while (cursor + high < totalPages) {
      const testBytes = await buildChunkBytes(
        Array.from({ length: high }, (_, k) => cursor + k)
      );
      if (testBytes.byteLength <= maxBytes) {
        low = high;
        high = Math.min(totalPages - cursor, high * 2);
      } else {
        break;
      }
    }

    let bestCount = 1;
    let bestBytes: Uint8Array | null = null;

    // Binary search for max pages that fit under maxBytes
    let lo = low;
    let hi = high;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const candidateIndices = Array.from({ length: mid }, (_, k) => cursor + k);
      const candidateBytes = await buildChunkBytes(candidateIndices);
      if (candidateBytes.byteLength <= maxBytes) {
        bestCount = mid;
        bestBytes = candidateBytes;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (!bestBytes) {
      // Single page alone exceeds target size; emit it as its own part
      bestCount = 1;
      bestBytes = await buildChunkBytes([cursor]);
      oversizedSingles++;
    }

    zip.file(`${baseName}_part_${partNum}.pdf`, bestBytes);
    partNum++;
    cursor += bestCount;
    onProgress?.(Math.round((cursor / totalPages) * 90));
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  onProgress?.(100);
  const parts = partNum - 1;
  return {
    blob: zipBlob,
    filename: `${baseName}_split_${maxSizeMb}MB.zip`,
    originalSize: file.size,
    summary: `Split ${totalPages} pages into ${parts} part(s) targeting <= ${maxSizeMb} MB each${oversizedSingles > 0 ? ` (${oversizedSingles} single page exceeded the limit)` : ''}.`
  };
}

// ---------------------------------------------------------------------------
// 12. PDF to Plain Text / Structured JSON
// ---------------------------------------------------------------------------

export async function pdfToTextOrJson(
  file: File,
  format: 'txt' | 'json',
  includePageSeparators: boolean,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(20);
  const pages = await extractStructuredText(file);
  const baseName = stripExtension(file.name);
  onProgress?.(80);

  if (format === 'json') {
    const payload = {
      filename: file.name,
      pageCount: pages.length,
      extractedAt: new Date().toISOString(),
      pages: pages.map((p) => ({
        pageNumber: p.pageNumber,
        width: Math.round(p.width),
        height: Math.round(p.height),
        text: p.plainText,
        wordCount: p.plainText.trim() ? p.plainText.trim().split(/\s+/).length : 0
      }))
    };
    const jsonText = JSON.stringify(payload, null, 2);
    onProgress?.(100);
    return {
      blob: new Blob([jsonText], { type: 'application/json;charset=utf-8' }),
      filename: `${baseName}.json`,
      originalSize: file.size,
      summary: `Extracted ${pages.length} page(s) to structured JSON.`,
      previewText: jsonText
    };
  }

  const textOut = pages
    .map((p) =>
      includePageSeparators ? `--- Page ${p.pageNumber} ---\n${p.plainText}` : p.plainText
    )
    .join('\n\n');

  onProgress?.(100);
  return {
    blob: new Blob([textOut], { type: 'text/plain;charset=utf-8' }),
    filename: `${baseName}.txt`,
    originalSize: file.size,
    summary: `Extracted plain text from ${pages.length} page(s) (${textOut.length.toLocaleString()} characters).`,
    previewText: textOut
  };
}

// Helper kept exported for WorkflowBuilder custom angle rotation
export async function rotatePdfFixedAngle(file: File, angle: number): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  doc.getPages().forEach((p) => {
    p.setRotation(degrees((p.getRotation().angle + angle + 360) % 360));
  });
  const outBytes = await doc.save();
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_rotated.pdf`,
    originalSize: file.size,
    summary: `Rotated ${doc.getPageCount()} page(s) by ${angle}°.`
  };
}
