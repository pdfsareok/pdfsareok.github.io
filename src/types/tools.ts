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
  | 'remove-pages'
  | 'extract-pages'
  | 'organize'
  | 'scan-to-pdf'
  | 'compress'
  | 'repair'
  | 'ocr'
  | 'jpg-to-pdf'
  | 'word-to-pdf'
  | 'powerpoint-to-pdf'
  | 'excel-to-pdf'
  | 'html-to-pdf'
  | 'pdf-to-jpg'
  | 'pdf-to-word'
  | 'pdf-to-powerpoint'
  | 'pdf-to-excel'
  | 'pdf-to-pdfa'
  | 'rotate'
  | 'page-numbers'
  | 'watermark'
  | 'crop'
  | 'edit-pdf'
  | 'pdf-forms'
  | 'unlock'
  | 'protect'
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
    id: 'remove-pages',
    name: 'Remove Pages',
    description: 'Select and delete unwanted pages from your PDF.',
    category: 'organize',
    accept: '.pdf,application/pdf',
    icon: 'Trash2'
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
    description: 'Reduce file size while keeping readable quality.',
    category: 'optimize',
    accept: '.pdf,application/pdf',
    icon: 'Minimize2'
  },
  {
    id: 'repair',
    name: 'Repair PDF',
    description: 'Rebuild damaged PDF structure and recover readable pages.',
    category: 'optimize',
    accept: '.pdf,application/pdf',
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
    id: 'pdf-to-pdfa',
    name: 'PDF to PDF/A',
    description: 'Convert to archival PDF/A-1b format with XMP metadata.',
    category: 'convert-from',
    accept: '.pdf,application/pdf',
    icon: 'Archive'
  },

  // Edit PDF
  {
    id: 'rotate',
    name: 'Rotate PDF',
    description: 'Rotate individual pages or the entire document.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    icon: 'RotateCw'
  },
  {
    id: 'page-numbers',
    name: 'Add Page Numbers',
    description: 'Stamp customizable page numbers in any margin position.',
    category: 'edit',
    accept: '.pdf,application/pdf',
    icon: 'Hash'
  },
  {
    id: 'watermark',
    name: 'Add Watermark',
    description: 'Overlay text or image watermarks with custom opacity and angle.',
    category: 'edit',
    accept: '.pdf,application/pdf',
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
    icon: 'Unlock'
  },
  {
    id: 'protect',
    name: 'Protect PDF',
    description: 'Encrypt your PDF with a strong password.',
    category: 'security',
    accept: '.pdf,application/pdf',
    icon: 'Lock'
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
