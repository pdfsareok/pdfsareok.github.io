import { PDFDocument } from '@cantoo/pdf-lib';
import JSZip from 'jszip';
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx';
import PptxGenJS from 'pptxgenjs';
import * as XLSX from 'xlsx';
import { createWorker } from 'tesseract.js';
import { ProcessedOutput } from '../../types/tools';
import {
  extractStructuredText,
  loadPdfJsDocument,
  renderPageToCanvas,
  stripExtension,
  type PageTextContent
} from '../pdfjs';
import { buildWordDocBlob, type WordPageContent } from '../docFormat';

export type WordFormatOption = 'docx' | 'doc';

async function extractPagesWithOptionalOcr(
  file: File,
  ocrFallback: boolean,
  ocrLang: string,
  onProgress?: (pct: number) => void
): Promise<{ pages: PageTextContent[]; ocrPagesCount: number }> {
  const pages = await extractStructuredText(file);
  if (!ocrFallback) {
    return { pages, ocrPagesCount: 0 };
  }

  const sparsePageIndices = pages
    .map((p, idx) => ({ idx, len: p.plainText.trim().length }))
    .filter((x) => x.len < 15)
    .map((x) => x.idx);

  if (sparsePageIndices.length === 0) {
    return { pages, ocrPagesCount: 0 };
  }

  const bytes = await file.arrayBuffer();
  const pdfDoc = await loadPdfJsDocument(bytes);
  const worker = await createWorker(ocrLang || 'eng');

  try {
    for (let k = 0; k < sparsePageIndices.length; k++) {
      const idx = sparsePageIndices[k];
      const pageNum = idx + 1;
      const scale = 2.0;
      const canvas = await renderPageToCanvas(pdfDoc, pageNum, scale);
      const { data } = await worker.recognize(canvas);

      const items = [];
      for (const block of data.blocks || []) {
        for (const para of block.paragraphs) {
          for (const line of para.lines) {
            for (const word of line.words) {
              const t = word.text.trim();
              if (!t) continue;
              const h = Math.max(8, (word.bbox.y1 - word.bbox.y0) / scale);
              items.push({
                str: t,
                x: word.bbox.x0 / scale,
                y: word.bbox.y0 / scale,
                width: (word.bbox.x1 - word.bbox.x0) / scale,
                height: h,
                fontSize: h
              });
            }
          }
        }
      }

      pages[idx] = {
        ...pages[idx],
        items,
        plainText: data.text.trim()
      };
      onProgress?.(20 + Math.round(((k + 1) / sparsePageIndices.length) * 40));
    }
  } finally {
    await worker.terminate();
  }

  return { pages, ocrPagesCount: sparsePageIndices.length };
}

export async function pdfToImages(
  file: File,
  format: 'jpeg' | 'png',
  scale: number,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const pdfDoc = await loadPdfJsDocument(bytes);
  const baseName = stripExtension(file.name);
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const ext = format === 'jpeg' ? 'jpg' : 'png';

  if (pdfDoc.numPages === 1) {
    const canvas = await renderPageToCanvas(pdfDoc, 1, scale);
    const blob = await new Promise<Blob>((res) =>
      canvas.toBlob((b) => res(b!), mime, 0.92)
    );
    onProgress?.(100);
    return {
      blob,
      filename: `${baseName}_page_1.${ext}`,
      originalSize: file.size,
      summary: `Exported 1 page as ${ext.toUpperCase()}.`
    };
  }

  const zip = new JSZip();
  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const canvas = await renderPageToCanvas(pdfDoc, i, scale);
    const blob = await new Promise<Blob>((res) =>
      canvas.toBlob((b) => res(b!), mime, 0.92)
    );
    zip.file(`${baseName}_page_${i}.${ext}`, blob);
    onProgress?.(Math.round((i / pdfDoc.numPages) * 90));
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  onProgress?.(100);
  return {
    blob: zipBlob,
    filename: `${baseName}_images.zip`,
    originalSize: file.size,
    summary: `Exported ${pdfDoc.numPages} pages as ${ext.toUpperCase()} images in a ZIP archive.`
  };
}

export async function pdfToWord(
  file: File,
  format: WordFormatOption = 'docx',
  onProgress?: (pct: number) => void,
  options?: { ocrFallback?: boolean; ocrLang?: string }
): Promise<ProcessedOutput> {
  onProgress?.(15);
  const { pages, ocrPagesCount } = await extractPagesWithOptionalOcr(
    file,
    Boolean(options?.ocrFallback),
    options?.ocrLang || 'eng',
    onProgress
  );
  const structuredPages: WordPageContent[] = [];
  const children: Paragraph[] = [];

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const avgSize =
      page.items.length > 0
        ? page.items.reduce((sum, it) => sum + it.fontSize, 0) / page.items.length
        : 12;

    const lines = page.plainText.split('\n').filter((l) => l.trim().length > 0);
    const pageLines: { text: string; isHeading: boolean }[] = [];

    for (const line of lines) {
      const matchingItem = page.items.find((it) => line.startsWith(it.str.trim()));
      const isHeading = Boolean(matchingItem && matchingItem.fontSize > avgSize * 1.25 && line.length < 110);
      pageLines.push({ text: line, isHeading });

      if (format === 'docx') {
        if (isHeading) {
          children.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_2,
              children: [new TextRun({ text: line, bold: true })]
            })
          );
        } else {
          children.push(
            new Paragraph({
              children: [new TextRun({ text: line })],
              spacing: { after: 120 }
            })
          );
        }
      }
    }

    structuredPages.push({ lines: pageLines });

    if (format === 'docx' && i < pages.length - 1) {
      children.push(new Paragraph({ pageBreakBefore: true }));
    }
    onProgress?.(60 + Math.round(((i + 1) / pages.length) * 30));
  }

  const ocrNote = ocrPagesCount > 0 ? ` (OCR applied to ${ocrPagesCount} scanned page(s))` : '';

  if (format === 'doc') {
    const blob = buildWordDocBlob(structuredPages);
    onProgress?.(100);
    return {
      blob,
      filename: `${stripExtension(file.name)}.doc`,
      originalSize: file.size,
      summary: `Converted ${pages.length} PDF page(s) to an editable Word (.doc) document.${ocrNote}`
    };
  }

  const doc = new Document({
    sections: [{ properties: {}, children }]
  });
  const blob = await Packer.toBlob(doc);
  onProgress?.(100);

  return {
    blob,
    filename: `${stripExtension(file.name)}.docx`,
    originalSize: file.size,
    summary: `Converted ${pages.length} PDF page(s) to an editable Word (.docx) document.${ocrNote}`
  };
}

