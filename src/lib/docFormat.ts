import * as XLSX from 'xlsx';

function getCfb() {
  const mod = XLSX as unknown as Record<string, unknown>;
  const cfb = (mod['CFB'] ?? (mod['default'] as Record<string, unknown> | undefined)?.['CFB']) as
    | typeof XLSX.CFB
    | undefined;
  if (!cfb) {
    throw new Error('CFB reader is unavailable.');
  }
  return cfb;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toUint8Array(content: number[] | Uint8Array): Uint8Array {
  return content instanceof Uint8Array ? content : new Uint8Array(content);
}

function decodeWindows1252(bytes: Uint8Array): string {
  try {
    return new TextDecoder('windows-1252').decode(bytes);
  } catch {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += String.fromCharCode(bytes[i]);
    }
    return out;
  }
}

function decodeUtf16Le(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-16le').decode(bytes);
  } catch {
    let out = '';
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8));
    }
    return out;
  }
}

/**
 * Strip Word binary field codes (\x13 ... \x14 displayText \x15) while keeping display text.
 */
function stripWordFields(raw: string): string {
  let out = '';
  let fieldDepth = 0;
  let inFieldCode = false;
  const codeStack: boolean[] = [];

  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code === 0x13) {
      fieldDepth++;
      codeStack.push(inFieldCode);
      inFieldCode = true;
    } else if (code === 0x14 && fieldDepth > 0) {
      inFieldCode = false;
    } else if (code === 0x15 && fieldDepth > 0) {
      fieldDepth--;
      inFieldCode = codeStack.pop() ?? false;
    } else if (!inFieldCode) {
      out += raw[i];
    }
  }
  return out;
}

/**
 * Convert extracted Word binary raw text (with \r, \x0B, \x0C, \x07 markers) into clean HTML.
 */
function wordTextToHtml(rawText: string): string {
  const cleaned = stripWordFields(rawText)
    // Remove embedded object / footnote / drawing anchor control chars
    .replace(/[\x00-\x06\x08\x0E-\x12\x16-\x1F]/g, '');

  const lines = cleaned.split('\r');
  const htmlParts: string[] = [];
  let tableRows: string[][] = [];
  let currentRow: string[] = [];

  const flushTable = () => {
    if (currentRow.length > 0) {
      tableRows.push(currentRow);
      currentRow = [];
    }
    if (tableRows.length === 0) return;
    const rowsHtml = tableRows
      .map(
        (cells) =>
          `<tr>${cells.map((cell) => `<td>${escapeHtml(cell).replace(/\x0B/g, '<br/>')}</td>`).join('')}</tr>`
      )
      .join('');
    htmlParts.push(`<table>${rowsHtml}</table>`);
    tableRows = [];
  };

  for (const line of lines) {
    if (line.includes('\x07')) {
      const segments = line.split('\x07');
      for (let i = 0; i < segments.length - 1; i++) {
        const cellText = segments[i].trim();
        if (cellText.length === 0 && currentRow.length > 0 && i === segments.length - 2) {
          // End-of-row marker in Word binary tables
          tableRows.push(currentRow);
          currentRow = [];
        } else if (cellText.length > 0 || currentRow.length > 0) {
          currentRow.push(cellText);
        }
      }
      const trailing = segments[segments.length - 1].trim();
      if (trailing.length > 0) {
        flushTable();
        htmlParts.push(`<p>${escapeHtml(trailing).replace(/\x0B/g, '<br/>')}</p>`);
      }
      continue;
    }

    flushTable();

    if (line.includes('\x0C')) {
      const subParts = line.split('\x0C');
      subParts.forEach((part, idx) => {
        const trimmed = part.trim();
        if (trimmed) {
          htmlParts.push(`<p>${escapeHtml(trimmed).replace(/\x0B/g, '<br/>')}</p>`);
        }
        if (idx < subParts.length - 1) {
          htmlParts.push('<hr style="border:none;border-top:1px dashed #e4e4e7;margin:18px 0;" />');
        }
      });
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      htmlParts.push('<p>&nbsp;</p>');
    } else {
      htmlParts.push(`<p>${escapeHtml(trimmed).replace(/\x0B/g, '<br/>')}</p>`);
    }
  }

  flushTable();
  return htmlParts.join('\n');
}

/**
 * Parse Microsoft Word 97-2003 binary (.doc / OLE2 CFB) using the [MS-DOC] Piece Table (Clx / PlcPcd).
 */
