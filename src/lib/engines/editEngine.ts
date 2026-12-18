import { PDFDocument, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib';
import { ProcessedOutput } from '../../types/tools';
import { stripExtension } from '../pdfjs';

export function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16) / 255;
  const g = parseInt(clean.substring(2, 4), 16) / 255;
  const b = parseInt(clean.substring(4, 6), 16) / 255;
  return rgb(isNaN(r) ? 0 : r, isNaN(g) ? 0 : g, isNaN(b) ? 0 : b);
}

export async function rotatePdf(
  file: File,
  pageRotations: Record<number, number>,
  globalRotation: number,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();

  pages.forEach((page, idx) => {
    const delta = (pageRotations[idx] ?? 0) + globalRotation;
    if (delta !== 0) {
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + delta + 360) % 360));
    }
    onProgress?.(Math.round(((idx + 1) / pages.length) * 90));
  });

  const outBytes = await doc.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_rotated.pdf`,
    originalSize: file.size,
    summary: `Applied rotation to ${pages.length} page(s).`
  };
}

export type PageNumberPosition =
  | 'bottom-center'
  | 'bottom-right'
  | 'bottom-left'
  | 'top-center'
  | 'top-right'
  | 'top-left';

export type PageNumberFormat = 'number' | 'page-n' | 'n-of-total' | 'page-n-of-total';

export async function addPageNumbers(
  file: File,
  options: {
    position: PageNumberPosition;
    format: PageNumberFormat;
    startNumber: number;
    fontSize: number;
    margin: number;
    color: string;
    skipFirst: boolean;
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const color = hexToRgb(options.color);

  pages.forEach((page, idx) => {
    if (options.skipFirst && idx === 0) return;
    const num = options.startNumber + idx;
    let label = `${num}`;
    if (options.format === 'page-n') label = `Page ${num}`;
    else if (options.format === 'n-of-total') label = `${num} / ${total}`;
    else if (options.format === 'page-n-of-total') label = `Page ${num} of ${total}`;

    const { width, height } = page.getSize();
    const textWidth = font.widthOfTextAtSize(label, options.fontSize);

    let x = (width - textWidth) / 2;
    if (options.position.endsWith('left')) x = options.margin;
    if (options.position.endsWith('right')) x = width - textWidth - options.margin;

    const y = options.position.startsWith('top')
      ? height - options.margin - options.fontSize
      : options.margin;

    page.drawText(label, { x, y, size: options.fontSize, font, color });
    onProgress?.(Math.round(((idx + 1) / total) * 90));
  });

  const outBytes = await doc.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_numbered.pdf`,
    originalSize: file.size,
    summary: `Added page numbers to ${options.skipFirst ? total - 1 : total} page(s).`
  };
}