export async function pdfToPowerpoint(
  file: File,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const pdfDoc = await loadPdfJsDocument(bytes);
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const canvas = await renderPageToCanvas(pdfDoc, i, 1.75);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    const slide = pptx.addSlide();
    slide.addImage({
      data: dataUrl,
      x: 0,
      y: 0,
      w: '100%',
      h: '100%',
      sizing: { type: 'contain', w: 10, h: 5.625 }
    });
    onProgress?.(Math.round((i / pdfDoc.numPages) * 85));
  }

  const blob = (await pptx.write({ outputType: 'blob' })) as Blob;
  onProgress?.(100);
  return {
    blob,
    filename: `${stripExtension(file.name)}.pptx`,
    originalSize: file.size,
    summary: `Exported ${pdfDoc.numPages} PDF page(s) into a PowerPoint (.pptx) presentation.`
  };
}

export async function pdfToExcel(
  file: File,
  onProgress?: (pct: number) => void,
  options?: { ocrFallback?: boolean; ocrLang?: string }
): Promise<ProcessedOutput> {
  onProgress?.(15);
  const { pages, ocrPagesCount } = await extractPagesWithOptionalOcr(
    file,
    Boolean(options?.ocrFallback),
    options?.ocrLang || 'eng',
    onProgress
  );
  const workbook = XLSX.utils.book_new();

  pages.forEach((page, idx) => {
    // Cluster items into rows by Y and columns by horizontal gaps
    const sorted = [...page.items].sort((a, b) => {
      if (Math.abs(a.y - b.y) > 5) return a.y - b.y;
      return a.x - b.x;
    });

    const rows: string[][] = [];
    let currentRow: typeof sorted = [];
    let lastY = -1;

    const flushRow = () => {
      if (currentRow.length === 0) return;
      currentRow.sort((a, b) => a.x - b.x);
      const cells: string[] = [];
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
      rows.push(cells);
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

    const ws = XLSX.utils.aoa_to_sheet(rows.length > 0 ? rows : [['(No text detected on page)']]);
    XLSX.utils.book_append_sheet(workbook, ws, `Page_${idx + 1}`);
    onProgress?.(20 + Math.round(((idx + 1) / pages.length) * 70));
  });

  const outArray = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  onProgress?.(100);
  const ocrNote = ocrPagesCount > 0 ? ` (OCR applied to ${ocrPagesCount} scanned page(s))` : '';
  return {
    blob: new Blob([outArray], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    }),
    filename: `${stripExtension(file.name)}.xlsx`,
    originalSize: file.size,
    summary: `Extracted tables and rows across ${pages.length} worksheet(s).${ocrNote}`
  };
}

export async function pdfToPdfA(
  file: File,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  onProgress?.(40);

  const now = new Date();
  const title = doc.getTitle() || stripExtension(file.name);
  doc.setTitle(title);
  doc.setCreator('pdfsareok. (PDF/A-1b Archival)');
  doc.setProducer('pdfsareok. Client-Side Engine');
  doc.setCreationDate(now);
  doc.setModificationDate(now);

  // Attach PDF/A-1b XMP metadata stream to the catalog
  const iso = now.toISOString();
  const xmp = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
      xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"
      xmlns:dc="http://purl.org/dc/elements/1.1/"
      xmlns:xmp="http://ns.adobe.com/xap/1.0/">
      <pdfaid:part>1</pdfaid:part>
      <pdfaid:conformance>B</pdfaid:conformance>
      <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title.replace(/[<>&]/g, '')}</rdf:li></rdf:Alt></dc:title>
      <xmp:CreateDate>${iso}</xmp:CreateDate>
      <xmp:ModifyDate>${iso}</xmp:ModifyDate>
      <xmp:CreatorTool>pdfsareok.</xmp:CreatorTool>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

  const metadataStream = doc.context.stream(xmp, {
    Type: 'Metadata',
    Subtype: 'XML'
  });
  const metadataRef = doc.context.register(metadataStream);
  doc.catalog.set(doc.context.obj('Metadata') as never, metadataRef);

  onProgress?.(80);
  const outBytes = await doc.save({ useObjectStreams: false });
  onProgress?.(100);

  return {
    blob: new Blob([outBytes], { type: 'application/pdf' }),
    filename: `${stripExtension(file.name)}_pdfa.pdf`,
    originalSize: file.size,
    summary: `Embedded PDF/A-1b XMP archival metadata and standardized output (${doc.getPageCount()} pages).`
  };
}