function parseBinaryDocToHtml(bytes: Uint8Array): string {
  const CFB = getCfb();
  const container = CFB.read(bytes, { type: 'array' });
  const wordEntry = CFB.find(container, 'WordDocument');
  if (!wordEntry || !wordEntry.content) {
    throw new Error('This file is an OLE2 document, but it does not contain a WordDocument stream.');
  }

  const wordStream = toUint8Array(wordEntry.content);
  if (wordStream.length < 0x1aa) {
    throw new Error('The .doc WordDocument stream is too short or corrupted.');
  }

  const wordView = new DataView(wordStream.buffer, wordStream.byteOffset, wordStream.byteLength);
  const wIdent = wordView.getUint16(0x0000, true);
  if (wIdent !== 0xa5ec && wIdent !== 0xa5dc) {
    throw new Error('Unsupported legacy Word binary signature.');
  }

  const flags = wordView.getUint16(0x000a, true);
  const isEncrypted = (flags & 0x0100) !== 0;
  if (isEncrypted) {
    throw new Error('Password-protected .doc files cannot be converted directly. Remove the password in Word first.');
  }

  // Word 97-2003 (0xA5EC): use Piece Table in 0Table or 1Table
  if (wIdent === 0xa5ec) {
    const use1Table = (flags & 0x0200) !== 0;
    const tableName = use1Table ? '1Table' : '0Table';
    const tableEntry =
      CFB.find(container, tableName) ||
      CFB.find(container, use1Table ? '0Table' : '1Table');

    if (tableEntry && tableEntry.content) {
      const tableStream = toUint8Array(tableEntry.content);
      const tableView = new DataView(tableStream.buffer, tableStream.byteOffset, tableStream.byteLength);

      const ccpText = wordView.getUint32(0x004c, true);
      const fcClx = wordView.getUint32(0x01a2, true);
      const lcbClx = wordView.getUint32(0x01a6, true);

      if (lcbClx > 0 && fcClx + lcbClx <= tableStream.length) {
        let pos = fcClx;
        const clxEnd = fcClx + lcbClx;

        // Skip any Prc (0x01) structures before Pcdt (0x02)
        while (pos < clxEnd && tableStream[pos] === 0x01) {
          if (pos + 3 > clxEnd) break;
          const cbGrpprl = tableView.getUint16(pos + 1, true);
          pos += 3 + cbGrpprl;
        }

        if (pos + 5 <= clxEnd && tableStream[pos] === 0x02) {
          const lcbPlcPcd = tableView.getUint32(pos + 1, true);
          const plcStart = pos + 5;
          const pieceCount = Math.floor((lcbPlcPcd - 4) / 12);

          if (pieceCount > 0 && plcStart + (pieceCount + 1) * 4 + pieceCount * 8 <= tableStream.length) {
            const cps: number[] = [];
            for (let i = 0; i <= pieceCount; i++) {
              cps.push(tableView.getUint32(plcStart + i * 4, true));
            }

            const pcdBase = plcStart + (pieceCount + 1) * 4;
            let fullText = '';

            for (let i = 0; i < pieceCount; i++) {
              const cpStart = cps[i];
              const cpEnd = cps[i + 1];
              const charCount = cpEnd - cpStart;
              if (charCount <= 0) continue;

              const fcCompressed = tableView.getUint32(pcdBase + i * 8 + 2, true);
              const isCompressed = (fcCompressed & 0x40000000) !== 0;
              const fc = fcCompressed & 0x3fffffff;

              if (isCompressed) {
                const byteOffset = fc / 2;
                const byteEnd = Math.min(wordStream.length, byteOffset + charCount);
                if (byteOffset < wordStream.length) {
                  fullText += decodeWindows1252(wordStream.subarray(byteOffset, byteEnd));
                }
              } else {
                const byteOffset = fc;
                const byteEnd = Math.min(wordStream.length, byteOffset + charCount * 2);
                if (byteOffset < wordStream.length) {
                  fullText += decodeUtf16Le(wordStream.subarray(byteOffset, byteEnd));
                }
              }
            }

            // Slice to main body text (ccpText) when valid so headers/footnotes/metadata don't bleed in
            const bodyText =
              ccpText > 0 && ccpText <= fullText.length ? fullText.slice(0, ccpText) : fullText;

            if (bodyText.trim().length > 0) {
              return wordTextToHtml(bodyText);
            }
          }
        }
      }
    }
  }

  // Fallback for Word 6.0 / 95 or simple non-complex .doc files: read fcMin..fcMac directly
  const fcMin = wordView.getUint32(0x0018, true);
  const fcMac = wordView.getUint32(0x001c, true);
  if (fcMac > fcMin && fcMac <= wordStream.length) {
    const rawText = decodeWindows1252(wordStream.subarray(fcMin, fcMac));
    if (rawText.trim().length > 0) {
      return wordTextToHtml(rawText);
    }
  }

  throw new Error('Could not extract readable text from this .doc file.');
}

