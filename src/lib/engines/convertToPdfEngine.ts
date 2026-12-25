import { PDFDocument } from '@cantoo/pdf-lib';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import html2canvas from 'html2canvas';
import { ProcessedOutput } from '../../types/tools';
import { stripExtension } from '../pdfjs';
import { extractLegacyDocToHtml, isZipBuffer } from '../docFormat';

export type PageSizeOption = 'fit' | 'a4' | 'letter';
export type OrientationOption = 'portrait' | 'landscape';

export async function imagesToPdf(
  files: File[],
  pageSize: PageSizeOption,
  orientation: OrientationOption,
  marginPt: number,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const pdfDoc = await PDFDocument.create();
  let totalOriginal = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    totalOriginal += file.size;

    // Normalize any image format (WebP, PNG, JPG) via canvas if needed
    let embedded;
    const rawBytes = await file.arrayBuffer();
    if (file.type === 'image/jpeg' || file.type === 'image/jpg') {
      embedded = await pdfDoc.embedJpg(rawBytes);
    } else if (file.type === 'image/png') {
      embedded = await pdfDoc.embedPng(rawBytes);
    } else {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error(`Failed to decode ${file.name}`));
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d')!.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const pngBytes = await fetch(canvas.toDataURL('image/png')).then((r) => r.arrayBuffer());
      embedded = await pdfDoc.embedPng(pngBytes);
    }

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
    const maxW = pw - marginPt * 2;
    const maxH = ph - marginPt * 2;
    const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;

    page.drawImage(embedded, {
      x: (pw - drawW) / 2,
      y: (ph - drawH) / 2,
      width: drawW,
      height: drawH
    });
    onProgress?.(Math.round(((i + 1) / files.length) * 90));
  }

  const outBytes = await pdfDoc.save();
  onProgress?.(100);
  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: files.length === 1 ? `${stripExtension(files[0].name)}.pdf` : 'images_combined.pdf',
    originalSize: totalOriginal,
    summary: `Converted ${files.length} image(s) into a ${pdfDoc.getPageCount()}-page PDF.`
  };
}

export async function renderHtmlContainerToPdf(htmlContent: string, filename: string, originalSize?: number): Promise<ProcessedOutput> {
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.style.width = '794px';
  container.style.padding = '48px';
  container.style.background = '#ffffff';
  container.style.color = '#111827';
  container.style.fontFamily = 'Inter, Arial, sans-serif';
  container.style.fontSize = '14px';
  container.style.lineHeight = '1.6';
  container.innerHTML = htmlContent;
  document.body.appendChild(container);

  try {
    const canvas = await html2canvas(container, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff'
    });

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const imgW = pageW;
    const imgH = (canvas.height * imgW) / canvas.width;

    let heightLeft = imgH;
    let position = 0;
    const imgData = canvas.toDataURL('image/jpeg', 0.92);

    pdf.addImage(imgData, 'JPEG', 0, position, imgW, imgH);
    heightLeft -= pageH;

    while (heightLeft > 10) {
      position -= pageH;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, position, imgW, imgH);
      heightLeft -= pageH;
    }

    const blob = pdf.output('blob');
    return {
      blob,
      filename,
      originalSize,
      summary: `Converted to PDF (${pdf.getNumberOfPages()} page(s)).`
    };
  } finally {
    document.body.removeChild(container);
  }
}

export async function wordToPdf(
  file: File,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(20);
  const buffer = await file.arrayBuffer();
  let html: string;
  if (isZipBuffer(buffer)) {
    const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
    html = result.value;
  } else {
    html = extractLegacyDocToHtml(buffer);
  }
  onProgress?.(60);
  const styledHtml = `
    <style>
      h1 { font-size: 24px; font-weight: 700; margin: 0 0 12px; }
      h2 { font-size: 19px; font-weight: 600; margin: 18px 0 8px; }
      h3 { font-size: 16px; font-weight: 600; margin: 14px 0 6px; }
      p { margin: 0 0 10px; }
      ul, ol { margin: 0 0 10px 22px; }
      table { width: 100%; border-collapse: collapse; margin: 12px 0; }
      td, th { border: 1px solid #d4d4d8; padding: 6px 8px; text-align: left; }
      img { max-width: 100%; height: auto; }
    </style>
    ${html}
  `;
  const result = await renderHtmlContainerToPdf(styledHtml, `${stripExtension(file.name)}.pdf`, file.size);
  onProgress?.(100);
  return result;
}

