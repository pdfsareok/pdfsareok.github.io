export type ToolCategory =
  | 'all'
  | 'organize'
  | 'optimize'
  | 'convert-to'
  | 'convert-from'
  | 'edit'
  | 'security'
  | 'intelligence'
  | 'workflows';

export type ToolId =
  | 'merge'
  | 'split'
  | 'split-in-half'
  | 'split-by-size'
  | 'remove-pages'
  | 'remove-blank-pages'
  | 'add-blank-pages'
  | 'extract-pages'
  | 'organize'
  | 'reverse-interleave'
  | 'bookmarks'
  | 'scan-to-pdf'
  | 'compress'
  | 'repair'
  | 'deskew-pdf'
  | 'ocr'
  | 'jpg-to-pdf'
  | 'heic-to-pdf'
  | 'word-to-pdf'
  | 'powerpoint-to-pdf'
  | 'excel-to-pdf'
  | 'html-to-pdf'
  | 'markdown-to-pdf'
  | 'txt-rtf-to-pdf'
  | 'epub-to-pdf'
  | 'pdf-to-jpg'
  | 'extract-images'
  | 'pdf-to-word'
  | 'pdf-to-powerpoint'
  | 'pdf-to-excel'
  | 'pdf-to-csv'
  | 'pdf-to-html'
  | 'pdf-to-epub'
  | 'pdf-to-text'
  | 'pdf-to-pdfa'
  | 'rotate'
  | 'page-numbers'
  | 'header-footer'
  | 'bates-numbering'
  | 'watermark'
  | 'remove-watermark'
  | 'crop'
  | 'resize-pages'
  | 'nup'
  | 'booklet'
  | 'grayscale'
  | 'page-background'
  | 'flatten'
  | 'whiteout-pdf'
  | 'qr-stamp'
  | 'edit-pdf'
  | 'pdf-forms'
  | 'unlock'
  | 'protect'
  | 'metadata'
  | 'links-attachments'
  | 'sign'
  | 'redact'
  | 'compare'
  | 'chat-with-pdf'
  | 'ai-summarizer'
  | 'translate-pdf'
  | 'pdf-to-audio'
  | 'pdf-to-markdown'
  | 'word-page-counter'
  | 'workflows';

export interface ToolDefinition {
  id: ToolId;
  name: string;
  description: string;
  category: Exclude<ToolCategory, 'all'>;
  accept: string;
  multiple?: boolean;
  batchable?: boolean;
  icon: string;
  badge?: string;
}

export interface CategoryDefinition {
  id: ToolCategory;
  label: string;
}

export const CATEGORIES: CategoryDefinition[] = [
  { id: 'all', label: 'All' },
  { id: 'organize', label: 'Organize' },
  { id: 'optimize', label: 'Optimize' },
  { id: 'convert-to', label: 'Convert to PDF' },
  { id: 'convert-from', label: 'Convert from PDF' },
  { id: 'edit', label: 'Edit' },
  { id: 'security', label: 'Security' },
  { id: 'intelligence', label: 'Intelligence' },
  { id: 'workflows', label: 'Workflows' }
];