export async function addWatermark(
  file: File,
  options: {
    mode: 'text' | 'image';
    text: string;
    imageFile?: File | null;
    opacity: number;
    rotation: number;
    fontSize: number;
    color: string;
    mosaic: boolean;
  },
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();

  let embeddedImg: Awaited<ReturnType<typeof doc.embedPng>> | null = null;
  if (options.mode === 'image' && options.imageFile) {
    const imgBytes = await options.imageFile.arrayBuffer();
    if (options.imageFile.type === 'image/png') {
      embeddedImg = await doc.embedPng(imgBytes);
    } else {
      embeddedImg = await doc.embedJpg(imgBytes);
    }
  }

  const color = hexToRgb(options.color);

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();

    if (options.mode === 'image' && embeddedImg) {
      const targetW = Math.min(width * 0.45, embeddedImg.width);
      const scale = targetW / embeddedImg.width;
      const targetH = embeddedImg.height * scale;

      if (options.mosaic) {
        for (let x = 40; x < width; x += targetW + 80) {
          for (let y = 40; y < height; y += targetH + 80) {
            page.drawImage(embeddedImg, {
              x,
              y,
              width: targetW * 0.6,
              height: targetH * 0.6,
              opacity: options.opacity,
              rotate: degrees(options.rotation)
            });
          }
        }
      } else {
        page.drawImage(embeddedImg, {
          x: (width - targetW) / 2,
          y: (height - targetH) / 2,
          width: targetW,
          height: targetH,
          opacity: options.opacity,
          rotate: degrees(options.rotation)
        });
      }
    } else {
      const text = options.text || 'CONFIDENTIAL';
      const tw = font.widthOfTextAtSize(text, options.fontSize);

      if (options.mosaic) {
        const stepX = Math.max(tw + 60, 180);
        const stepY = Math.max(options.fontSize * 3, 140);
        for (let x = 30; x < width; x += stepX) {
          for (let y = 30; y < height; y += stepY) {
            page.drawText(text, {
              x,
              y,
              size: options.fontSize * 0.7,
              font,
              color,
              opacity: options.opacity,
              rotate: degrees(options.rotation)
            });
          }
        }
      } else {
        page.drawText(text, {
          x: (width - tw * Math.cos((options.rotation * Math.PI) / 180)) / 2,
          y: height / 2 - options.fontSize / 2,
          size: options.fontSize,
          font,
          color,
          opacity: options.opacity,
          rotate: degrees(options.rotation)
        });
      }
    }
    onProgress?.(Math.round(((idx + 1) / pages.length) * 90));
  });

  const outBytes = await doc.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_watermarked.pdf`,
    originalSize: file.size,
    summary: `Applied watermark to ${pages.length} page(s).`
  };
}

export async function cropPdf(
  file: File,
  marginsPct: { top: number; right: number; bottom: number; left: number },
  applyToPageIndex: number | 'all',
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();

  pages.forEach((page, idx) => {
    if (applyToPageIndex !== 'all' && idx !== applyToPageIndex) return;
    const { width, height } = page.getSize();
    const left = (marginsPct.left / 100) * width;
    const right = (marginsPct.right / 100) * width;
    const top = (marginsPct.top / 100) * height;
    const bottom = (marginsPct.bottom / 100) * height;
    const newW = Math.max(20, width - left - right);
    const newH = Math.max(20, height - top - bottom);
    page.setCropBox(left, bottom, newW, newH);
    page.setMediaBox(left, bottom, newW, newH);
    onProgress?.(Math.round(((idx + 1) / pages.length) * 90));
  });

  const outBytes = await doc.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_cropped.pdf`,
    originalSize: file.size,
    summary: `Cropped ${applyToPageIndex === 'all' ? `${pages.length} page(s)` : `page ${applyToPageIndex + 1}`}.`
  };
}

export interface CanvasAnnotation {
  id: string;
  pageIndex: number;
  type: 'text' | 'rect' | 'highlight' | 'draw' | 'image';
  // Normalized 0..1 coordinates relative to page width/height
  x: number;
  y: number;
  w?: number;
  h?: number;
  text?: string;
  fontSize?: number;
  color: string;
  points?: { x: number; y: number }[];
  imageDataUrl?: string;
}