export async function powerpointToPdf(
  file: File,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/)?.[1] || '0', 10);
      return na - nb;
    });

  if (slideFiles.length === 0) {
    throw new Error('No slides found in this PowerPoint file.');
  }

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [960, 540] });
  const parser = new DOMParser();

  for (let i = 0; i < slideFiles.length; i++) {
    if (i > 0) pdf.addPage([960, 540], 'landscape');
    const xmlStr = await zip.files[slideFiles[i]].async('string');
    const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');
    const paragraphs = Array.from(xmlDoc.getElementsByTagName('a:p'));

    // Clean slide background
    pdf.setFillColor(255, 255, 255);
    pdf.rect(0, 0, 960, 540, 'F');
    pdf.setDrawColor(228, 228, 231);
    pdf.line(48, 495, 912, 495);

    let y = 76;
    let isFirst = true;
    for (const p of paragraphs) {
      const textNodes = Array.from(p.getElementsByTagName('a:t'));
      const line = textNodes.map((n) => n.textContent || '').join('').trim();
      if (!line) continue;

      if (isFirst) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(26);
        pdf.setTextColor(24, 24, 27);
        const wrapped = pdf.splitTextToSize(line, 864);
        pdf.text(wrapped, 48, y);
        y += wrapped.length * 34 + 18;
        isFirst = false;
      } else {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(15);
        pdf.setTextColor(63, 63, 70);
        const wrapped = pdf.splitTextToSize(line, 864);
        if (y + wrapped.length * 22 > 480) break;
        pdf.text(wrapped, 48, y);
        y += wrapped.length * 22 + 8;
      }
    }

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(161, 161, 170);
    pdf.text(`Slide ${i + 1} / ${slideFiles.length}`, 860, 518);
    onProgress?.(Math.round(((i + 1) / slideFiles.length) * 90));
  }

  onProgress?.(100);
  return {
    blob: pdf.output('blob'),
    filename: `${stripExtension(file.name)}.pdf`,
    originalSize: file.size,
    summary: `Converted ${slideFiles.length} presentation slide(s) to PDF.`
  };
}

export async function excelToPdf(
  file: File,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  workbook.SheetNames.forEach((sheetName, idx) => {
    if (idx > 0) pdf.addPage();
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: '' });

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.setTextColor(24, 24, 27);
    pdf.text(sheetName, 40, 42);

    if (rows.length > 0) {
      const head = [rows[0].map((c) => String(c))];
      const body = rows.slice(1).map((r) => r.map((c) => String(c)));
      autoTable(pdf, {
        startY: 56,
        head,
        body,
        styles: { fontSize: 8.5, cellPadding: 4 },
        headStyles: { fillColor: [24, 24, 27], textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: [250, 250, 250] }
      });
    }
    onProgress?.(Math.round(((idx + 1) / workbook.SheetNames.length) * 90));
  });

  onProgress?.(100);
  return {
    blob: pdf.output('blob'),
    filename: `${stripExtension(file.name)}.pdf`,
    originalSize: file.size,
    summary: `Converted ${workbook.SheetNames.length} worksheet(s) to PDF.`
  };
}

export async function htmlToPdf(
  htmlInput: string,
  filename = 'webpage.pdf',
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(30);
  const res = await renderHtmlContainerToPdf(htmlInput, filename);
  onProgress?.(100);
  return res;
}