export const TOOLS: ToolDefinition[] = [
  // Organize PDF
  {
    id: 'merge',
    name: 'Merge PDF',
    description: 'Combine multiple PDFs in the exact order you choose.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    multiple: true,
    icon: 'Layers'
  },
  {
    id: 'split',
    name: 'Split PDF',
    description: 'Separate a PDF into custom page ranges or individual files.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    icon: 'Scissors'
  },
  {
    id: 'split-in-half',
    name: 'Split PDF in Half',
    description: 'Slice double-page spreads or book scans vertically or horizontally into single pages.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Columns2'
  },
  {
    id: 'split-by-size',
    name: 'Split by File Size',
    description: 'Split large PDFs into parts under a target MB limit.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    icon: 'HardDrive'
  },
  {
    id: 'remove-pages',
    name: 'Remove Pages',
    description: 'Select and delete unwanted pages from your PDF.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    icon: 'Trash2'
  },
  {
    id: 'remove-blank-pages',
    name: 'Remove Blank Pages',
    description: 'Auto-detect and delete empty or near-blank scanned pages.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    icon: 'FileMinus2'
  },
  {
    id: 'add-blank-pages',
    name: 'Add Blank Pages',
    description: 'Insert blank pages at any position or pad odd-page PDFs for duplex printing.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'FilePlus2'
  },
  {
    id: 'extract-pages',
    name: 'Extract Pages',
    description: 'Pick specific pages and save them as a new PDF or ZIP.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    icon: 'FileOutput'
  },
  {
    id: 'organize',
    name: 'Organize PDF',
    description: 'Reorder, rotate, duplicate, or delete pages visually.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    icon: 'LayoutGrid'
  },
  {
    id: 'reverse-interleave',
    name: 'Reverse & Interleave',
    description: 'Reverse page order or alternate pages from two simplex scans.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    multiple: true,
    icon: 'ArrowUpDown'
  },
  {
    id: 'bookmarks',
    name: 'Bookmarks & Split by TOC',
    description: 'Edit or auto-generate clickable PDF bookmarks, or split chapters by TOC.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    icon: 'Bookmark'
  },
  {
    id: 'scan-to-pdf',
    name: 'Scan to PDF',
    description: 'Capture document scans via camera or photos with clean contrast.',
    category: 'organize',
    accept: 'image/*',
    multiple: true,
    icon: 'Camera'
  },

  // Optimize PDF
  {
    id: 'compress',
    name: 'Compress PDF',
    description: 'Reduce file size by preset or target MB while keeping readable quality.',
    category: 'optimize',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Minimize2'
  },
  {
    id: 'repair',
    name: 'Repair PDF',
    description: 'Rebuild damaged PDF structure and recover readable pages.',
    category: 'optimize',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Wrench'
  },
  {
    id: 'deskew-pdf',
    name: 'Deskew / Straighten PDF',
    description: 'Automatically detect and straighten crooked or tilted scanned pages.',
    category: 'optimize',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Compass'
  },
  {
    id: 'ocr',
    name: 'OCR PDF',
    description: 'Recognize text in scanned PDFs and create searchable output.',
    category: 'optimize',
    accept: '.pdf,application/pdf',
    icon: 'ScanText'
  },

  // Convert to PDF
  {
    id: 'jpg-to-pdf',
    name: 'JPG to PDF',
    description: 'Convert JPG, PNG, WebP, HEIC, TIFF, or SVG images into a clean PDF.',
    category: 'convert-to',
    accept: 'image/*,.heic,.heif,.tif,.tiff,.svg',
    multiple: true,
    icon: 'Image'
  },
  {
    id: 'heic-to-pdf',
    name: 'HEIC / TIFF / SVG to PDF',
    description: 'Convert iPhone HEIC photos, multi-page TIFF scans, and SVG graphics to PDF.',
    category: 'convert-to',
    accept: '.heic,.heif,.tif,.tiff,.svg,.webp,.png,.jpg,.jpeg,image/*',
    multiple: true,
    icon: 'Smartphone'
  },
  {
    id: 'word-to-pdf',
    name: 'Word to PDF',
    description: 'Convert .doc and .docx documents into clean PDF files.',
    category: 'convert-to',
    accept: '.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    icon: 'FileText'
  },
  {
    id: 'powerpoint-to-pdf',
    name: 'PowerPoint to PDF',
    description: 'Convert .pptx slide decks into PDF presentations.',
    category: 'convert-to',
    accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    icon: 'Presentation'
  },
  {
    id: 'excel-to-pdf',
    name: 'Excel to PDF',
    description: 'Convert .xlsx, .xls, or .csv spreadsheets into paginated PDFs.',
    category: 'convert-to',
    accept: '.xlsx,.xls,.csv',
    icon: 'Table'
  },
  {
    id: 'html-to-pdf',
    name: 'HTML to PDF',
    description: 'Render HTML code or files directly into a PDF document.',
    category: 'convert-to',
    accept: '.html,.htm,text/html',
    icon: 'Code2'
  },
  {
    id: 'markdown-to-pdf',
    name: 'Markdown to PDF',
    description: 'Convert Markdown text or .md files into cleanly styled PDFs.',
    category: 'convert-to',
    accept: '.md,.markdown,text/markdown,text/plain',
    icon: 'FileText'
  },
  {
    id: 'txt-rtf-to-pdf',
    name: 'TXT / RTF to PDF',
    description: 'Turn plain text (.txt) or Rich Text (.rtf) documents into formatted PDFs.',
    category: 'convert-to',
    accept: '.txt,.rtf,text/plain,application/rtf',
    icon: 'Type'
  },
  {
    id: 'epub-to-pdf',
    name: 'EPUB to PDF',
    description: 'Convert .epub e-books with chapters and images into paginated PDFs.',
    category: 'convert-to',
    accept: '.epub,application/epub+zip',
    icon: 'BookMarked'
  },

  // Convert from PDF
  {
    id: 'pdf-to-jpg',
    name: 'PDF to JPG',
    description: 'Export PDF pages as crisp JPG or PNG images.',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    icon: 'Images'
  },
  {
    id: 'extract-images',
    name: 'Extract Images',
    description: 'Pull embedded raster images out of a PDF into a ZIP archive.',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    icon: 'ImageDown'
  },
  {
    id: 'pdf-to-word',
    name: 'PDF to Word',
    description: 'Extract PDF content into an editable .docx or .doc document.',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    icon: 'FileType'
  },
  {
    id: 'pdf-to-powerpoint',
    name: 'PDF to PowerPoint',
    description: 'Turn PDF pages into editable 16:9 .pptx slides.',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    icon: 'MonitorPlay'
  },
  {
    id: 'pdf-to-excel',
    name: 'PDF to Excel',
    description: 'Extract tabular text from PDFs into an .xlsx spreadsheet.',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    icon: 'FileSpreadsheet'
  },
  {
    id: 'pdf-to-csv',
    name: 'PDF to CSV',
    description: 'Extract tables, invoices, and statements into clean .csv files.',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Sheet'
  },
  {
    id: 'pdf-to-html',
    name: 'PDF to HTML',
    description: 'Convert PDFs into standalone semantic or visual .html web pages.',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Globe'
  },
  {
    id: 'pdf-to-epub',
    name: 'PDF to EPUB',
    description: 'Package PDF pages and headings into an EPUB 3 e-book for e-readers.',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    icon: 'BookText'
  },
  {
    id: 'pdf-to-text',
    name: 'PDF to Text / JSON',
    description: 'Extract raw plain text (.txt) or structured page data (.json).',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'AlignLeft'
  },
  {
    id: 'pdf-to-pdfa',
    name: 'PDF to PDF/A',
    description: 'Convert to archival PDF/A-1b format with XMP metadata.',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Archive'
  },

  // Edit PDF
  {
    id: 'rotate',
    name: 'Rotate PDF',
    description: 'Rotate individual pages or the entire document.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'RotateCw'
  },
  {
    id: 'page-numbers',
    name: 'Add Page Numbers',
    description: 'Stamp customizable page numbers in any margin position.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Hash'
  },
  {
    id: 'header-footer',
    name: 'Header & Footer',
    description: 'Add left, center, and right headers/footers with dynamic tokens.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'PanelTop'
  },
  {
    id: 'bates-numbering',
    name: 'Bates Numbering',
    description: 'Apply continuous legal Bates stamps across one or multiple PDFs.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    multiple: true,
    icon: 'ListOrdered'
  },
  {
    id: 'watermark',
    name: 'Add Watermark',
    description: 'Overlay text or image watermarks with custom opacity and angle.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Stamp'
  },
  {
    id: 'remove-watermark',
    name: 'Remove Watermark',
    description: 'Strip watermark annotations, layers, and faint background watermarks.',
    category: 'security',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'DropletOff'
  },
  {
    id: 'crop',
    name: 'Crop PDF',
    description: 'Trim page margins visually on one page or all pages.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    icon: 'Crop'
  },
  {
    id: 'resize-pages',
    name: 'Resize Pages',
    description: 'Standardize mixed page sizes to uniform A4, Letter, or custom dimensions.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Maximize2'
  },
  {
    id: 'nup',
    name: 'N-Up Layout',
    description: 'Combine 2, 4, 6, or 9 pages onto each sheet for compact printing.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Grid2x2'
  },
  {
    id: 'booklet',
    name: 'Booklet Maker',
    description: 'Impose pages in duplex saddle-stitch order ready to print and fold.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    icon: 'BookOpen'
  },
  {
    id: 'grayscale',
    name: 'Grayscale & Invert',
    description: 'Convert PDFs to print-friendly grayscale, high-contrast B&W, or dark mode.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Contrast'
  },
  {
    id: 'page-background',
    name: 'Page Background Color',
    description: 'Tint PDF backgrounds (cream, sepia, mint, or dark slate) for easier reading.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Palette'
  },
  {
    id: 'flatten',
    name: 'Flatten PDF',
    description: 'Lock interactive form fields, annotations, and layers permanently.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Layers2'
  },
  {
    id: 'whiteout-pdf',
    name: 'Whiteout PDF',
    description: 'Cover typos, prices, or old text cleanly with whiteout boxes and replacement text.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    icon: 'Eraser'
  },
  {
    id: 'qr-stamp',
    name: 'QR Code & Stamps',
    description: 'Stamp scannable QR codes or APPROVED / PAID / DRAFT rubber stamps onto pages.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    icon: 'QrCode'
  },
  {
    id: 'edit-pdf',
    name: 'Edit PDF',
    description: 'Add text, highlights, shapes, drawings, and images onto pages.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    icon: 'Pencil'
  },
  {
    id: 'pdf-forms',
    name: 'PDF Forms',
    description: 'Fill existing AcroForm fields or add new interactive fields.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    icon: 'FormInput'
  },

  // PDF Security
  {
    id: 'unlock',
    name: 'Unlock PDF',
    description: 'Remove password protection from an authorized PDF.',
    category: 'security',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Unlock'
  },
  {
    id: 'protect',
    name: 'Protect PDF',
    description: 'Encrypt your PDF with a strong password.',
    category: 'security',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Lock'
  },
  {
    id: 'metadata',
    name: 'Edit / Strip Metadata',
    description: 'View, edit, or sanitize hidden author, title, and XMP metadata.',
    category: 'security',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'FileBadge'
  },
  {
    id: 'links-attachments',
    name: 'Links & Attachments',
    description: 'Extract clickable URLs or embedded files, or strip hyperlinks cleanly.',
    category: 'security',
    accept: '.pdf,application/pdf',
    icon: 'Link2'
  },
  {
    id: 'sign',
    name: 'Sign PDF',
    description: 'Draw, type, or upload a signature and place it on any page.',
    category: 'security',
    accept: '.pdf,application/pdf',
    icon: 'PenTool'
  },
  {
    id: 'redact',
    name: 'Redact PDF',
    description: 'Permanently black out and destroy sensitive text or regions.',
    category: 'security',
    accept: '.pdf,application/pdf',
    icon: 'EyeOff'
  },
  {
    id: 'compare',
    name: 'Compare PDF',
    description: 'Inspect two PDFs side-by-side with pixel and text diff.',
    category: 'security',
    accept: '.pdf,application/pdf',
    multiple: true,
    icon: 'GitCompare'
  },

  // PDF Intelligence
  {
    id: 'chat-with-pdf',
    name: 'Chat with PDF',
    description: 'Ask questions and get cited answers offline or with your own AI API key.',
    category: 'intelligence',
    accept: '.pdf,application/pdf',
    icon: 'MessageSquareText',
    badge: 'AI'
  },
  {
    id: 'ai-summarizer',
    name: 'AI Summarizer',
    description: 'Generate structured summaries offline or with your own API key.',
    category: 'intelligence',
    accept: '.pdf,application/pdf',
    icon: 'Sparkles',
    badge: 'AI'
  },
  {
    id: 'translate-pdf',
    name: 'Translate PDF',
    description: 'Translate PDF content into another language and export PDF/text.',
    category: 'intelligence',
    accept: '.pdf,application/pdf',
    icon: 'Languages',
    badge: 'AI'
  },
  {
    id: 'pdf-to-audio',
    name: 'PDF to Audio (Read Aloud)',
    description: 'Listen to any PDF aloud offline with speed, voice, and page controls.',
    category: 'intelligence',
    accept: '.pdf,application/pdf',
    icon: 'Volume2'
  },
  {
    id: 'pdf-to-markdown',
    name: 'PDF to Markdown',
    description: 'Convert PDF structure, headings, and lists into clean Markdown.',
    category: 'intelligence',
    accept: '.pdf,application/pdf',
    icon: 'FileCode'
  },
  {
    id: 'word-page-counter',
    name: 'PDF Word & Page Counter',
    description: 'Count pages, words, characters, and reading time across multiple PDFs.',
    category: 'intelligence',
    accept: '.pdf,application/pdf',
    multiple: true,
    icon: 'Calculator'
  },

  // Workflows
  {
    id: 'workflows',
    name: 'Workflows',
    description: 'Chain multiple PDF tools together into reusable automated pipelines.',
    category: 'workflows',
    accept: '.pdf,application/pdf',
    multiple: true,
    icon: 'Workflow'
  }
];

export interface ProcessedOutput {
  blob: Blob;
  filename: string;
  originalSize?: number;
  summary?: string;
  previewText?: string;
}
