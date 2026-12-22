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
  | 'split-by-size'
  | 'remove-pages'
  | 'remove-blank-pages'
  | 'extract-pages'
  | 'organize'
  | 'reverse-interleave'
  | 'scan-to-pdf'
  | 'compress'
  | 'repair'
  | 'ocr'
  | 'jpg-to-pdf'
  | 'word-to-pdf'
  | 'powerpoint-to-pdf'
  | 'excel-to-pdf'
  | 'html-to-pdf'
  | 'markdown-to-pdf'
  | 'pdf-to-jpg'
  | 'extract-images'
  | 'pdf-to-word'
  | 'pdf-to-powerpoint'
  | 'pdf-to-excel'
  | 'pdf-to-text'
  | 'pdf-to-pdfa'
  | 'rotate'
  | 'page-numbers'
  | 'header-footer'
  | 'watermark'
  | 'crop'
  | 'resize-pages'
  | 'nup'
  | 'booklet'
  | 'grayscale'
  | 'flatten'
  | 'edit-pdf'
  | 'pdf-forms'
  | 'unlock'
  | 'protect'
  | 'metadata'
  | 'sign'
  | 'redact'
  | 'compare'
  | 'ai-summarizer'
  | 'translate-pdf'
  | 'pdf-to-markdown'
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
    description: 'Convert JPG, PNG, or WebP images into a clean PDF.',
    category: 'convert-to',
    accept: 'image/*',
    multiple: true,
    icon: 'Image'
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
    id: 'watermark',
    name: 'Add Watermark',
    description: 'Overlay text or image watermarks with custom opacity and angle.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Stamp'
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
    id: 'flatten',
    name: 'Flatten PDF',
    description: 'Lock interactive form fields, annotations, and layers permanently.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    batchable: true,
    icon: 'Layers2'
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
    id: 'pdf-to-markdown',
    name: 'PDF to Markdown',
    description: 'Convert PDF structure, headings, and lists into clean Markdown.',
    category: 'intelligence',
    accept: '.pdf,application/pdf',
    icon: 'FileCode'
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