export async function applyEditsToPdf(
  file: File,
  annotations: CanvasAnnotation[],
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();

  for (let i = 0; i < annotations.length; i++) {
    const ann = annotations[i];
    const page = pages[ann.pageIndex];
    if (!page) continue;
    const { width, height } = page.getSize();
    const color = hexToRgb(ann.color);

    if (ann.type === 'text' && ann.text) {
      const size = ann.fontSize || 16;
      page.drawText(ann.text, {
        x: ann.x * width,
        y: height - ann.y * height - size,
        size,
        font,
        color
      });
    } else if (ann.type === 'rect' || ann.type === 'highlight') {
      const rw = (ann.w || 0.15) * width;
      const rh = (ann.h || 0.05) * height;
      page.drawRectangle({
        x: ann.x * width,
        y: height - ann.y * height - rh,
        width: rw,
        height: rh,
        color: ann.type === 'highlight' ? color : undefined,
        opacity: ann.type === 'highlight' ? 0.35 : 1,
        borderColor: ann.type === 'rect' ? color : undefined,
        borderWidth: ann.type === 'rect' ? 2 : 0
      });
    } else if (ann.type === 'draw' && ann.points && ann.points.length > 1) {
      for (let p = 1; p < ann.points.length; p++) {
        const prev = ann.points[p - 1];
        const curr = ann.points[p];
        page.drawLine({
          start: { x: prev.x * width, y: height - prev.y * height },
          end: { x: curr.x * width, y: height - curr.y * height },
          thickness: 2,
          color
        });
      }
    } else if (ann.type === 'image' && ann.imageDataUrl) {
      const imgBytes = await fetch(ann.imageDataUrl).then((r) => r.arrayBuffer());
      const embedded = ann.imageDataUrl.includes('image/png')
        ? await doc.embedPng(imgBytes)
        : await doc.embedJpg(imgBytes);
      const iw = (ann.w || 0.25) * width;
      const ih = (ann.h || 0.12) * height;
      page.drawImage(embedded, {
        x: ann.x * width,
        y: height - ann.y * height - ih,
        width: iw,
        height: ih
      });
    }

    onProgress?.(Math.round(((i + 1) / Math.max(1, annotations.length)) * 90));
  }

  const outBytes = await doc.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_edited.pdf`,
    originalSize: file.size,
    summary: `Saved PDF with ${annotations.length} edit(s) applied.`
  };
}

export interface DetectedFormField {
  name: string;
  type: 'text' | 'checkbox' | 'dropdown' | 'radio' | 'other';
  value: string | boolean;
  options?: string[];
}

export interface NewFormFieldSpec {
  id: string;
  name: string;
  type: 'text' | 'checkbox';
  pageIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export async function inspectPdfForms(file: File): Promise<DetectedFormField[]> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const fields = form.getFields();

  return fields.map((f) => {
    const name = f.getName();
    const ctor = f.constructor.name;
    if (ctor.includes('TextField')) {
      const tf = form.getTextField(name);
      return { name, type: 'text', value: tf.getText() || '' };
    }
    if (ctor.includes('CheckBox')) {
      const cb = form.getCheckBox(name);
      return { name, type: 'checkbox', value: cb.isChecked() };
    }
    if (ctor.includes('Dropdown')) {
      const dd = form.getDropdown(name);
      return { name, type: 'dropdown', value: dd.getSelected()[0] || '', options: dd.getOptions() };
    }
    if (ctor.includes('RadioGroup')) {
      const rg = form.getRadioGroup(name);
      return { name, type: 'radio', value: rg.getSelected() || '', options: rg.getOptions() };
    }
    return { name, type: 'other', value: '' };
  });
}

export async function savePdfForms(
  file: File,
  existingValues: DetectedFormField[],
  newFields: NewFormFieldSpec[],
  flatten: boolean,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const pages = doc.getPages();

  for (const field of existingValues) {
    try {
      if (field.type === 'text') {
        form.getTextField(field.name).setText(String(field.value));
      } else if (field.type === 'checkbox') {
        const cb = form.getCheckBox(field.name);
        if (field.value) cb.check();
        else cb.uncheck();
      } else if (field.type === 'dropdown' && field.value) {
        form.getDropdown(field.name).select(String(field.value));
      } else if (field.type === 'radio' && field.value) {
        form.getRadioGroup(field.name).select(String(field.value));
      }
    } catch {
      // Ignore incompatible fields
    }
  }

  for (const nf of newFields) {
    const page = pages[nf.pageIndex];
    if (!page) continue;
    const { width, height } = page.getSize();
    const fx = nf.x * width;
    const fw = nf.w * width;
    const fh = nf.h * height;
    const fy = height - nf.y * height - fh;

    if (nf.type === 'text') {
      const tf = form.createTextField(nf.name);
      tf.addToPage(page, { x: fx, y: fy, width: fw, height: fh });
    } else {
      const cb = form.createCheckBox(nf.name);
      cb.addToPage(page, { x: fx, y: fy, width: Math.min(fw, 20), height: Math.min(fh, 20) });
    }
  }

  onProgress?.(60);
  if (flatten) {
    form.flatten();
  }
  const outBytes = await doc.save();
  onProgress?.(100);

  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_form.pdf`,
    originalSize: file.size,
    summary: `Saved PDF form (${existingValues.length} filled, ${newFields.length} new field(s)${flatten ? ', flattened' : ''}).`
  };
}