function escapeHtmlMd(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderInlineMarkdown(line: string): string {
  let out = escapeHtmlMd(line);
  // Inline code
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold + italic
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  // Italic
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/_([^_]+)_/g, '<em>$1</em>');
  // Strikethrough
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  // Links [label](url)
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
    '<a href="$2" style="color:#e11d48;text-decoration:underline;">$1</a>'
  );
  return out;
}

export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCode = false;
  let codeLines: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      html.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      html.push('</ol>');
      inOl = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];

    if (raw.trim().startsWith('```')) {
      closeLists();
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        html.push(`<pre><code>${escapeHtmlMd(codeLines.join('\n'))}</code></pre>`);
        inCode = false;
      }
      continue;
    }

    if (inCode) {
      codeLines.push(raw);
      continue;
    }

    const trimmed = raw.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }

    // Markdown table detection
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      closeLists();
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = splitRow(trimmed);
      i++; // skip separator line
      const rows: string[][] = [];
      while (i + 1 < lines.length && lines[i + 1].trim().includes('|')) {
        i++;
        rows.push(splitRow(lines[i]));
      }
      html.push(
        `<table><thead><tr>${headers.map((h) => `<th>${renderInlineMarkdown(h)}</th>`).join('')}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${renderInlineMarkdown(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      closeLists();
      html.push('<hr />');
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      closeLists();
      const level = headingMatch[1].length;
      html.push(`<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      closeLists();
      html.push(`<blockquote>${renderInlineMarkdown(trimmed.slice(2))}</blockquote>`);
      continue;
    }

    // Unordered list
    const ulMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (ulMatch) {
      if (inOl) {
        html.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        html.push('<ul>');
        inUl = true;
      }
      html.push(`<li>${renderInlineMarkdown(ulMatch[1])}</li>`);
      continue;
    }

    // Ordered list
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inUl) {
        html.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        html.push('<ol>');
        inOl = true;
      }
      html.push(`<li>${renderInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    html.push(`<p>${renderInlineMarkdown(trimmed)}</p>`);
  }

  if (inCode) {
    html.push(`<pre><code>${escapeHtmlMd(codeLines.join('\n'))}</code></pre>`);
  }
  closeLists();
  return html.join('\n');
}

export async function markdownToPdf(
  markdownInput: string,
  filename = 'document.pdf',
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(25);
  const bodyHtml = markdownToHtml(markdownInput);
  onProgress?.(55);
  const styledHtml = `
    <style>
      h1 { font-size: 26px; font-weight: 700; margin: 0 0 14px; border-bottom: 1px solid #e4e4e7; padding-bottom: 6px; }
      h2 { font-size: 20px; font-weight: 600; margin: 20px 0 10px; }
      h3 { font-size: 16px; font-weight: 600; margin: 16px 0 6px; }
      h4 { font-size: 14px; font-weight: 600; margin: 12px 0 4px; }
      p { margin: 0 0 10px; }
      ul, ol { margin: 0 0 12px 24px; }
      li { margin-bottom: 4px; }
      blockquote { margin: 12px 0; padding: 8px 14px; border-left: 3px solid #d4d4d8; color: #52525b; background: #fafafa; }
      code { font-family: 'JetBrains Mono', monospace; font-size: 12px; background: #f4f4f5; padding: 2px 5px; border-radius: 4px; }
      pre { background: #18181b; color: #f4f4f5; padding: 12px 14px; border-radius: 8px; overflow-x: auto; margin: 12px 0; }
      pre code { background: transparent; color: inherit; padding: 0; }
      hr { border: none; border-top: 1px solid #e4e4e7; margin: 16px 0; }
      table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
      th, td { border: 1px solid #d4d4d8; padding: 6px 8px; text-align: left; }
      th { background: #f4f4f5; font-weight: 600; }
    </style>
    ${bodyHtml}
  `;
  const res = await renderHtmlContainerToPdf(styledHtml, filename);
  onProgress?.(100);
  return res;
}