/**
 * Lightweight RTF-to-HTML parser for RTF documents saved with a .doc or .rtf extension.
 */
export function parseRtfToHtml(rtf: string): string {
  const skipDestinations = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'pict',
    'object',
    'header',
    'footer',
    'headerl',
    'headerr',
    'headerf',
    'footerl',
    'footerr',
    'footerf',
    'listtable',
    'listoverridetable',
    'revtbl',
    'rsidtbl',
    'mmathPr',
    'themedata',
    'colorschememapping',
    'datastore',
    'latentstyles'
  ]);

  interface RtfState {
    bold: boolean;
    italic: boolean;
    skip: boolean;
    uc: number;
  }

  const stack: RtfState[] = [];
  let state: RtfState = { bold: false, italic: false, skip: false, uc: 1 };
  let out = '<p>';
  let openBold = false;
  let openItalic = false;

  const syncInlineTags = () => {
    if (openItalic && !state.italic) {
      out += '</em>';
      openItalic = false;
    }
    if (openBold && !state.bold) {
      out += '</strong>';
      openBold = false;
    }
    if (!openBold && state.bold) {
      out += '<strong>';
      openBold = true;
    }
    if (!openItalic && state.italic) {
      out += '<em>';
      openItalic = true;
    }
  };

  const closeInlineTags = () => {
    if (openItalic) {
      out += '</em>';
      openItalic = false;
    }
    if (openBold) {
      out += '</strong>';
      openBold = false;
    }
  };

  const appendText = (text: string) => {
    if (state.skip || !text) return;
    syncInlineTags();
    out += escapeHtml(text);
  };

  let i = 0;
  while (i < rtf.length) {
    const ch = rtf[i];

    if (ch === '{') {
      stack.push({ ...state });
      i++;
      continue;
    }

    if (ch === '}') {
      state = stack.pop() || { bold: false, italic: false, skip: false, uc: 1 };
      i++;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    if (ch === '\\') {
      i++;
      if (i >= rtf.length) break;
      const next = rtf[i];

      if (next === '\\' || next === '{' || next === '}') {
        appendText(next);
        i++;
        continue;
      }

      if (next === '*') {
        state.skip = true;
        i++;
        continue;
      }

      if (next === '~') {
        appendText('\u00A0');
        i++;
        continue;
      }

      if (next === '_') {
        appendText('-');
        i++;
        continue;
      }

      if (next === '\'') {
        const hex = rtf.slice(i + 1, i + 3);
        const byte = parseInt(hex, 16);
        if (!Number.isNaN(byte)) {
          appendText(decodeWindows1252(new Uint8Array([byte])));
        }
        i += 3;
        continue;
      }

      if (next === '\r' || next === '\n') {
        if (!state.skip) {
          closeInlineTags();
          out += '</p><p>';
        }
        i++;
        continue;
      }

      // Control word: [a-zA-Z]+ optionally followed by -?\d+ and optional delimiter space
      const match = rtf.slice(i).match(/^([a-zA-Z]+)(-?\d+)? ?/);
      if (match) {
        const word = match[1];
        const param = match[2] !== undefined ? parseInt(match[2], 10) : undefined;
        i += match[0].length;

        if (skipDestinations.has(word)) {
          state.skip = true;
          continue;
        }
        if (state.skip) continue;

        if (word === 'uc' && param !== undefined) {
          state.uc = Math.max(0, param);
        } else if (word === 'u' && param !== undefined) {
          const codePoint = param < 0 ? param + 65536 : param;
          appendText(String.fromCharCode(codePoint));
          // Skip fallback ANSI characters (uc count)
          let toSkip = state.uc;
          while (toSkip > 0 && i < rtf.length) {
            if (rtf[i] === '\\' && rtf[i + 1] === '\'') {
              i += 4;
            } else if (rtf[i] === '{' || rtf[i] === '}') {
              break;
            } else {
              i++;
            }
            toSkip--;
          }
        } else if (word === 'par') {
          closeInlineTags();
          out += '</p><p>';
        } else if (word === 'line') {
          out += '<br/>';
        } else if (word === 'page') {
          closeInlineTags();
          out += '</p><hr style="border:none;border-top:1px dashed #e4e4e7;margin:18px 0;" /><p>';
        } else if (word === 'tab') {
          appendText('    ');
        } else if (word === 'b') {
          state.bold = param !== 0;
        } else if (word === 'i') {
          state.italic = param !== 0;
        } else if (word === 'plain') {
          state.bold = false;
          state.italic = false;
        }
        continue;
      }

      i++;
      continue;
    }

    appendText(ch);
    i++;
  }

  closeInlineTags();
  out += '</p>';
  return out;
}

/**
 * Sanitize HTML-saved-as-.doc documents before rendering to PDF.
 */
function sanitizeHtmlDoc(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, iframe, object, embed, meta, link, xml').forEach((el) => el.remove());
  return doc.body?.innerHTML || html;
}

/**
 * Extract paragraphs from Word 2003 XML (WordprocessingML) saved as .doc.
 */
function parseWordXmlToHtml(xml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  const paragraphs = Array.from(doc.getElementsByTagName('w:p'));
  if (paragraphs.length === 0) {
    const text = doc.documentElement?.textContent || '';
    return text
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => `<p>${escapeHtml(l.trim())}</p>`)
      .join('\n');
  }
  return paragraphs
    .map((p) => {
      const runs = Array.from(p.getElementsByTagName('w:t'))
        .map((t) => t.textContent || '')
        .join('');
      return runs.trim() ? `<p>${escapeHtml(runs)}</p>` : '<p>&nbsp;</p>';
    })
    .join('\n');
}

export function isZipBuffer(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

export function isOle2Buffer(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength));
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  );
}

/**
 * Convert a legacy .doc file (Word 97-2003 binary OLE2, RTF-as-.doc, HTML-as-.doc, or Word 2003 XML) into HTML.
 */
export function extractLegacyDocToHtml(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);

  if (isOle2Buffer(buffer)) {
    return parseBinaryDocToHtml(bytes);
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const trimmed = text.trimStart();

  if (trimmed.startsWith('{\\rtf')) {
    return parseRtfToHtml(text);
  }

  if (/^<!doctype\s+html|^<html|^<body|^<div|^<p|^<table/i.test(trimmed)) {
    return sanitizeHtmlDoc(text);
  }

  if (trimmed.startsWith('<?xml') && (text.includes('w:wordDocument') || text.includes('w:body'))) {
    return parseWordXmlToHtml(text);
  }

  // Fallback for plain text saved with a .doc extension
  return text
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `<p>${escapeHtml(line)}</p>` : '<p>&nbsp;</p>'))
    .join('\n');
}

function escapeRtfString(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x5c || code === 0x7b || code === 0x7d) {
      out += '\\' + text[i];
    } else if (code >= 0x20 && code <= 0x7e) {
      out += text[i];
    } else if (code === 0x09) {
      out += '\\tab ';
    } else if (code < 0x20) {
      // skip non-printable control chars
    } else {
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    }
  }
  return out;
}

export interface WordPageContent {
  lines: { text: string; isHeading: boolean }[];
}

/**
 * Build a Word 97-2003 compatible .doc file (RTF payload with application/msword MIME)
 * that opens cleanly in Microsoft Word, LibreOffice Writer, Google Docs, and Apple Pages.
 */
export function buildWordDocBlob(pages: WordPageContent[]): Blob {
  const parts: string[] = [
    '{\\rtf1\\ansi\\ansicpg1252\\deff0',
    '{\\fonttbl{\\f0\\fswiss\\fcharset0 Calibri;}}',
    '\\paperw11906\\paperh16838\\margl1440\\margr1440\\margt1440\\margb1440',
    '\\viewkind1\\uc1\\pard\\f0\\fs22'
  ];

  pages.forEach((page, pageIdx) => {
    for (const line of page.lines) {
      const escaped = escapeRtfString(line.text);
      if (line.isHeading) {
        parts.push(`\\pard\\sa160\\sb200\\b\\fs28 ${escaped}\\b0\\fs22\\par`);
      } else {
        parts.push(`\\pard\\sa120\\fs22 ${escaped}\\par`);
      }
    }
    if (pageIdx < pages.length - 1) {
      parts.push('\\page');
    }
  });

  parts.push('}');
  return new Blob([parts.join('\r\n')], { type: 'application/msword' });
}
