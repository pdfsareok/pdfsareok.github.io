import React, { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowLeft,
  Download,
  CheckCircle2,
  Copy,
  Check,
  RotateCw,
  Trash2,
  ArrowLeft as MoveLeft,
  ArrowRight as MoveRight,
  Camera,
  Plus,
  Loader2,
  Info,
  ArrowUpRight
} from 'lucide-react';
import { TOOLS, type ProcessedOutput, type ToolDefinition, type ToolId } from '../types/tools';
import { DropZone } from './DropZone';
import { InteractivePageCanvas } from './InteractivePageCanvas';
import { SignaturePad } from './SignaturePad';
import { WorkflowBuilder } from './WorkflowBuilder';
import { PdfInspectorDrawer } from './PdfInspectorDrawer';
import { ChatWithPdfView } from './ChatWithPdfView';
import { AudioReaderView } from './AudioReaderView';
import { downloadBlob, formatBytes, renderPdfThumbnails } from '../lib/pdfjs';

import {
  extractPagesFromPdf,
  mergePdfs,
  organizePdf,
  removePagesFromPdf,
  scanImagesToPdf,
  splitPdf,
  type OrganizedPageItem
} from '../lib/engines/organizeEngine';
import { compressPdf, ocrPdf, repairPdf, type CompressionLevel } from '../lib/engines/optimizeEngine';
import {
  excelToPdf,
  htmlToPdf,
  markdownToPdf,
  powerpointToPdf,
  wordToPdf,
  type OrientationOption,
  type PageSizeOption
} from '../lib/engines/convertToPdfEngine';
import {
  epubToPdf,
  pdfToCsv,
  pdfToEpub,
  pdfToHtml,
  richImagesToPdf,
  txtOrRtfToPdf
} from '../lib/engines/advancedConvertEngine';
import {
  pdfToExcel,
  pdfToImages,
  pdfToPdfA,
  pdfToPowerpoint,
  pdfToWord
} from '../lib/engines/convertFromPdfEngine';
import {
  addPageNumbers,
  addWatermark,
  applyEditsToPdf,
  cropPdf,
  inspectPdfForms,
  rotatePdf,
  savePdfForms,
  type CanvasAnnotation,
  type DetectedFormField,
  type NewFormFieldSpec,
  type PageNumberFormat,
  type PageNumberPosition
} from '../lib/engines/editEngine';
import {
  comparePdfs,
  protectPdf,
  redactPdf,
  signPdf,
  unlockPdf,
  type PageComparisonResult,
  type RedactionBox,
  type SignaturePlacement
} from '../lib/engines/securityEngine';
import {
  pdfToMarkdown,
  summarizePdf,
  translatePdf,
  type LlmProvider
} from '../lib/engines/intelligenceEngine';
import {
  addHeaderFooter,
  bookletPdf,
  extractImagesFromPdf,
  flattenPdf,
  inspectPdfDocument,
  nupPdf,
  pdfToTextOrJson,
  resizePagesPdf,
  reverseOrInterleavePdf,
  scanBlankPages,
  splitPdfBySize,
  transformPdfColors,
  updatePdfMetadata,
  type ColorTransformMode,
  type PdfDocumentInspection,
  type PdfMetadataFields,
  type SheetSizeOption
} from '../lib/engines/utilitiesEngine';
import {
  addBlankPagesToPdf,
  applyStampsToPdf,
  autoDetectBookmarks,
  batesNumberPdfs,
  changePageBackground,
  countMultiplePdfs,
  deskewPdf,
  exportLinksOrAttachments,
  extractPdfBookmarks,
  generateQrDataUrl,
  generateRubberStampDataUrl,
  inspectLinksAndAttachments,
  removeWatermarkFromPdf,
  savePdfBookmarks,
  splitPdfByBookmarks,
  splitPdfInHalf,
  whiteoutPdf,
  type ExtractedPdfAttachment,
  type ExtractedPdfLink,
  type MultiPdfCountReport,
  type PdfBookmarkItem,
  type StampOverlayItem,
  type WhiteoutBox
} from '../lib/engines/proUtilitiesEngine';

interface ToolWorkspaceProps {
  tool: ToolDefinition;
  onBack: () => void;
  initialFiles?: File[];
  onContinueWithTool?: (toolId: ToolId, file: File) => void;
}

const THUMBNAIL_TOOLS = new Set([
  'remove-pages',
  'remove-blank-pages',
  'extract-pages',
  'organize',
  'rotate'
]);
const INTERACTIVE_TOOLS = new Set([
  'edit-pdf',
  'sign',
  'redact',
  'crop',
  'whiteout-pdf',
  'qr-stamp'
]);

const CHAIN_TARGETS: ToolId[] = [
  'compress',
  'protect',
  'watermark',
  'remove-watermark',
  'page-numbers',
  'header-footer',
  'bates-numbering',
  'flatten',
  'metadata',
  'rotate',
  'deskew-pdf',
  'nup',
  'booklet',
  'resize-pages',
  'grayscale',
  'page-background',
  'split',
  'split-in-half',
  'split-by-size',
  'remove-blank-pages',
  'add-blank-pages',
  'bookmarks',
  'whiteout-pdf',
  'qr-stamp',
  'sign',
  'redact',
  'ocr',
  'chat-with-pdf',
  'pdf-to-audio',
  'pdf-to-word',
  'pdf-to-jpg',
  'pdf-to-epub',
  'pdf-to-html',
  'pdf-to-csv',
  'pdf-to-pdfa'
];

export const ToolWorkspace: React.FC<ToolWorkspaceProps> = ({
  tool,
  onBack,
  initialFiles,
  onContinueWithTool
}) => {
  const [files, setFiles] = useState<File[]>(() => initialFiles ?? []);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState('');
  const [output, setOutput] = useState<ProcessedOutput | null>(null);
  const [copied, setCopied] = useState(false);

  // PDF Inspector drawer state
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorInfo, setInspectorInfo] = useState<PdfDocumentInspection | null>(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);

  // Chain-to-next-tool picker state
  const [chainTarget, setChainTarget] = useState<ToolId>('compress');

  // Thumbnail state (Remove, Remove Blanks, Extract, Organize, Rotate)
  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [inkCoverages, setInkCoverages] = useState<number[]>([]);
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());
  const [orgPlan, setOrgPlan] = useState<OrganizedPageItem[]>([]);
  const [pageRotations, setPageRotations] = useState<Record<number, number>>({});
  const [blankThreshold, setBlankThreshold] = useState(0.5);

  // Split & Reverse/Interleave options
  const [splitMode, setSplitMode] = useState<'ranges' | 'fixed' | 'all'>('ranges');
  const [splitRanges, setSplitRanges] = useState('1-2; 3-4');
  const [splitStep, setSplitStep] = useState(1);
  const [splitMaxMb, setSplitMaxMb] = useState(5);
  const [extractAsZip, setExtractAsZip] = useState(false);
  const [reverseMode, setReverseMode] = useState<'reverse' | 'interleave'>('reverse');
  const [reverseSecondPdf, setReverseSecondPdf] = useState(true);

  // Scan to PDF state
  const [scans, setScans] = useState<string[]>([]);
  const [cameraActive, setCameraActive] = useState(false);
  const [scanContrast, setScanContrast] = useState(true);
  const [scanGrayscale, setScanGrayscale] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Optimize options
  const [compressLevel, setCompressLevel] = useState<CompressionLevel>('recommended');
  const [compressTargetMb, setCompressTargetMb] = useState(2);
  const [ocrLang, setOcrLang] = useState('eng');

  // Convert options
  const [imgPageSize, setImgPageSize] = useState<PageSizeOption>('a4');
  const [imgOrientation, setImgOrientation] = useState<OrientationOption>('portrait');
  const [imgMargin, setImgMargin] = useState(20);
  const [htmlCode, setHtmlCode] = useState(
    '<h1>Hello from pdfsareok.</h1>\n<p>Paste any HTML or upload an .html file to convert it into a crisp PDF document.</p>'
  );
  const [markdownCode, setMarkdownCode] = useState(
    '# Project Summary\n\nWrite or drop a `.md` file to generate a clean PDF.\n\n## Key Points\n\n- **100% client-side** processing\n- Supports headings, lists, `inline code`, code blocks, and tables\n\n| Feature | Status |\n| --- | --- |\n| Privacy | Local only |\n| Format | A4 PDF |\n'
  );
  const [pdfToImgFormat, setPdfToImgFormat] = useState<'jpeg' | 'png'>('jpeg');
  const [pdfToImgScale, setPdfToImgScale] = useState(2);
  const [extractImgFormat, setExtractImgFormat] = useState<'png' | 'jpeg'>('png');
  const [extractImgMinDim, setExtractImgMinDim] = useState(24);
  const [pdfToWordFormat, setPdfToWordFormat] = useState<'docx' | 'doc'>('docx');
  const [convertOcrFallback, setConvertOcrFallback] = useState(false);
  const [convertOcrLang, setConvertOcrLang] = useState('eng');
  const [pdfToTextFormat, setPdfToTextFormat] = useState<'txt' | 'json'>('txt');
  const [pdfToTextSeparators, setPdfToTextSeparators] = useState(true);

  // Edit & Layout options
  const [globalRotation, setGlobalRotation] = useState(0);
  const [numPosition, setNumPosition] = useState<PageNumberPosition>('bottom-center');
  const [numFormat, setNumFormat] = useState<PageNumberFormat>('page-n-of-total');
  const [numStart, setNumStart] = useState(1);
  const [numFontSize, setNumFontSize] = useState(10);
  const [numSkipFirst, setNumSkipFirst] = useState(false);
  const [hfHeaderLeft, setHfHeaderLeft] = useState('{filename}');
  const [hfHeaderCenter, setHfHeaderCenter] = useState('');
  const [hfHeaderRight, setHfHeaderRight] = useState('{date}');
  const [hfFooterLeft, setHfFooterLeft] = useState('');
  const [hfFooterCenter, setHfFooterCenter] = useState('Page {page} of {total}');
  const [hfFooterRight, setHfFooterRight] = useState('');
  const [hfFontSize, setHfFontSize] = useState(9);
  const [hfMargin, setHfMargin] = useState(28);
  const [hfColor, setHfColor] = useState('#3f3f46');
  const [hfSkipFirst, setHfSkipFirst] = useState(false);
  const [hfDividerLine, setHfDividerLine] = useState(true);
  const [wmMode, setWmMode] = useState<'text' | 'image'>('text');
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmImageFile, setWmImageFile] = useState<File | null>(null);
  const [wmOpacity, setWmOpacity] = useState(0.25);
  const [wmRotation, setWmRotation] = useState(45);
  const [wmFontSize, setWmFontSize] = useState(44);
  const [wmColor, setWmColor] = useState('#71717a');
  const [wmMosaic, setWmMosaic] = useState(false);

  // Resize, N-Up, Booklet, Grayscale, Flatten, Metadata state
  const [resizeTarget, setResizeTarget] = useState<SheetSizeOption | 'custom'>('a4');
  const [resizeCustomW, setResizeCustomW] = useState(210);
  const [resizeCustomH, setResizeCustomH] = useState(297);
  const [resizeOrientation, setResizeOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [resizeFitMode, setResizeFitMode] = useState<'contain' | 'cover' | 'stretch'>('contain');
  const [resizeMargin, setResizeMargin] = useState(0);
  const [nupPages, setNupPages] = useState<2 | 4 | 6 | 9>(2);
  const [nupSheetSize, setNupSheetSize] = useState<'a4' | 'letter'>('a4');
  const [nupOrientation, setNupOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [nupMargin, setNupMargin] = useState(16);
  const [nupBorders, setNupBorders] = useState(true);
  const [bookletSheetSize, setBookletSheetSize] = useState<'a4' | 'letter'>('a4');
  const [bookletBinding, setBookletBinding] = useState<'left' | 'right'>('left');
  const [bookletFoldLine, setBookletFoldLine] = useState(true);
  const [colorMode, setColorMode] = useState<ColorTransformMode>('grayscale');
  const [colorScale, setColorScale] = useState(1.75);
  const [flattenMode, setFlattenMode] = useState<'forms' | 'full'>('forms');
  const [flattenScale, setFlattenScale] = useState(2);
  const [metaMode, setMetaMode] = useState<'strip' | 'edit'>('strip');
  const [metaRemoveXmp, setMetaRemoveXmp] = useState(true);
  const [metaFields, setMetaFields] = useState<PdfMetadataFields>({
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: ''
  });

  // Interactive canvas state
  const [currentPage, setCurrentPage] = useState(1);
  const [cropMargins, setCropMargins] = useState({ top: 5, right: 5, bottom: 5, left: 5 });
  const [cropAllPages, setCropAllPages] = useState(true);
  const [editTool, setEditTool] = useState<'text' | 'rect' | 'highlight' | 'draw' | 'image'>('text');
  const [editColor, setEditColor] = useState('#e11d48');
  const [editFontSize, setEditFontSize] = useState(16);
  const [editTextValue, setEditTextValue] = useState('Annotation');
  const [editImageDataUrl, setEditImageDataUrl] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<CanvasAnnotation[]>([]);

  // PDF Forms state
  const [formFields, setFormFields] = useState<DetectedFormField[]>([]);
  const [newFields, setNewFields] = useState<NewFormFieldSpec[]>([]);
  const [newFieldName, setNewFieldName] = useState('full_name');
  const [newFieldType, setNewFieldType] = useState<'text' | 'checkbox'>('text');
  const [newFieldPage, setNewFieldPage] = useState(1);
  const [flattenForm, setFlattenForm] = useState(false);

  // Security options
  const [unlockPassword, setUnlockPassword] = useState('');
  const [protectPassword, setProtectPassword] = useState('');
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(true);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [signatures, setSignatures] = useState<SignaturePlacement[]>([]);
  const [redactions, setRedactions] = useState<RedactionBox[]>([]);
  const [compareResults, setCompareResults] = useState<PageComparisonResult[]>([]);
  const [compareView, setCompareView] = useState<'side-by-side' | 'diff' | 'text'>('side-by-side');

  // Intelligence options
  const [llmProvider, setLlmProvider] = useState<LlmProvider>('offline');
  const [translateProvider, setTranslateProvider] = useState<'free-api' | 'gemini' | 'openai' | 'groq'>('free-api');
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('pdfsareok_api_key') || '');
  const [summaryLength, setSummaryLength] = useState<'short' | 'medium' | 'detailed'>('medium');
  const [targetLang, setTargetLang] = useState('es');
  const [mdPageHeaders, setMdPageHeaders] = useState(true);

  // Batch A/B/C new tool state
  const [splitHalfDir, setSplitHalfDir] = useState<'vertical' | 'horizontal'>('vertical');
  const [splitHalfRatio, setSplitHalfRatio] = useState(50);
  const [splitHalfGutter, setSplitHalfGutter] = useState(0);
  const [splitHalfRtl, setSplitHalfRtl] = useState(false);

  const [whiteoutFillColor, setWhiteoutFillColor] = useState('#ffffff');
  const [whiteoutReplacementText, setWhiteoutReplacementText] = useState('');
  const [whiteoutTextColor, setWhiteoutTextColor] = useState('#18181b');
  const [whiteoutFontSize, setWhiteoutFontSize] = useState(12);
  const [whiteouts, setWhiteouts] = useState<WhiteoutBox[]>([]);

  const [rmWmAnns, setRmWmAnns] = useState(true);
  const [rmWmLayers, setRmWmLayers] = useState(true);
  const [rmWmLightBg, setRmWmLightBg] = useState(false);
  const [rmWmThreshold, setRmWmThreshold] = useState(200);

  const [txtRtfContent, setTxtRtfContent] = useState(
    'Paste plain text or drop a .txt / .rtf file here to format it into a crisp PDF.'
  );
  const [txtFontFamily, setTxtFontFamily] = useState<'helvetica' | 'times' | 'courier'>('helvetica');
  const [txtFontSize, setTxtFontSize] = useState(11);
  const [txtLineSpacing, setTxtLineSpacing] = useState(1.45);
  const [txtMargin, setTxtMargin] = useState(44);
  const [txtPageSize, setTxtPageSize] = useState<'a4' | 'letter'>('a4');

  const [epubTitle, setEpubTitle] = useState('');
  const [epubAuthor, setEpubAuthor] = useState('');
  const [htmlExportMode, setHtmlExportMode] = useState<'semantic' | 'visual'>('semantic');
  const [csvDelimiter, setCsvDelimiter] = useState<',' | ';' | '\t'>(',');
  const [csvIncludePageCol, setCsvIncludePageCol] = useState(false);

  const [bookmarksList, setBookmarksList] = useState<PdfBookmarkItem[]>([]);
  const [bookmarkAction, setBookmarkAction] = useState<'save' | 'split'>('save');
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmPage, setNewBmPage] = useState(1);

  const [batesPrefix, setBatesPrefix] = useState('DOC-');
  const [batesSuffix, setBatesSuffix] = useState('');
  const [batesStart, setBatesStart] = useState(1);
  const [batesDigits, setBatesDigits] = useState(6);
  const [batesPosition, setBatesPosition] = useState<PageNumberPosition>('bottom-right');
  const [batesFontSize, setBatesFontSize] = useState(10);
  const [batesColor, setBatesColor] = useState('#18181b');

  const [deskewMode, setDeskewMode] = useState<'auto' | 'manual'>('auto');
  const [deskewAngle, setDeskewAngle] = useState(0);
  const [deskewScale, setDeskewScale] = useState(1.75);

  const [countReport, setCountReport] = useState<MultiPdfCountReport | null>(null);

  const [blankInsertMode, setBlankInsertMode] = useState<'start' | 'end' | 'after-every' | 'custom' | 'pad-even'>('pad-even');
  const [blankInsertCount, setBlankInsertCount] = useState(1);
  const [blankCustomPos, setBlankCustomPos] = useState('1, 3');
  const [blankPageSize, setBlankPageSize] = useState<'match' | 'a4' | 'letter'>('match');

  const [bgColor, setBgColor] = useState('#fdf6e3');
  const [bgTextColor, setBgTextColor] = useState('#f4f4f5');
  const [bgScale, setBgScale] = useState(1.6);

  const [linksList, setLinksList] = useState<ExtractedPdfLink[]>([]);
  const [attachmentsList, setAttachmentsList] = useState<ExtractedPdfAttachment[]>([]);
  const [linksAction, setLinksAction] = useState<'export-links-csv' | 'strip-links' | 'export-attachments'>('export-links-csv');

  const [stampKind, setStampKind] = useState<'qr' | 'rubber'>('qr');
  const [qrPayload, setQrPayload] = useState('https://pdfsareok.arjunramphal.dev');
  const [qrColor, setQrColor] = useState('#18181b');
  const [rubberText, setRubberText] = useState('APPROVED');
  const [rubberColor, setRubberColor] = useState('#dc2626');
  const [rubberIncludeDate, setRubberIncludeDate] = useState(true);
  const [stampSizePct, setStampSizePct] = useState(18);
  const [stampRotation, setStampRotation] = useState(0);
  const [stampAllPages, setStampAllPages] = useState(false);
  const [activeStampDataUrl, setActiveStampDataUrl] = useState<string | null>(null);
  const [placedStamps, setPlacedStamps] = useState<StampOverlayItem[]>([]);

  // Cleanup webcam on unmount
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Load thumbnails or form fields when primary PDF file changes
  useEffect(() => {
    const file = files[0];
    setOutput(null);
    setError('');
    setCompareResults([]);
    setCurrentPage(1);
    setAnnotations([]);
    setSignatures([]);
    setRedactions([]);
    setWhiteouts([]);
    setPlacedStamps([]);
    setCountReport(null);
    setBookmarksList([]);
    setLinksList([]);
    setAttachmentsList([]);
    setSelectedPages(new Set());
    setPageRotations({});
    setInkCoverages([]);
    setInspectorInfo(null);

    if (!file) {
      setThumbnails([]);
      setOrgPlan([]);
      setFormFields([]);
      return;
    }

    if (tool.id === 'html-to-pdf' && file.name.match(/\.html?$/i)) {
      file.text().then(setHtmlCode);
      return;
    }

    if (tool.id === 'markdown-to-pdf' && file.name.match(/\.(md|markdown|txt)$/i)) {
      file.text().then(setMarkdownCode);
      return;
    }

    if (tool.id === 'txt-rtf-to-pdf' && file.name.match(/\.(txt|rtf)$/i)) {
      file.text().then(setTxtRtfContent);
      return;
    }

    if (tool.id === 'scan-to-pdf') {
      Promise.all(
        files.map(
          (f) =>
            new Promise<string>((res) => {
              const r = new FileReader();
              r.onload = () => res(String(r.result));
              r.readAsDataURL(f);
            })
        )
      ).then((urls) => setScans((prev) => [...prev, ...urls]));
      return;
    }

    if (tool.id === 'remove-blank-pages') {
      scanBlankPages(file, blankThreshold)
        .then((res) => {
          setThumbnails(res.thumbnails);
          setInkCoverages(res.inkCoveragePct);
          setSelectedPages(new Set(res.flaggedIndices));
        })
        .catch(() => setError('Could not scan PDF pages for blanks. Is the file password-protected?'));
      return;
    }

    if (THUMBNAIL_TOOLS.has(tool.id)) {
      renderPdfThumbnails(file)
        .then(({ thumbnails: thumbs }) => {
          setThumbnails(thumbs);
          setOrgPlan(thumbs.map((_, idx) => ({ originalIndex: idx, rotation: 0 })));
        })
        .catch(() => setError('Could not render PDF thumbnails. Is the file password-protected?'));
    }

    if (tool.id === 'pdf-forms') {
      inspectPdfForms(file)
        .then(setFormFields)
        .catch(() => setFormFields([]));
    }

    if (tool.id === 'metadata') {
      inspectPdfDocument(file)
        .then((info) => {
          setMetaFields({
            title: info.title,
            author: info.author,
            subject: info.subject,
            keywords: info.keywords,
            creator: info.creator,
            producer: info.producer
          });
        })
        .catch(() => {
          // ignore unreadable metadata
        });
    }

    if (tool.id === 'bookmarks') {
      extractPdfBookmarks(file)
        .then(setBookmarksList)
        .catch(() => setBookmarksList([]));
    }

    if (tool.id === 'links-attachments') {
      inspectLinksAndAttachments(file)
        .then(({ links, attachments }) => {
          setLinksList(links);
          setAttachmentsList(attachments);
        })
        .catch(() => {
          setLinksList([]);
          setAttachmentsList([]);
        });
    }
  }, [files, tool.id]);

  // Keep QR code / rubber stamp preview PNG synced automatically
  useEffect(() => {
    if (tool.id !== 'qr-stamp') return;
    let cancelled = false;
    if (stampKind === 'qr') {
      if (!qrPayload.trim()) {
        setActiveStampDataUrl(null);
        return;
      }
      generateQrDataUrl(qrPayload, qrColor)
        .then((url) => {
          if (!cancelled) setActiveStampDataUrl(url);
        })
        .catch(() => {
          if (!cancelled) setActiveStampDataUrl(null);
        });
    } else {
      setActiveStampDataUrl(generateRubberStampDataUrl(rubberText, rubberColor, rubberIncludeDate));
    }
    return () => {
      cancelled = true;
    };
  }, [tool.id, stampKind, qrPayload, qrColor, rubberText, rubberColor, rubberIncludeDate]);

  // Re-evaluate flagged blank pages when threshold slider moves
  useEffect(() => {
    if (tool.id === 'remove-blank-pages' && inkCoverages.length > 0) {
      const flagged = inkCoverages
        .map((pct, idx) => (pct <= blankThreshold ? idx : -1))
        .filter((i) => i >= 0);
      setSelectedPages(new Set(flagged));
    }
  }, [blankThreshold, inkCoverages, tool.id]);

  // Update files if parent passes new initialFiles (tool chaining)
  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      setFiles(initialFiles);
    }
  }, [initialFiles]);

  const openInspector = async () => {
    const primary = files[0];
    if (!primary) return;
    setInspectorOpen(true);
    setInspectorLoading(true);
    try {
      const info = await inspectPdfDocument(primary);
      setInspectorInfo(info);
    } catch {
      setInspectorInfo(null);
    } finally {
      setInspectorLoading(false);
    }
  };

  if (tool.id === 'workflows') {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All tools
          </button>
          <div>
            <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{tool.name}</h1>
            <p className="text-xs text-zinc-500">{tool.description}</p>
          </div>
        </div>
        <WorkflowBuilder />
      </div>
    );
  }

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
    } catch {
      setError('Camera access denied or unavailable. You can still upload scan photos below.');
    }
  };

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const c = document.createElement('canvas');
    c.width = video.videoWidth || 1280;
    c.height = video.videoHeight || 720;
    c.getContext('2d')!.drawImage(video, 0, 0);
    setScans((prev) => [...prev, c.toDataURL('image/jpeg', 0.92)]);
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  const runSingleFile = async (
    target: File,
    reportProgress: (pct: number) => void
  ): Promise<ProcessedOutput | null> => {
    switch (tool.id) {
      case 'split':
        return await splitPdf(target, splitMode, splitRanges, splitStep, reportProgress);
      case 'split-in-half':
        return await splitPdfInHalf(
          target,
          {
            direction: splitHalfDir,
            splitRatioPct: splitHalfRatio,
            gutterPct: splitHalfGutter,
            rtlOrder: splitHalfRtl
          },
          reportProgress
        );
      case 'split-by-size':
        return await splitPdfBySize(target, splitMaxMb, reportProgress);
      case 'remove-pages':
        return await removePagesFromPdf(target, Array.from(selectedPages), reportProgress);
      case 'remove-blank-pages':
        if (selectedPages.size === 0) {
          throw new Error('No blank pages selected for removal. Increase the threshold or click pages to mark them.');
        }
        return await removePagesFromPdf(target, Array.from(selectedPages), reportProgress);
      case 'add-blank-pages':
        return await addBlankPagesToPdf(
          target,
          {
            mode: blankInsertMode,
            count: blankInsertCount,
            customPositions: blankCustomPos,
            pageSize: blankPageSize
          },
          reportProgress
        );
      case 'bookmarks':
        return bookmarkAction === 'split'
          ? await splitPdfByBookmarks(target, bookmarksList, reportProgress)
          : await savePdfBookmarks(target, bookmarksList, reportProgress);
      case 'extract-pages':
        return await extractPagesFromPdf(
          target,
          Array.from(selectedPages).sort((a, b) => a - b),
          extractAsZip,
          reportProgress
        );
      case 'organize':
        return await organizePdf(target, orgPlan, reportProgress);
      case 'compress':
        return await compressPdf(target, compressLevel, reportProgress, compressTargetMb);
      case 'repair':
        return await repairPdf(target, reportProgress);
      case 'deskew-pdf':
        return await deskewPdf(
          target,
          { mode: deskewMode, manualAngle: deskewAngle, scale: deskewScale },
          reportProgress
        );
      case 'ocr':
        return await ocrPdf(target, ocrLang, (p, s) => {
          reportProgress(p);
          if (s) setStatusText(s);
        });
      case 'word-to-pdf':
        return await wordToPdf(target, reportProgress);
      case 'powerpoint-to-pdf':
        return await powerpointToPdf(target, reportProgress);
      case 'excel-to-pdf':
        return await excelToPdf(target, reportProgress);
      case 'epub-to-pdf':
        return await epubToPdf(target, reportProgress);
      case 'pdf-to-jpg':
        return await pdfToImages(target, pdfToImgFormat, pdfToImgScale, reportProgress);
      case 'extract-images':
        return await extractImagesFromPdf(target, extractImgFormat, extractImgMinDim, reportProgress);
      case 'pdf-to-word':
        return await pdfToWord(target, pdfToWordFormat, reportProgress, {
          ocrFallback: convertOcrFallback,
          ocrLang: convertOcrLang
        });
      case 'pdf-to-powerpoint':
        return await pdfToPowerpoint(target, reportProgress);
      case 'pdf-to-excel':
        return await pdfToExcel(target, reportProgress, {
          ocrFallback: convertOcrFallback,
          ocrLang: convertOcrLang
        });
      case 'pdf-to-csv':
        return await pdfToCsv(target, csvDelimiter, csvIncludePageCol, reportProgress);
      case 'pdf-to-html':
        return await pdfToHtml(target, htmlExportMode, reportProgress);
      case 'pdf-to-epub':
        return await pdfToEpub(target, { title: epubTitle, author: epubAuthor }, reportProgress);
      case 'pdf-to-text':
        return await pdfToTextOrJson(target, pdfToTextFormat, pdfToTextSeparators, reportProgress);
      case 'pdf-to-pdfa':
        return await pdfToPdfA(target, reportProgress);
      case 'rotate':
        return await rotatePdf(target, files.length > 1 ? {} : pageRotations, globalRotation, reportProgress);
      case 'page-numbers':
        return await addPageNumbers(
          target,
          {
            position: numPosition,
            format: numFormat,
            startNumber: numStart,
            fontSize: numFontSize,
            margin: 24,
            color: '#3f3f46',
            skipFirst: numSkipFirst
          },
          reportProgress
        );
      case 'header-footer':
        return await addHeaderFooter(
          target,
          {
            headerLeft: hfHeaderLeft,
            headerCenter: hfHeaderCenter,
            headerRight: hfHeaderRight,
            footerLeft: hfFooterLeft,
            footerCenter: hfFooterCenter,
            footerRight: hfFooterRight,
            fontSize: hfFontSize,
            margin: hfMargin,
            color: hfColor,
            skipFirst: hfSkipFirst,
            dividerLine: hfDividerLine
          },
          reportProgress
        );
      case 'watermark':
        return await addWatermark(
          target,
          {
            mode: wmMode,
            text: wmText,
            imageFile: wmImageFile,
            opacity: wmOpacity,
            rotation: wmRotation,
            fontSize: wmFontSize,
            color: wmColor,
            mosaic: wmMosaic
          },
          reportProgress
        );
      case 'remove-watermark':
        return await removeWatermarkFromPdf(
          target,
          {
            stripAnnotations: rmWmAnns,
            stripWatermarkLayers: rmWmLayers,
            cleanLightBackground: rmWmLightBg,
            lightThreshold: rmWmThreshold,
            scale: 1.75
          },
          reportProgress
        );
      case 'crop':
        return await cropPdf(target, cropMargins, cropAllPages ? 'all' : currentPage - 1, reportProgress);
      case 'resize-pages':
        return await resizePagesPdf(
          target,
          {
            targetSize: resizeTarget,
            customWidthMm: resizeCustomW,
            customHeightMm: resizeCustomH,
            orientation: resizeOrientation,
            fitMode: resizeFitMode,
            marginPt: resizeMargin
          },
          reportProgress
        );
      case 'nup':
        return await nupPdf(
          target,
          {
            pagesPerSheet: nupPages,
            sheetSize: nupSheetSize,
            orientation: nupOrientation,
            marginPt: nupMargin,
            drawBorders: nupBorders
          },
          reportProgress
        );
      case 'booklet':
        return await bookletPdf(
          target,
          {
            sheetSize: bookletSheetSize,
            binding: bookletBinding,
            drawFoldLine: bookletFoldLine
          },
          reportProgress
        );
      case 'grayscale':
        return await transformPdfColors(target, colorMode, colorScale, reportProgress);
      case 'page-background':
        return await changePageBackground(
          target,
          { backgroundColor: bgColor, textColor: bgTextColor, scale: bgScale },
          reportProgress
        );
      case 'flatten':
        return await flattenPdf(target, flattenMode, flattenScale, reportProgress);
      case 'whiteout-pdf':
        return await whiteoutPdf(target, whiteouts, reportProgress);
      case 'qr-stamp':
        return await applyStampsToPdf(target, placedStamps, stampAllPages, reportProgress);
      case 'edit-pdf':
        return await applyEditsToPdf(target, annotations, reportProgress);
      case 'pdf-forms':
        return await savePdfForms(target, formFields, newFields, flattenForm, reportProgress);
      case 'unlock':
        return await unlockPdf(target, unlockPassword, reportProgress);
      case 'protect':
        return await protectPdf(
          target,
          protectPassword,
          protectPassword,
          allowPrinting,
          allowCopying,
          reportProgress
        );
      case 'metadata':
        return await updatePdfMetadata(target, metaMode, metaFields, metaRemoveXmp, reportProgress);
      case 'links-attachments':
        return await exportLinksOrAttachments(target, linksAction, reportProgress);
      case 'sign':
        return await signPdf(target, signatures, reportProgress);
      case 'redact':
        return await redactPdf(target, redactions, reportProgress);
      case 'ai-summarizer':
        return await summarizePdf(target, llmProvider, apiKey, summaryLength, reportProgress);
      case 'translate-pdf':
        return await translatePdf(target, targetLang, translateProvider, apiKey, reportProgress);
      case 'pdf-to-markdown':
        return await pdfToMarkdown(target, mdPageHeaders, reportProgress);
      default:
        return null;
    }
  };

  const handleRun = async () => {
    setProcessing(true);
    setProgress(5);
    setStatusText('Processing locally...');
    setError('');
    setOutput(null);

    if (apiKey) localStorage.setItem('pdfsareok_api_key', apiKey);

    try {
      let res: ProcessedOutput | null = null;
      const primary = files[0];

      if (tool.id === 'merge') {
        if (files.length < 2) throw new Error('Select at least 2 PDF files to merge.');
        res = await mergePdfs(files, setProgress);
      } else if (tool.id === 'reverse-interleave') {
        res = await reverseOrInterleavePdf(files, reverseMode, reverseSecondPdf, setProgress);
      } else if (tool.id === 'bates-numbering') {
        res = await batesNumberPdfs(
          files,
          {
            prefix: batesPrefix,
            suffix: batesSuffix,
            startNumber: batesStart,
            digits: batesDigits,
            position: batesPosition,
            fontSize: batesFontSize,
            margin: 24,
            color: batesColor
          },
          setProgress
        );
      } else if (tool.id === 'word-page-counter') {
        const rep = await countMultiplePdfs(files, setProgress);
        setCountReport(rep);
        res = {
          blob: rep.csvBlob,
          filename: `pdf_word_page_counts_${rep.totalFiles}_files.csv`,
          originalSize: rep.totalBytes,
          summary: `Counted ${rep.totalPages.toLocaleString()} pages and ${rep.totalWords.toLocaleString()} words across ${rep.totalFiles} PDF(s).`
        };
      } else if (tool.id === 'scan-to-pdf') {
        res = await scanImagesToPdf(scans, scanContrast, scanGrayscale, setProgress);
      } else if (tool.id === 'jpg-to-pdf' || tool.id === 'heic-to-pdf') {
        if (files.length === 0) throw new Error('Upload one or more images.');
        res = await richImagesToPdf(files, imgPageSize, imgOrientation, imgMargin, setProgress);
      } else if (tool.id === 'html-to-pdf') {
        res = await htmlToPdf(
          htmlCode,
          primary ? `${primary.name.replace(/\.[^.]+$/, '')}.pdf` : 'document.pdf',
          setProgress
        );
      } else if (tool.id === 'markdown-to-pdf') {
        res = await markdownToPdf(
          markdownCode,
          primary ? `${primary.name.replace(/\.[^.]+$/, '')}.pdf` : 'document.pdf',
          setProgress
        );
      } else if (tool.id === 'txt-rtf-to-pdf') {
        res = await txtOrRtfToPdf(
          txtRtfContent,
          {
            filename: primary ? primary.name : 'document.txt',
            isRtf: Boolean(primary?.name.toLowerCase().endsWith('.rtf')),
            fontFamily: txtFontFamily,
            fontSize: txtFontSize,
            lineSpacing: txtLineSpacing,
            marginPt: txtMargin,
            pageSize: txtPageSize
          },
          setProgress
        );
      } else if (tool.id === 'compare') {
        if (files.length < 2) throw new Error('Upload 2 PDF files to compare.');
        const cmp = await comparePdfs(files[0], files[1], setProgress);
        setCompareResults(cmp);
      } else if (tool.batchable && files.length > 1) {
        // Batch Processing Mode -> single ZIP output
        const zip = new JSZip();
        let totalOriginal = 0;
        const usedNames = new Set<string>();
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          totalOriginal += f.size;
          setStatusText(`Batch ${i + 1} / ${files.length}: ${f.name}`);
          const singleOut = await runSingleFile(f, (p) => {
            setProgress(Math.round(((i + p / 100) / files.length) * 90));
          });
          if (singleOut) {
            let entryName = singleOut.filename;
            let suffix = 2;
            while (usedNames.has(entryName)) {
              const dot = singleOut.filename.lastIndexOf('.');
              entryName =
                dot > 0
                  ? `${singleOut.filename.slice(0, dot)}_${suffix}${singleOut.filename.slice(dot)}`
                  : `${singleOut.filename}_${suffix}`;
              suffix++;
            }
            usedNames.add(entryName);
            zip.file(entryName, await singleOut.blob.arrayBuffer());
          }
        }
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        setProgress(100);
        res = {
          blob: zipBlob,
          filename: `${tool.id}_batch_${files.length}_files.zip`,
          originalSize: totalOriginal,
          summary: `Batch processed ${files.length} PDF files into a single ZIP archive.`
        };
      } else {
        if (!primary) throw new Error('Upload a file first.');
        res = await runSingleFile(primary, setProgress);
      }

      if (res) setOutput(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while processing.');
    } finally {
      setProcessing(false);
      setStatusText('');
    }
  };

  const canRun =
    tool.id === 'html-to-pdf'
      ? htmlCode.trim().length > 0
      : tool.id === 'markdown-to-pdf'
        ? markdownCode.trim().length > 0
        : tool.id === 'txt-rtf-to-pdf'
          ? txtRtfContent.trim().length > 0
          : tool.id === 'scan-to-pdf'
            ? scans.length > 0
            : tool.id === 'merge' ||
                tool.id === 'compare' ||
                (tool.id === 'reverse-interleave' && reverseMode === 'interleave')
              ? files.length >= 2
              : files.length > 0;

  const primaryIsPdf = Boolean(
    files[0] && (files[0].type === 'application/pdf' || files[0].name.toLowerCase().endsWith('.pdf'))
  );
  const outputIsPdf = Boolean(
    output && (output.blob.type === 'application/pdf' || output.filename.toLowerCase().endsWith('.pdf'))
  );

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All tools
          </button>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              {tool.name}
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{tool.description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {primaryIsPdf && (
            <button
              type="button"
              onClick={openInspector}
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition hover:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-500"
            >
              <Info className="h-3 w-3" /> Inspect PDF
            </button>
          )}
          {tool.batchable && (
            <span className="rounded-full border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
              {files.length > 1 ? `batch (${files.length} -> ZIP)` : 'batch-ready'}
            </span>
          )}
          <span className="rounded-full border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
            local-only
          </span>
        </div>
      </div>

      {/* Main 2-column workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Input / Visual Workspace */}
        <div className="space-y-5 lg:col-span-8">
          {tool.id === 'html-to-pdf' ? (
            <div className="space-y-3">
              <DropZone
                accept={tool.accept}
                files={files}
                onFilesChange={setFiles}
                label="Drop an .html file, or edit HTML directly below"
              />
              <textarea
                value={htmlCode}
                onChange={(e) => setHtmlCode(e.target.value)}
                rows={12}
                className="w-full rounded-xl border border-zinc-200 bg-white p-4 font-mono text-xs text-zinc-800 focus:border-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              />
            </div>
          ) : tool.id === 'markdown-to-pdf' ? (
            <div className="space-y-3">
              <DropZone
                accept={tool.accept}
                files={files}
                onFilesChange={setFiles}
                label="Drop a .md file, or write Markdown directly below"
              />
              <textarea
                value={markdownCode}
                onChange={(e) => setMarkdownCode(e.target.value)}
                rows={14}
                className="w-full rounded-xl border border-zinc-200 bg-white p-4 font-mono text-xs text-zinc-800 focus:border-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              />
            </div>
          ) : tool.id === 'txt-rtf-to-pdf' ? (
            <div className="space-y-3">
              <DropZone
                accept={tool.accept}
                files={files}
                onFilesChange={setFiles}
                label="Drop a .txt or .rtf file, or paste text directly below"
              />
              <textarea
                value={txtRtfContent}
                onChange={(e) => setTxtRtfContent(e.target.value)}
                rows={14}
                className="w-full rounded-xl border border-zinc-200 bg-white p-4 font-mono text-xs text-zinc-800 focus:border-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              />
            </div>
          ) : (
            <DropZone
              accept={tool.accept}
              multiple={Boolean(tool.multiple || tool.batchable)}
              files={files}
              onFilesChange={setFiles}
              label={
                tool.id === 'compare'
                  ? 'Drop 2 PDF files to compare (Original first, Revised second)'
                  : tool.id === 'reverse-interleave'
                    ? reverseMode === 'interleave'
                      ? 'Drop 2 PDFs to interleave (Odd pages first, Even pages second)'
                      : 'Drop a PDF file to reverse its page order'
                    : tool.id === 'bates-numbering'
                      ? 'Drop one or multiple PDFs for continuous sequential Bates numbering'
                      : tool.id === 'word-page-counter'
                        ? 'Drop 1 to 100+ PDF files to count pages, words, and reading time'
                        : tool.id === 'heic-to-pdf'
                          ? 'Drop HEIC, TIFF, SVG, WebP, PNG, or JPG images here'
                          : tool.batchable
                            ? 'Drop one PDF, or multiple PDFs for batch ZIP processing'
                            : tool.multiple
                              ? `Drop ${tool.name.includes('JPG') ? 'images' : 'files'} here or click to browse`
                              : 'Drop your file here or click to browse'
              }
            />
          )}

          {/* Scan to PDF camera & captures */}
          {tool.id === 'scan-to-pdf' && (
            <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Camera Scanner ({scans.length} captured)
                </span>
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:border-zinc-900 dark:border-zinc-700"
                  >
                    <Camera className="h-3.5 w-3.5" /> Open Camera
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={captureFrame}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
                    >
                      Capture Page
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs dark:border-zinc-700"
                    >
                      Stop
                    </button>
                  </div>
                )}
              </div>
              {cameraActive && (
                <video ref={videoRef} autoPlay playsInline className="w-full rounded-lg bg-black" />
              )}
              {scans.length > 0 && (
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {scans.map((src, i) => (
                    <div key={i} className="relative overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
                      <img src={src} alt={`Scan ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setScans((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute top-1 right-1 rounded bg-black/70 p-1 text-white"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Visual Thumbnail Grid (Remove / Extract / Rotate / Organize) */}
          {THUMBNAIL_TOOLS.has(tool.id) && thumbnails.length > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <p className="mb-3 text-xs text-zinc-500">
                {tool.id === 'remove-pages' && 'Click pages to mark them for removal.'}
                {tool.id === 'remove-blank-pages' &&
                  `Detected ${selectedPages.size} blank page(s) at <= ${blankThreshold}% ink coverage. Click any page to toggle removal.`}
                {tool.id === 'extract-pages' && 'Click pages to select them for extraction.'}
                {tool.id === 'rotate' && 'Click any page to rotate it 90° clockwise.'}
                {tool.id === 'organize' && 'Reorder, rotate, or delete individual pages.'}
              </p>

              {tool.id === 'organize' ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {orgPlan.map((item, idx) => (
                    <div
                      key={`${item.originalIndex}-${idx}`}
                      className="flex flex-col items-center rounded-lg border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <img
                        src={thumbnails[item.originalIndex]}
                        alt={`Page ${item.originalIndex + 1}`}
                        className="h-32 w-auto rounded object-contain transition-transform"
                        style={{ transform: `rotate(${item.rotation}deg)` }}
                      />
                      <span className="mt-1.5 font-mono text-[10px] text-zinc-500">
                        #{idx + 1} (orig {item.originalIndex + 1})
                      </span>
                      <div className="mt-1.5 flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const copy = [...orgPlan];
                            [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                            setOrgPlan(copy);
                          }}
                          className="rounded p-1 hover:bg-zinc-200 disabled:opacity-30 dark:hover:bg-zinc-800"
                        >
                          <MoveLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const copy = [...orgPlan];
                            copy[idx] = { ...copy[idx], rotation: (copy[idx].rotation + 90) % 360 };
                            setOrgPlan(copy);
                          }}
                          className="rounded p-1 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                        >
                          <RotateCw className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orgPlan.length - 1}
                          onClick={() => {
                            const copy = [...orgPlan];
                            [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                            setOrgPlan(copy);
                          }}
                          className="rounded p-1 hover:bg-zinc-200 disabled:opacity-30 dark:hover:bg-zinc-800"
                        >
                          <MoveRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrgPlan((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {thumbnails.map((thumb, idx) => {
                    const isSelected = selectedPages.has(idx);
                    const rot = ((pageRotations[idx] || 0) + globalRotation) % 360;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          if (tool.id === 'rotate') {
                            setPageRotations((prev) => ({
                              ...prev,
                              [idx]: ((prev[idx] || 0) + 90) % 360
                            }));
                          } else {
                            setSelectedPages((prev) => {
                              const next = new Set(prev);
                              if (next.has(idx)) next.delete(idx);
                              else next.add(idx);
                              return next;
                            });
                          }
                        }}
                        className={`flex flex-col items-center rounded-lg border p-2 transition ${
                          isSelected
                            ? tool.id === 'remove-pages' || tool.id === 'remove-blank-pages'
                              ? 'border-rose-500 bg-rose-50/60 dark:bg-rose-950/30'
                              : 'border-zinc-900 bg-zinc-100 dark:border-zinc-200 dark:bg-zinc-800'
                            : 'border-zinc-200 bg-zinc-50 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950'
                        }`}
                      >
                        <img
                          src={thumb}
                          alt={`Page ${idx + 1}`}
                          className="h-32 w-auto rounded object-contain transition-transform"
                          style={{ transform: `rotate(${rot}deg)` }}
                        />
                        <span className="mt-1.5 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                          Page {idx + 1} {rot ? `(${rot}°)` : ''}
                        </span>
                        {tool.id === 'remove-blank-pages' && inkCoverages[idx] !== undefined && (
                          <span
                            className={`mt-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                              isSelected
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                                : 'bg-zinc-200/70 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                            }`}
                          >
                            {inkCoverages[idx]}% ink{isSelected ? ' (remove)' : ''}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Interactive Page Canvas (Edit / Sign / Redact / Crop / Whiteout / QR Stamp) */}
          {INTERACTIVE_TOOLS.has(tool.id) && files[0] && (
            <InteractivePageCanvas
              file={files[0]}
              mode={
                tool.id === 'edit-pdf'
                  ? 'edit'
                  : tool.id === 'whiteout-pdf'
                    ? 'whiteout'
                    : tool.id === 'qr-stamp'
                      ? 'stamp'
                      : (tool.id as 'sign' | 'redact' | 'crop')
              }
              editTool={editTool}
              editColor={editColor}
              editFontSize={editFontSize}
              editTextValue={editTextValue}
              editImageDataUrl={editImageDataUrl}
              annotations={annotations}
              onAnnotationsChange={setAnnotations}
              signatureDataUrl={signatureDataUrl}
              signatures={signatures}
              onSignaturesChange={setSignatures}
              redactions={redactions}
              onRedactionsChange={setRedactions}
              whiteoutFillColor={whiteoutFillColor}
              whiteoutReplacementText={whiteoutReplacementText}
              whiteoutTextColor={whiteoutTextColor}
              whiteoutFontSize={whiteoutFontSize}
              whiteouts={whiteouts}
              onWhiteoutsChange={setWhiteouts}
              stampDataUrl={activeStampDataUrl}
              stampSizePct={stampSizePct}
              stampRotation={stampRotation}
              stampAspect={stampKind === 'qr' ? 1 : rubberIncludeDate ? 520 / 180 : 520 / 140}
              stamps={placedStamps}
              onStampsChange={setPlacedStamps}
              cropMargins={cropMargins}
              currentPage={currentPage}
              onPageChange={setCurrentPage}
            />
          )}

          {/* Chat with PDF live Q&A */}
          {tool.id === 'chat-with-pdf' && files[0] && (
            <ChatWithPdfView file={files[0]} provider={llmProvider} apiKey={apiKey} />
          )}

          {/* PDF to Audio live Read Aloud */}
          {tool.id === 'pdf-to-audio' && files[0] && <AudioReaderView file={files[0]} />}

          {/* Bookmarks & Split by TOC visual list */}
          {tool.id === 'bookmarks' && files[0] && (
            <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold tracking-wider text-zinc-500 uppercase">
                  Document Bookmarks ({bookmarksList.length})
                </h3>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const detected = await autoDetectBookmarks(files[0]);
                      setBookmarksList(detected);
                    } catch {
                      setError('Could not auto-detect headings in this PDF.');
                    }
                  }}
                  className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium hover:border-zinc-900 dark:border-zinc-700"
                >
                  Auto-Detect from Headings
                </button>
              </div>
              {bookmarksList.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No bookmarks found yet. Click "Auto-Detect from Headings" or add entries on the right.
                </p>
              ) : (
                <div className="space-y-2">
                  {bookmarksList.map((bm, idx) => (
                    <div
                      key={bm.id}
                      className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <input
                        type="text"
                        value={bm.title}
                        onChange={(e) => {
                          const copy = [...bookmarksList];
                          copy[idx] = { ...copy[idx], title: e.target.value };
                          setBookmarksList(copy);
                        }}
                        className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 focus:border-zinc-300 focus:bg-white focus:outline-none dark:focus:border-zinc-700 dark:focus:bg-zinc-900"
                      />
                      <label className="flex items-center gap-1 text-[11px] text-zinc-500">
                        p.
                        <input
                          type="number"
                          min={1}
                          value={bm.pageNumber}
                          onChange={(e) => {
                            const copy = [...bookmarksList];
                            copy[idx] = { ...copy[idx], pageNumber: Math.max(1, Number(e.target.value) || 1) };
                            setBookmarksList(copy);
                          }}
                          className="w-14 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-center font-mono dark:border-zinc-700 dark:bg-zinc-900"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setBookmarksList((prev) => prev.filter((x) => x.id !== bm.id))}
                        className="rounded p-1 text-zinc-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Links & Attachments Inspector Table */}
          {tool.id === 'links-attachments' && files[0] && (
            <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
              <div>
                <h3 className="mb-2 font-semibold tracking-wider text-zinc-500 uppercase">
                  Detected Hyperlinks ({linksList.length})
                </h3>
                {linksList.length === 0 ? (
                  <p className="text-zinc-500">No clickable URI links detected.</p>
                ) : (
                  <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-zinc-200 bg-zinc-50 p-2 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
                    {linksList.map((l, i) => (
                      <div key={i} className="flex gap-2 truncate">
                        <span className="shrink-0 text-zinc-400">p.{l.pageNumber}</span>
                        <span className="truncate text-zinc-800 dark:text-zinc-200">{l.url}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <h3 className="mb-2 font-semibold tracking-wider text-zinc-500 uppercase">
                  Embedded Attachments ({attachmentsList.length})
                </h3>
                {attachmentsList.length === 0 ? (
                  <p className="text-zinc-500">No embedded file attachments detected.</p>
                ) : (
                  <ul className="space-y-1 font-mono text-[11px]">
                    {attachmentsList.map((a, i) => (
                      <li key={i} className="flex justify-between rounded bg-zinc-50 px-2.5 py-1.5 dark:bg-zinc-950">
                        <span>{a.filename}</span>
                        <span className="text-zinc-500">{formatBytes(a.size)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Multi-PDF Word & Page Counter Report */}
          {tool.id === 'word-page-counter' && countReport && (
            <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                  <p className="text-[11px] text-zinc-500">Files</p>
                  <p className="mt-0.5 text-lg font-semibold">{countReport.totalFiles}</p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                  <p className="text-[11px] text-zinc-500">Total Pages</p>
                  <p className="mt-0.5 text-lg font-semibold">{countReport.totalPages.toLocaleString()}</p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                  <p className="text-[11px] text-zinc-500">Total Words</p>
                  <p className="mt-0.5 text-lg font-semibold">{countReport.totalWords.toLocaleString()}</p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                  <p className="text-[11px] text-zinc-500">Total Size</p>
                  <p className="mt-0.5 text-lg font-semibold">{formatBytes(countReport.totalBytes)}</p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800">
                    <tr>
                      <th className="py-2 pr-3">File</th>
                      <th className="py-2 pr-3 text-right">Pages</th>
                      <th className="py-2 pr-3 text-right">Words</th>
                      <th className="py-2 pr-3 text-right">Chars</th>
                      <th className="py-2 pr-3 text-right">Read</th>
                      <th className="py-2 text-right">Size</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                    {countReport.rows.map((r, i) => (
                      <tr key={i}>
                        <td className="max-w-[200px] truncate py-2 pr-3 font-sans font-medium">{r.filename}</td>
                        <td className="py-2 pr-3 text-right">{r.pageCount}</td>
                        <td className="py-2 pr-3 text-right">{r.wordCount.toLocaleString()}</td>
                        <td className="py-2 pr-3 text-right">{r.charCount.toLocaleString()}</td>
                        <td className="py-2 pr-3 text-right">~{r.readMinutes}m</td>
                        <td className="py-2 text-right">{formatBytes(r.fileSize)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PDF Forms interactive filler/creator */}
          {tool.id === 'pdf-forms' && files[0] && (
            <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
              <h3 className="text-xs font-semibold tracking-wider text-zinc-500 uppercase">
                Detected Form Fields ({formFields.length})
              </h3>
              {formFields.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No existing AcroForm fields detected in this PDF. You can add new fillable fields on the right panel.
                </p>
              ) : (
                <div className="space-y-3">
                  {formFields.map((field, idx) => (
                    <div key={field.name} className="space-y-1">
                      <label className="block font-mono text-xs text-zinc-600 dark:text-zinc-400">
                        {field.name}
                      </label>
                      {field.type === 'checkbox' ? (
                        <input
                          type="checkbox"
                          checked={Boolean(field.value)}
                          onChange={(e) => {
                            const copy = [...formFields];
                            copy[idx] = { ...copy[idx], value: e.target.checked };
                            setFormFields(copy);
                          }}
                        />
                      ) : field.options && field.options.length > 0 ? (
                        <select
                          value={String(field.value)}
                          onChange={(e) => {
                            const copy = [...formFields];
                            copy[idx] = { ...copy[idx], value: e.target.value };
                            setFormFields(copy);
                          }}
                          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                        >
                          <option value="">Select...</option>
                          {field.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={String(field.value)}
                          onChange={(e) => {
                            const copy = [...formFields];
                            copy[idx] = { ...copy[idx], value: e.target.value };
                            setFormFields(copy);
                          }}
                          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Compare PDF Results */}
          {tool.id === 'compare' && compareResults.length > 0 && (
            <div className="space-y-4">
              <div className="flex gap-1 rounded-lg border border-zinc-200 bg-white p-1 text-xs dark:border-zinc-800 dark:bg-zinc-900">
                {(['side-by-side', 'diff', 'text'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setCompareView(v)}
                    className={`flex-1 rounded-md py-1.5 font-medium capitalize ${
                      compareView === v
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'text-zinc-500'
                    }`}
                  >
                    {v.replace('-', ' ')}
                  </button>
                ))}
              </div>
              {compareResults.map((pg) => (
                <div
                  key={pg.pageNumber}
                  className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-medium">Page {pg.pageNumber}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${
                        pg.diffPercentage > 0
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      }`}
                    >
                      {pg.diffPercentage}% visual diff
                    </span>
                  </div>
                  {compareView === 'side-by-side' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {pg.leftImage && <img src={pg.leftImage} alt="Original" className="rounded border border-zinc-200" />}
                      {pg.rightImage && <img src={pg.rightImage} alt="Revised" className="rounded border border-zinc-200" />}
                    </div>
                  )}
                  {compareView === 'diff' && pg.diffImage && (
                    <img src={pg.diffImage} alt="Pixel Diff" className="mx-auto max-h-[520px] rounded border border-zinc-200" />
                  )}
                  {compareView === 'text' && (
                    <div className="space-y-2 font-mono text-xs">
                      {pg.removedLines.length === 0 && pg.addedLines.length === 0 && (
                        <p className="text-zinc-500">No text differences detected on this page.</p>
                      )}
                      {pg.removedLines.map((l, i) => (
                        <div key={`r-${i}`} className="rounded bg-rose-50 px-2 py-1 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                          - {l}
                        </div>
                      ))}
                      {pg.addedLines.map((l, i) => (
                        <div key={`a-${i}`} className="rounded bg-emerald-50 px-2 py-1 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                          + {l}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Preview Text Output (OCR, Summary, Translation, Markdown) */}
          {output?.previewText && (
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-500 uppercase">Output Preview</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(output.previewText || '');
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                {output.previewText}
              </pre>
            </div>
          )}
        </div>

        {/* Right: Minimal Options Sidebar & Action */}
        <div className="space-y-4 lg:col-span-4">
          <div className="sticky top-20 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <h2 className="mb-4 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
              Settings
            </h2>

            <div className="space-y-4 text-sm">
              {/* Split options */}
              {tool.id === 'split' && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Split Mode</label>
                    <select
                      value={splitMode}
                      onChange={(e) => setSplitMode(e.target.value as 'ranges' | 'fixed' | 'all')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="ranges">Custom Ranges (semicolon for multiple PDFs)</option>
                      <option value="fixed">Every N Pages (ZIP)</option>
                      <option value="all">Extract Every Page Individually (ZIP)</option>
                    </select>
                  </div>
                  {splitMode === 'ranges' && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Ranges</label>
                      <input
                        type="text"
                        value={splitRanges}
                        onChange={(e) => setSplitRanges(e.target.value)}
                        placeholder="e.g. 1-3; 4-6"
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  )}
                  {splitMode === 'fixed' && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Pages per file</label>
                      <input
                        type="number"
                        min={1}
                        value={splitStep}
                        onChange={(e) => setSplitStep(Math.max(1, Number(e.target.value)))}
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  )}
                </>
              )}

              {/* Extract pages */}
              {tool.id === 'extract-pages' && (
                <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={extractAsZip}
                    onChange={(e) => setExtractAsZip(e.target.checked)}
                  />
                  Export each selected page as a separate PDF (ZIP)
                </label>
              )}

              {/* Scan to PDF */}
              {tool.id === 'scan-to-pdf' && (
                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={scanContrast}
                      onChange={(e) => setScanContrast(e.target.checked)}
                    />
                    Enhance document contrast
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={scanGrayscale}
                      onChange={(e) => setScanGrayscale(e.target.checked)}
                    />
                    Convert scans to clean black & white
                  </label>
                </div>
              )}

              {/* Split by File Size */}
              {tool.id === 'split-by-size' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Maximum Size per Part (MB)</label>
                    <input
                      type="number"
                      min={0.2}
                      max={200}
                      step={0.5}
                      value={splitMaxMb}
                      onChange={(e) => setSplitMaxMb(Math.max(0.2, Number(e.target.value) || 1))}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[1, 2, 5, 10, 25].map((mb) => (
                      <button
                        key={mb}
                        type="button"
                        onClick={() => setSplitMaxMb(mb)}
                        className={`rounded-md border px-2 py-1 font-mono text-[11px] ${
                          splitMaxMb === mb
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                            : 'border-zinc-200 dark:border-zinc-800'
                        }`}
                      >
                        {mb} MB
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Remove Blank Pages */}
              {tool.id === 'remove-blank-pages' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">
                      Blank Ink Threshold ({blankThreshold}%)
                    </label>
                    <input
                      type="range"
                      min={0.1}
                      max={5}
                      step={0.1}
                      value={blankThreshold}
                      onChange={(e) => setBlankThreshold(Number(e.target.value))}
                      className="w-full"
                    />
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Pages with &lt;= {blankThreshold}% non-white pixels are flagged automatically.
                    </p>
                  </div>
                  <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                    Marked for removal: {selectedPages.size} / {thumbnails.length} page(s)
                  </p>
                </div>
              )}

              {/* Reverse & Interleave */}
              {tool.id === 'reverse-interleave' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Mode</label>
                    <select
                      value={reverseMode}
                      onChange={(e) => setReverseMode(e.target.value as 'reverse' | 'interleave')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="reverse">Reverse Page Order (1 PDF)</option>
                      <option value="interleave">Alternate & Interleave (2 PDFs)</option>
                    </select>
                  </div>
                  {reverseMode === 'interleave' && (
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={reverseSecondPdf}
                        onChange={(e) => setReverseSecondPdf(e.target.checked)}
                      />
                      Reverse 2nd PDF order (for back-side simplex scans)
                    </label>
                  )}
                </div>
              )}

              {/* Compress PDF */}
              {tool.id === 'compress' && (
                <div className="space-y-2">
                  {(
                    [
                      ['low', 'Low (Lossless)', 'Optimizes internal streams, preserves vector text.'],
                      ['recommended', 'Recommended', 'Balanced visual quality and solid size reduction.'],
                      ['extreme', 'Extreme', 'Maximum compression for email/upload limits.'],
                      ['target-size', 'Target File Size (MB)', 'Auto-tunes quality to stay under your MB limit.']
                    ] as const
                  ).map(([id, label, desc]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCompressLevel(id)}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        compressLevel === id
                          ? 'border-zinc-900 bg-zinc-50 dark:border-zinc-200 dark:bg-zinc-800/60'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{label}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">{desc}</p>
                    </button>
                  ))}
                  {compressLevel === 'target-size' && (
                    <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950">
                      <label className="block text-zinc-500">Target Max Size (MB)</label>
                      <input
                        type="number"
                        min={0.1}
                        max={100}
                        step={0.1}
                        value={compressTargetMb}
                        onChange={(e) => setCompressTargetMb(Math.max(0.1, Number(e.target.value) || 0.5))}
                        className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
                      />
                      <div className="flex flex-wrap gap-1">
                        {[0.5, 1, 2, 5, 10].map((mb) => (
                          <button
                            key={mb}
                            type="button"
                            onClick={() => setCompressTargetMb(mb)}
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                              compressTargetMb === mb
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                                : 'border-zinc-200 dark:border-zinc-700'
                            }`}
                          >
                            {mb} MB
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* OCR PDF */}
              {tool.id === 'ocr' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Document Language</label>
                  <select
                    value={ocrLang}
                    onChange={(e) => setOcrLang(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <option value="eng">English</option>
                    <option value="afr">Afrikaans</option>
                    <option value="fra">French</option>
                    <option value="spa">Spanish</option>
                    <option value="deu">German</option>
                    <option value="por">Portuguese</option>
                  </select>
                </div>
              )}

              {/* JPG / HEIC / TIFF / SVG to PDF */}
              {(tool.id === 'jpg-to-pdf' || tool.id === 'heic-to-pdf') && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Page Size</label>
                    <select
                      value={imgPageSize}
                      onChange={(e) => setImgPageSize(e.target.value as PageSizeOption)}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="a4">A4</option>
                      <option value="letter">US Letter</option>
                      <option value="fit">Fit to Image</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Orientation</label>
                    <select
                      value={imgOrientation}
                      onChange={(e) => setImgOrientation(e.target.value as OrientationOption)}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Margin ({imgMargin}pt)</label>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      value={imgMargin}
                      onChange={(e) => setImgMargin(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              {/* PDF to JPG */}
              {tool.id === 'pdf-to-jpg' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Image Format</label>
                    <select
                      value={pdfToImgFormat}
                      onChange={(e) => setPdfToImgFormat(e.target.value as 'jpeg' | 'png')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="jpeg">JPG (Smaller)</option>
                      <option value="png">PNG (Lossless)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Quality / Scale ({pdfToImgScale}x)</label>
                    <select
                      value={pdfToImgScale}
                      onChange={(e) => setPdfToImgScale(Number(e.target.value))}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value={1}>Standard (72 DPI)</option>
                      <option value={2}>High (144 DPI)</option>
                      <option value={3}>Print (216 DPI)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Extract Images */}
              {tool.id === 'extract-images' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Output Format</label>
                    <select
                      value={extractImgFormat}
                      onChange={(e) => setExtractImgFormat(e.target.value as 'png' | 'jpeg')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="png">PNG (Lossless)</option>
                      <option value="jpeg">JPG (Smaller)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">
                      Skip tiny icons/masks (&lt; {extractImgMinDim}px)
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={150}
                      value={extractImgMinDim}
                      onChange={(e) => setExtractImgMinDim(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              {/* PDF to Word */}
              {tool.id === 'pdf-to-word' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Word Format</label>
                    <select
                      value={pdfToWordFormat}
                      onChange={(e) => setPdfToWordFormat(e.target.value as 'docx' | 'doc')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="docx">.docx (Word Modern)</option>
                      <option value="doc">.doc (Word 97-2003 Compatible)</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={convertOcrFallback}
                      onChange={(e) => setConvertOcrFallback(e.target.checked)}
                    />
                    OCR fallback for scanned pages
                  </label>
                  {convertOcrFallback && (
                    <div>
                      <label className="mb-1 block text-zinc-500">OCR Language</label>
                      <select
                        value={convertOcrLang}
                        onChange={(e) => setConvertOcrLang(e.target.value)}
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        <option value="eng">English</option>
                        <option value="afr">Afrikaans</option>
                        <option value="fra">French</option>
                        <option value="spa">Spanish</option>
                        <option value="deu">German</option>
                        <option value="por">Portuguese</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* PDF to Excel */}
              {tool.id === 'pdf-to-excel' && (
                <div className="space-y-3 text-xs">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={convertOcrFallback}
                      onChange={(e) => setConvertOcrFallback(e.target.checked)}
                    />
                    OCR fallback for scanned tables
                  </label>
                  {convertOcrFallback && (
                    <div>
                      <label className="mb-1 block text-zinc-500">OCR Language</label>
                      <select
                        value={convertOcrLang}
                        onChange={(e) => setConvertOcrLang(e.target.value)}
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        <option value="eng">English</option>
                        <option value="afr">Afrikaans</option>
                        <option value="fra">French</option>
                        <option value="spa">Spanish</option>
                        <option value="deu">German</option>
                        <option value="por">Portuguese</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* PDF to Text / JSON */}
              {tool.id === 'pdf-to-text' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Output Format</label>
                    <select
                      value={pdfToTextFormat}
                      onChange={(e) => setPdfToTextFormat(e.target.value as 'txt' | 'json')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="txt">Plain Text (.txt)</option>
                      <option value="json">Structured JSON (.json)</option>
                    </select>
                  </div>
                  {pdfToTextFormat === 'txt' && (
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={pdfToTextSeparators}
                        onChange={(e) => setPdfToTextSeparators(e.target.checked)}
                      />
                      Include page separators (`--- Page N ---`)
                    </label>
                  )}
                </div>
              )}

              {/* Header & Footer */}
              {tool.id === 'header-footer' && (
                <div className="space-y-2.5 text-xs">
                  <p className="text-[11px] text-zinc-500">
                    Tokens: <code className="font-mono">{'{page}'}</code>,{' '}
                    <code className="font-mono">{'{total}'}</code>,{' '}
                    <code className="font-mono">{'{filename}'}</code>,{' '}
                    <code className="font-mono">{'{date}'}</code>
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      value={hfHeaderLeft}
                      onChange={(e) => setHfHeaderLeft(e.target.value)}
                      placeholder="Header L"
                      className="rounded border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                    <input
                      type="text"
                      value={hfHeaderCenter}
                      onChange={(e) => setHfHeaderCenter(e.target.value)}
                      placeholder="Header C"
                      className="rounded border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                    <input
                      type="text"
                      value={hfHeaderRight}
                      onChange={(e) => setHfHeaderRight(e.target.value)}
                      placeholder="Header R"
                      className="rounded border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      value={hfFooterLeft}
                      onChange={(e) => setHfFooterLeft(e.target.value)}
                      placeholder="Footer L"
                      className="rounded border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                    <input
                      type="text"
                      value={hfFooterCenter}
                      onChange={(e) => setHfFooterCenter(e.target.value)}
                      placeholder="Footer C"
                      className="rounded border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                    <input
                      type="text"
                      value={hfFooterRight}
                      onChange={(e) => setHfFooterRight(e.target.value)}
                      placeholder="Footer R"
                      className="rounded border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-zinc-500">Font ({hfFontSize}pt)</label>
                      <input
                        type="range"
                        min={7}
                        max={16}
                        value={hfFontSize}
                        onChange={(e) => setHfFontSize(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-500">Margin ({hfMargin}pt)</label>
                      <input
                        type="range"
                        min={14}
                        max={54}
                        value={hfMargin}
                        onChange={(e) => setHfMargin(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Text Color</label>
                    <input
                      type="color"
                      value={hfColor}
                      onChange={(e) => setHfColor(e.target.value)}
                      className="h-8 w-full cursor-pointer rounded border border-zinc-300"
                    />
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={hfDividerLine}
                      onChange={(e) => setHfDividerLine(e.target.checked)}
                    />
                    Draw subtle divider rule
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={hfSkipFirst}
                      onChange={(e) => setHfSkipFirst(e.target.checked)}
                    />
                    Skip cover page (page 1)
                  </label>
                </div>
              )}

              {/* Resize Pages */}
              {tool.id === 'resize-pages' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Target Page Size</label>
                    <select
                      value={resizeTarget}
                      onChange={(e) => setResizeTarget(e.target.value as SheetSizeOption | 'custom')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="a4">A4 (210 x 297 mm)</option>
                      <option value="letter">US Letter (8.5 x 11 in)</option>
                      <option value="legal">US Legal (8.5 x 14 in)</option>
                      <option value="a3">A3 (297 x 420 mm)</option>
                      <option value="a5">A5 (148 x 210 mm)</option>
                      <option value="custom">Custom (mm)</option>
                    </select>
                  </div>
                  {resizeTarget === 'custom' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-zinc-500">Width (mm)</label>
                        <input
                          type="number"
                          min={50}
                          max={2000}
                          value={resizeCustomW}
                          onChange={(e) => setResizeCustomW(Number(e.target.value) || 210)}
                          className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-zinc-500">Height (mm)</label>
                        <input
                          type="number"
                          min={50}
                          max={2000}
                          value={resizeCustomH}
                          onChange={(e) => setResizeCustomH(Number(e.target.value) || 297)}
                          className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                        />
                      </div>
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-zinc-500">Orientation</label>
                    <select
                      value={resizeOrientation}
                      onChange={(e) =>
                        setResizeOrientation(e.target.value as 'auto' | 'portrait' | 'landscape')
                      }
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="auto">Auto (Preserve Each Page)</option>
                      <option value="portrait">Force Portrait</option>
                      <option value="landscape">Force Landscape</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Scaling Mode</label>
                    <select
                      value={resizeFitMode}
                      onChange={(e) =>
                        setResizeFitMode(e.target.value as 'contain' | 'cover' | 'stretch')
                      }
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="contain">Fit (No Cropping)</option>
                      <option value="cover">Fill (Edge-to-Edge)</option>
                      <option value="stretch">Stretch to Fill</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Margin ({resizeMargin}pt)</label>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      value={resizeMargin}
                      onChange={(e) => setResizeMargin(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              {/* N-Up Layout */}
              {tool.id === 'nup' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Pages per Sheet</label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([2, 4, 6, 9] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setNupPages(n)}
                          className={`rounded-lg border py-2 font-mono ${
                            nupPages === n
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                              : 'border-zinc-200 dark:border-zinc-800'
                          }`}
                        >
                          {n}-up
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-zinc-500">Sheet Size</label>
                      <select
                        value={nupSheetSize}
                        onChange={(e) => setNupSheetSize(e.target.value as 'a4' | 'letter')}
                        className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        <option value="a4">A4</option>
                        <option value="letter">US Letter</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-500">Orientation</label>
                      <select
                        value={nupOrientation}
                        onChange={(e) =>
                          setNupOrientation(e.target.value as 'auto' | 'portrait' | 'landscape')
                        }
                        className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        <option value="auto">Auto</option>
                        <option value="portrait">Portrait</option>
                        <option value="landscape">Landscape</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Margin ({nupMargin}pt)</label>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={nupMargin}
                      onChange={(e) => setNupMargin(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={nupBorders}
                      onChange={(e) => setNupBorders(e.target.checked)}
                    />
                    Draw thin borders around each page
                  </label>
                </div>
              )}

              {/* Booklet Maker */}
              {tool.id === 'booklet' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Paper Size (Folded in Half)</label>
                    <select
                      value={bookletSheetSize}
                      onChange={(e) => setBookletSheetSize(e.target.value as 'a4' | 'letter')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="a4">A4 Landscape (A5 Booklet)</option>
                      <option value="letter">US Letter Landscape (Half-Letter)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Binding Edge</label>
                    <select
                      value={bookletBinding}
                      onChange={(e) => setBookletBinding(e.target.value as 'left' | 'right')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="left">Left Edge (Standard LTR)</option>
                      <option value="right">Right Edge (RTL)</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={bookletFoldLine}
                      onChange={(e) => setBookletFoldLine(e.target.checked)}
                    />
                    Include dashed center fold guide
                  </label>
                </div>
              )}

              {/* Grayscale / Invert */}
              {tool.id === 'grayscale' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Color Transform</label>
                    <select
                      value={colorMode}
                      onChange={(e) => setColorMode(e.target.value as ColorTransformMode)}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="grayscale">Grayscale (Print-friendly)</option>
                      <option value="invert">Invert Colors (Dark Mode Reading)</option>
                      <option value="high-contrast">High-Contrast Black & White</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Render Quality ({colorScale}x)</label>
                    <select
                      value={colorScale}
                      onChange={(e) => setColorScale(Number(e.target.value))}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value={1.25}>Fast (90 DPI)</option>
                      <option value={1.75}>Balanced (126 DPI)</option>
                      <option value={2.25}>Crisp (162 DPI)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Flatten PDF */}
              {tool.id === 'flatten' && (
                <div className="space-y-3 text-xs">
                  {(
                    [
                      ['forms', 'Flatten Forms Only (Vector)', 'Locks interactive form fields while keeping selectable text.'],
                      ['full', 'Full Visual Flatten (Rasterize)', 'Permanently bakes all annotations, layers, comments, and signatures.']
                    ] as const
                  ).map(([id, label, desc]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFlattenMode(id)}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        flattenMode === id
                          ? 'border-zinc-900 bg-zinc-50 dark:border-zinc-200 dark:bg-zinc-800/60'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100">{label}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">{desc}</p>
                    </button>
                  ))}
                  {flattenMode === 'full' && (
                    <div>
                      <label className="mb-1 block text-zinc-500">Raster DPI Quality</label>
                      <select
                        value={flattenScale}
                        onChange={(e) => setFlattenScale(Number(e.target.value))}
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        <option value={1.5}>Standard (108 DPI)</option>
                        <option value={2}>High (144 DPI)</option>
                        <option value={2.5}>Print (180 DPI)</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* Edit / Strip Metadata */}
              {tool.id === 'metadata' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMetaMode('strip')}
                      className={`rounded-lg border py-2 font-medium ${
                        metaMode === 'strip'
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      Strip All
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetaMode('edit')}
                      className={`rounded-lg border py-2 font-medium ${
                        metaMode === 'edit'
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      Edit Fields
                    </button>
                  </div>
                  {metaMode === 'strip' ? (
                    <p className="text-[11px] text-zinc-500">
                      Removes Author, Title, Subject, Keywords, Creator, Producer, timestamps, and hidden XMP metadata streams.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(
                        [
                          ['title', 'Title'],
                          ['author', 'Author'],
                          ['subject', 'Subject'],
                          ['keywords', 'Keywords (comma-separated)'],
                          ['creator', 'Creator'],
                          ['producer', 'Producer']
                        ] as const
                      ).map(([key, label]) => (
                        <div key={key}>
                          <label className="mb-0.5 block text-[11px] text-zinc-500">{label}</label>
                          <input
                            type="text"
                            value={metaFields[key]}
                            onChange={(e) =>
                              setMetaFields((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                          />
                        </div>
                      ))}
                      <label className="flex items-center gap-2 pt-1">
                        <input
                          type="checkbox"
                          checked={metaRemoveXmp}
                          onChange={(e) => setMetaRemoveXmp(e.target.checked)}
                        />
                        Also remove hidden XMP stream
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* Rotate PDF */}
              {tool.id === 'rotate' && (
                <div className="space-y-2 text-xs">
                  <label className="block text-zinc-500">Rotate All Pages</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[90, 180, 270].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => setGlobalRotation((prev) => (prev === deg ? 0 : deg))}
                        className={`rounded-lg border py-2 font-mono ${
                          globalRotation === deg
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                            : 'border-zinc-200 dark:border-zinc-700'
                        }`}
                      >
                        +{deg}°
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Page Numbers */}
              {tool.id === 'page-numbers' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Position</label>
                    <select
                      value={numPosition}
                      onChange={(e) => setNumPosition(e.target.value as PageNumberPosition)}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="bottom-center">Bottom Center</option>
                      <option value="bottom-right">Bottom Right</option>
                      <option value="bottom-left">Bottom Left</option>
                      <option value="top-center">Top Center</option>
                      <option value="top-right">Top Right</option>
                      <option value="top-left">Top Left</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Format</label>
                    <select
                      value={numFormat}
                      onChange={(e) => setNumFormat(e.target.value as PageNumberFormat)}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="number">1</option>
                      <option value="page-n">Page 1</option>
                      <option value="n-of-total">1 / N</option>
                      <option value="page-n-of-total">Page 1 of N</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-zinc-500">Start #</label>
                      <input
                        type="number"
                        min={1}
                        value={numStart}
                        onChange={(e) => setNumStart(Number(e.target.value))}
                        className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-500">Font Size</label>
                      <input
                        type="number"
                        min={6}
                        max={28}
                        value={numFontSize}
                        onChange={(e) => setNumFontSize(Number(e.target.value))}
                        className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={numSkipFirst}
                      onChange={(e) => setNumSkipFirst(e.target.checked)}
                    />
                    Skip cover page (page 1)
                  </label>
                </div>
              )}

              {/* Watermark */}
              {tool.id === 'watermark' && (
                <div className="space-y-3 text-xs">
                  <div className="flex gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-950">
                    {(['text', 'image'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setWmMode(m)}
                        className={`flex-1 rounded py-1 capitalize ${
                          wmMode === m ? 'bg-white font-medium shadow-xs dark:bg-zinc-800' : 'text-zinc-500'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  {wmMode === 'text' ? (
                    <>
                      <input
                        type="text"
                        value={wmText}
                        onChange={(e) => setWmText(e.target.value)}
                        placeholder="Watermark text"
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-zinc-500">Size ({wmFontSize}pt)</label>
                          <input
                            type="range"
                            min={14}
                            max={96}
                            value={wmFontSize}
                            onChange={(e) => setWmFontSize(Number(e.target.value))}
                            className="w-full"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-zinc-500">Color</label>
                          <input
                            type="color"
                            value={wmColor}
                            onChange={(e) => setWmColor(e.target.value)}
                            className="h-8 w-full cursor-pointer rounded border border-zinc-300"
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(e) => setWmImageFile(e.target.files?.[0] || null)}
                      className="w-full"
                    />
                  )}
                  <div>
                    <label className="mb-1 block text-zinc-500">Opacity ({Math.round(wmOpacity * 100)}%)</label>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={wmOpacity}
                      onChange={(e) => setWmOpacity(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Rotation ({wmRotation}°)</label>
                    <input
                      type="range"
                      min={-90}
                      max={90}
                      value={wmRotation}
                      onChange={(e) => setWmRotation(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={wmMosaic}
                      onChange={(e) => setWmMosaic(e.target.checked)}
                    />
                    Tile across entire page (mosaic)
                  </label>
                </div>
              )}

              {/* Crop PDF */}
              {tool.id === 'crop' && (
                <div className="space-y-3 text-xs">
                  {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                    <div key={side}>
                      <label className="mb-1 flex justify-between capitalize text-zinc-500">
                        <span>{side} trim</span>
                        <span className="font-mono">{cropMargins[side]}%</span>
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={40}
                        value={cropMargins[side]}
                        onChange={(e) =>
                          setCropMargins((prev) => ({ ...prev, [side]: Number(e.target.value) }))
                        }
                        className="w-full"
                      />
                    </div>
                  ))}
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={cropAllPages}
                      onChange={(e) => setCropAllPages(e.target.checked)}
                    />
                    Apply crop to all pages
                  </label>
                </div>
              )}

              {/* Edit PDF */}
              {tool.id === 'edit-pdf' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['text', 'highlight', 'rect', 'draw', 'image'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setEditTool(t)}
                        className={`rounded-lg border py-1.5 capitalize ${
                          editTool === t
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                            : 'border-zinc-200 dark:border-zinc-700'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  {editTool === 'text' && (
                    <>
                      <input
                        type="text"
                        value={editTextValue}
                        onChange={(e) => setEditTextValue(e.target.value)}
                        placeholder="Text to stamp"
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      />
                      <div>
                        <label className="mb-1 block text-zinc-500">Font Size ({editFontSize}pt)</label>
                        <input
                          type="range"
                          min={8}
                          max={48}
                          value={editFontSize}
                          onChange={(e) => setEditFontSize(Number(e.target.value))}
                          className="w-full"
                        />
                      </div>
                    </>
                  )}
                  {editTool === 'image' && (
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const r = new FileReader();
                        r.onload = () => setEditImageDataUrl(String(r.result));
                        r.readAsDataURL(f);
                      }}
                      className="w-full"
                    />
                  )}
                  <div>
                    <label className="mb-1 block text-zinc-500">Color</label>
                    <input
                      type="color"
                      value={editColor}
                      onChange={(e) => setEditColor(e.target.value)}
                      className="h-8 w-full cursor-pointer rounded border border-zinc-300"
                    />
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    {annotations.length} edit(s) placed on document.
                  </p>
                </div>
              )}

              {/* PDF Forms */}
              {tool.id === 'pdf-forms' && (
                <div className="space-y-3 text-xs">
                  <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-zinc-700 dark:text-zinc-300">Add New Field</p>
                      <label className="flex items-center gap-1 text-[11px] text-zinc-500">
                        Page
                        <input
                          type="number"
                          min={1}
                          value={newFieldPage}
                          onChange={(e) => setNewFieldPage(Math.max(1, Number(e.target.value) || 1))}
                          className="w-12 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-center dark:border-zinc-700 dark:bg-zinc-900"
                        />
                      </label>
                    </div>
                    <input
                      type="text"
                      value={newFieldName}
                      onChange={(e) => setNewFieldName(e.target.value)}
                      placeholder="Field name"
                      className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <div className="flex gap-2">
                      <select
                        value={newFieldType}
                        onChange={(e) => setNewFieldType(e.target.value as 'text' | 'checkbox')}
                        className="flex-1 rounded border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
                      >
                        <option value="text">Text Field</option>
                        <option value="checkbox">Checkbox</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          if (!newFieldName.trim()) return;
                          setNewFields((prev) => [
                            ...prev,
                            {
                              id: crypto.randomUUID(),
                              name: `${newFieldName.trim()}_${prev.length + 1}`,
                              type: newFieldType,
                              pageIndex: Math.max(0, newFieldPage - 1),
                              x: 0.1,
                              y: 0.12 + prev.length * 0.07,
                              w: 0.35,
                              h: 0.04
                            }
                          ]);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-zinc-900 px-2.5 py-1.5 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </button>
                    </div>
                    {newFields.length > 0 && (
                      <p className="text-[11px] text-zinc-500">Queued: {newFields.map((f) => f.name).join(', ')}</p>
                    )}
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={flattenForm}
                      onChange={(e) => setFlattenForm(e.target.checked)}
                    />
                    Flatten form fields (make read-only)
                  </label>
                </div>
              )}

              {/* Unlock / Protect */}
              {tool.id === 'unlock' && (
                <div className="space-y-1.5 text-xs">
                  <label className="block text-zinc-500">Current Password (leave blank if only restricted)</label>
                  <input
                    type="password"
                    value={unlockPassword}
                    onChange={(e) => setUnlockPassword(e.target.value)}
                    placeholder="Enter PDF password"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
              )}

              {tool.id === 'protect' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Set Open Password</label>
                    <input
                      type="password"
                      value={protectPassword}
                      onChange={(e) => setProtectPassword(e.target.value)}
                      placeholder="Strong password"
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={allowPrinting}
                      onChange={(e) => setAllowPrinting(e.target.checked)}
                    />
                    Allow printing
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={allowCopying}
                      onChange={(e) => setAllowCopying(e.target.checked)}
                    />
                    Allow copying text
                  </label>
                </div>
              )}

              {/* Sign PDF */}
              {tool.id === 'sign' && (
                <div className="space-y-2">
                  <SignaturePad onSignatureReady={setSignatureDataUrl} />
                  <p className="text-[11px] text-zinc-500">
                    {signatures.length} signature(s) placed. Click anywhere on the PDF page to stamp.
                  </p>
                </div>
              )}

              {/* Redact PDF */}
              {tool.id === 'redact' && (
                <p className="text-xs text-zinc-500">
                  Draw black boxes over sensitive text on the page. Redacted pages are permanently rasterized so underlying text cannot be recovered. ({redactions.length} box(es) marked)
                </p>
              )}

              {/* AI Summarizer */}
              {tool.id === 'ai-summarizer' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Engine</label>
                    <select
                      value={llmProvider}
                      onChange={(e) => setLlmProvider(e.target.value as LlmProvider)}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="offline">Offline Extractive (Free, No Key)</option>
                      <option value="gemini">Gemini 2.5 Flash (BYOK)</option>
                      <option value="groq">Groq Llama 3.3 70B (BYOK)</option>
                      <option value="openai">OpenAI GPT-4o-mini (BYOK)</option>
                    </select>
                  </div>
                  {llmProvider !== 'offline' && (
                    <div>
                      <label className="mb-1 block text-zinc-500">API Key (stored locally only)</label>
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="Paste API key"
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-zinc-500">Summary Depth</label>
                    <select
                      value={summaryLength}
                      onChange={(e) => setSummaryLength(e.target.value as 'short' | 'medium' | 'detailed')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="short">Short (Key bullets)</option>
                      <option value="medium">Medium (Balanced)</option>
                      <option value="detailed">Detailed</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Translate PDF */}
              {tool.id === 'translate-pdf' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Target Language</label>
                    <select
                      value={targetLang}
                      onChange={(e) => setTargetLang(e.target.value)}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="en">English</option>
                      <option value="af">Afrikaans</option>
                      <option value="zu">isiZulu</option>
                      <option value="es">Spanish</option>
                      <option value="fr">French</option>
                      <option value="de">German</option>
                      <option value="pt">Portuguese</option>
                      <option value="zh">Chinese</option>
                      <option value="ja">Japanese</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Translator</label>
                    <select
                      value={translateProvider}
                      onChange={(e) => setTranslateProvider(e.target.value as 'free-api' | 'gemini' | 'openai' | 'groq')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="free-api">Free Public Translator (No Key)</option>
                      <option value="gemini">Gemini 2.5 Flash (BYOK)</option>
                      <option value="groq">Groq Llama 3.3 (BYOK)</option>
                      <option value="openai">OpenAI GPT-4o-mini (BYOK)</option>
                    </select>
                  </div>
                  {translateProvider !== 'free-api' && (
                    <div>
                      <label className="mb-1 block text-zinc-500">API Key</label>
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="Paste API key"
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* PDF to Markdown */}
              {tool.id === 'pdf-to-markdown' && (
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={mdPageHeaders}
                    onChange={(e) => setMdPageHeaders(e.target.checked)}
                  />
                  Include page break comments (`&lt;!-- Page N --&gt;`)
                </label>
              )}

              {/* Split PDF in Half */}
              {tool.id === 'split-in-half' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Split Direction</label>
                    <select
                      value={splitHalfDir}
                      onChange={(e) => setSplitHalfDir(e.target.value as 'vertical' | 'horizontal')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="vertical">Vertical (Left & Right pages)</option>
                      <option value="horizontal">Horizontal (Top & Bottom pages)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Split Position ({splitHalfRatio}%)</label>
                    <input
                      type="range"
                      min={25}
                      max={75}
                      value={splitHalfRatio}
                      onChange={(e) => setSplitHalfRatio(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Center Gutter Trim ({splitHalfGutter}%)</label>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.5}
                      value={splitHalfGutter}
                      onChange={(e) => setSplitHalfGutter(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                  {splitHalfDir === 'vertical' && (
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={splitHalfRtl}
                        onChange={(e) => setSplitHalfRtl(e.target.checked)}
                      />
                      Right-to-left page order (RTL books / manga)
                    </label>
                  )}
                </div>
              )}

              {/* Add Blank Pages */}
              {tool.id === 'add-blank-pages' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Where to Insert</label>
                    <select
                      value={blankInsertMode}
                      onChange={(e) =>
                        setBlankInsertMode(
                          e.target.value as 'start' | 'end' | 'after-every' | 'custom' | 'pad-even'
                        )
                      }
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="pad-even">Pad to Even Page Count (Duplex Print)</option>
                      <option value="end">At End of Document</option>
                      <option value="start">At Beginning (Cover)</option>
                      <option value="after-every">After Every Page (Notes)</option>
                      <option value="custom">After Specific Page Numbers</option>
                    </select>
                  </div>
                  {(blankInsertMode === 'start' || blankInsertMode === 'end') && (
                    <div>
                      <label className="mb-1 block text-zinc-500">Blank Pages to Add</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={blankInsertCount}
                        onChange={(e) => setBlankInsertCount(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  )}
                  {blankInsertMode === 'custom' && (
                    <div>
                      <label className="mb-1 block text-zinc-500">Insert After Pages (0 = before p.1)</label>
                      <input
                        type="text"
                        value={blankCustomPos}
                        onChange={(e) => setBlankCustomPos(e.target.value)}
                        placeholder="e.g. 0, 2, 5"
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-zinc-500">Blank Page Size</label>
                    <select
                      value={blankPageSize}
                      onChange={(e) => setBlankPageSize(e.target.value as 'match' | 'a4' | 'letter')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="match">Match Neighboring Page</option>
                      <option value="a4">A4</option>
                      <option value="letter">US Letter</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Bookmarks & Split by TOC */}
              {tool.id === 'bookmarks' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Output Action</label>
                    <select
                      value={bookmarkAction}
                      onChange={(e) => setBookmarkAction(e.target.value as 'save' | 'split')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="save">Save Bookmarks into PDF</option>
                      <option value="split">Split PDF into Chapters (ZIP)</option>
                    </select>
                  </div>
                  <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                    <p className="font-medium text-zinc-700 dark:text-zinc-300">Add Bookmark</p>
                    <input
                      type="text"
                      value={newBmTitle}
                      onChange={(e) => setNewBmTitle(e.target.value)}
                      placeholder="Chapter title"
                      className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        value={newBmPage}
                        onChange={(e) => setNewBmPage(Math.max(1, Number(e.target.value) || 1))}
                        className="w-20 rounded border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
                        placeholder="Page"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newBmTitle.trim()) return;
                          setBookmarksList((prev) => [
                            ...prev,
                            { id: crypto.randomUUID(), title: newBmTitle.trim(), pageNumber: newBmPage }
                          ]);
                          setNewBmTitle('');
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-zinc-900 px-2.5 py-1.5 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      >
                        <Plus className="h-3 w-3" /> Add Bookmark
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Deskew / Straighten PDF */}
              {tool.id === 'deskew-pdf' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Detection Mode</label>
                    <select
                      value={deskewMode}
                      onChange={(e) => setDeskewMode(e.target.value as 'auto' | 'manual')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="auto">Auto-Detect Skew per Page</option>
                      <option value="manual">Manual Angle Correction</option>
                    </select>
                  </div>
                  {deskewMode === 'manual' && (
                    <div>
                      <label className="mb-1 block text-zinc-500">Skew Angle ({deskewAngle}°)</label>
                      <input
                        type="range"
                        min={-15}
                        max={15}
                        step={0.25}
                        value={deskewAngle}
                        onChange={(e) => setDeskewAngle(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-zinc-500">Output Quality</label>
                    <select
                      value={deskewScale}
                      onChange={(e) => setDeskewScale(Number(e.target.value))}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value={1.5}>Standard (108 DPI)</option>
                      <option value={1.75}>Balanced (126 DPI)</option>
                      <option value={2.25}>Crisp (162 DPI)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* TXT / RTF to PDF */}
              {tool.id === 'txt-rtf-to-pdf' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-zinc-500">Font</label>
                      <select
                        value={txtFontFamily}
                        onChange={(e) =>
                          setTxtFontFamily(e.target.value as 'helvetica' | 'times' | 'courier')
                        }
                        className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        <option value="helvetica">Sans-serif</option>
                        <option value="times">Serif</option>
                        <option value="courier">Monospace</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-500">Page Size</label>
                      <select
                        value={txtPageSize}
                        onChange={(e) => setTxtPageSize(e.target.value as 'a4' | 'letter')}
                        className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        <option value="a4">A4</option>
                        <option value="letter">US Letter</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Font Size ({txtFontSize}pt)</label>
                    <input
                      type="range"
                      min={8}
                      max={18}
                      value={txtFontSize}
                      onChange={(e) => setTxtFontSize(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Line Spacing ({txtLineSpacing}x)</label>
                    <input
                      type="range"
                      min={1.1}
                      max={2.2}
                      step={0.05}
                      value={txtLineSpacing}
                      onChange={(e) => setTxtLineSpacing(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Margins ({txtMargin}pt)</label>
                    <input
                      type="range"
                      min={20}
                      max={72}
                      value={txtMargin}
                      onChange={(e) => setTxtMargin(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              {/* PDF to CSV */}
              {tool.id === 'pdf-to-csv' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Delimiter</label>
                    <select
                      value={csvDelimiter}
                      onChange={(e) => setCsvDelimiter(e.target.value as ',' | ';' | '\t')}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value=",">Comma (,)</option>
                      <option value=";">Semicolon (;) - Excel EU/ZA</option>
                      <option value="&#9;">Tab (TSV)</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={csvIncludePageCol}
                      onChange={(e) => setCsvIncludePageCol(e.target.checked)}
                    />
                    Include Page Number column
                  </label>
                </div>
              )}

              {/* PDF to HTML */}
              {tool.id === 'pdf-to-html' && (
                <div className="space-y-2 text-xs">
                  <label className="block text-zinc-500">HTML Mode</label>
                  <select
                    value={htmlExportMode}
                    onChange={(e) => setHtmlExportMode(e.target.value as 'semantic' | 'visual')}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <option value="semantic">Semantic Text & Headings (Lightweight)</option>
                    <option value="visual">Pixel-Accurate Visual Pages (Self-Contained)</option>
                  </select>
                </div>
              )}

              {/* PDF to EPUB */}
              {tool.id === 'pdf-to-epub' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Book Title (optional)</label>
                    <input
                      type="text"
                      value={epubTitle}
                      onChange={(e) => setEpubTitle(e.target.value)}
                      placeholder="Defaults to filename"
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Author (optional)</label>
                    <input
                      type="text"
                      value={epubAuthor}
                      onChange={(e) => setEpubAuthor(e.target.value)}
                      placeholder="Unknown Author"
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                </div>
              )}

              {/* Bates Numbering */}
              {tool.id === 'bates-numbering' && (
                <div className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-zinc-500">Prefix</label>
                      <input
                        type="text"
                        value={batesPrefix}
                        onChange={(e) => setBatesPrefix(e.target.value)}
                        className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-500">Suffix</label>
                      <input
                        type="text"
                        value={batesSuffix}
                        onChange={(e) => setBatesSuffix(e.target.value)}
                        className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-zinc-500">Start #</label>
                      <input
                        type="number"
                        min={0}
                        value={batesStart}
                        onChange={(e) => setBatesStart(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-500">Digits</label>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={batesDigits}
                        onChange={(e) => setBatesDigits(Math.max(1, Number(e.target.value) || 6))}
                        className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  </div>
                  <p className="rounded bg-zinc-50 px-2.5 py-1.5 font-mono text-[11px] text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
                    Preview: {batesPrefix}
                    {String(batesStart).padStart(batesDigits, '0')}
                    {batesSuffix}
                  </p>
                  <div>
                    <label className="mb-1 block text-zinc-500">Position</label>
                    <select
                      value={batesPosition}
                      onChange={(e) => setBatesPosition(e.target.value as PageNumberPosition)}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="bottom-right">Bottom Right</option>
                      <option value="bottom-left">Bottom Left</option>
                      <option value="bottom-center">Bottom Center</option>
                      <option value="top-right">Top Right</option>
                      <option value="top-left">Top Left</option>
                      <option value="top-center">Top Center</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-zinc-500">Font ({batesFontSize}pt)</label>
                      <input
                        type="range"
                        min={7}
                        max={16}
                        value={batesFontSize}
                        onChange={(e) => setBatesFontSize(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-500">Color</label>
                      <input
                        type="color"
                        value={batesColor}
                        onChange={(e) => setBatesColor(e.target.value)}
                        className="h-8 w-full cursor-pointer rounded border border-zinc-300"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Remove Watermark */}
              {tool.id === 'remove-watermark' && (
                <div className="space-y-3 text-xs">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={rmWmAnns}
                      onChange={(e) => setRmWmAnns(e.target.checked)}
                    />
                    Strip Watermark / Stamp annotations
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={rmWmLayers}
                      onChange={(e) => setRmWmLayers(e.target.checked)}
                    />
                    Remove Watermark OCG layers & XObjects
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={rmWmLightBg}
                      onChange={(e) => setRmWmLightBg(e.target.checked)}
                    />
                    Clean faint/light-colored baked watermarks
                  </label>
                  {rmWmLightBg && (
                    <div>
                      <label className="mb-1 block text-zinc-500">
                        Light Pixel Cutoff ({rmWmThreshold} / 255)
                      </label>
                      <input
                        type="range"
                        min={160}
                        max={240}
                        value={rmWmThreshold}
                        onChange={(e) => setRmWmThreshold(Number(e.target.value))}
                        className="w-full"
                      />
                      <p className="mt-1 text-[11px] text-zinc-500">
                        Lower values remove darker watermarks; higher values preserve light graphics.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Page Background Color */}
              {tool.id === 'page-background' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1.5 block text-zinc-500">Presets</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ['#fdf6e3', 'Warm Cream'],
                          ['#f5eedc', 'Soft Sepia'],
                          ['#eef7f2', 'Calm Mint'],
                          ['#eff6ff', 'Soft Sky'],
                          ['#18181b', 'Dark Slate'],
                          ['#09090b', 'AMOLED Dark']
                        ] as const
                      ).map(([hex, label]) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setBgColor(hex)}
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left ${
                            bgColor === hex
                              ? 'border-zinc-900 dark:border-zinc-100'
                              : 'border-zinc-200 dark:border-zinc-800'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full border border-zinc-300"
                            style={{ backgroundColor: hex }}
                          />
                          <span className="truncate text-[11px]">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-zinc-500">Background</label>
                      <input
                        type="color"
                        value={bgColor}
                        onChange={(e) => setBgColor(e.target.value)}
                        className="h-8 w-full cursor-pointer rounded border border-zinc-300"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-500">Dark-Bg Text</label>
                      <input
                        type="color"
                        value={bgTextColor}
                        onChange={(e) => setBgTextColor(e.target.value)}
                        className="h-8 w-full cursor-pointer rounded border border-zinc-300"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Quality ({bgScale}x)</label>
                    <select
                      value={bgScale}
                      onChange={(e) => setBgScale(Number(e.target.value))}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value={1.25}>Fast (90 DPI)</option>
                      <option value={1.6}>Balanced (115 DPI)</option>
                      <option value={2.0}>Crisp (144 DPI)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Whiteout PDF */}
              {tool.id === 'whiteout-pdf' && (
                <div className="space-y-3 text-xs">
                  <p className="text-[11px] text-zinc-500">
                    Drag on the PDF page to cover areas cleanly. Optionally type replacement text to stamp inside the next whiteout box.
                  </p>
                  <div>
                    <label className="mb-1 block text-zinc-500">Cover Color</label>
                    <input
                      type="color"
                      value={whiteoutFillColor}
                      onChange={(e) => setWhiteoutFillColor(e.target.value)}
                      className="h-8 w-full cursor-pointer rounded border border-zinc-300"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-500">Replacement Text (optional)</label>
                    <input
                      type="text"
                      value={whiteoutReplacementText}
                      onChange={(e) => setWhiteoutReplacementText(e.target.value)}
                      placeholder="Leave blank to just erase"
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-zinc-500">Text Color</label>
                      <input
                        type="color"
                        value={whiteoutTextColor}
                        onChange={(e) => setWhiteoutTextColor(e.target.value)}
                        className="h-8 w-full cursor-pointer rounded border border-zinc-300"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-500">Font ({whiteoutFontSize}pt)</label>
                      <input
                        type="range"
                        min={8}
                        max={24}
                        value={whiteoutFontSize}
                        onChange={(e) => setWhiteoutFontSize(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <p className="font-mono text-[11px] text-zinc-500">
                    {whiteouts.length} whiteout box(es) placed.
                  </p>
                </div>
              )}

              {/* QR Code & Rubber Stamps */}
              {tool.id === 'qr-stamp' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStampKind('qr')}
                      className={`rounded-lg border py-2 font-medium ${
                        stampKind === 'qr'
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      QR Code
                    </button>
                    <button
                      type="button"
                      onClick={() => setStampKind('rubber')}
                      className={`rounded-lg border py-2 font-medium ${
                        stampKind === 'rubber'
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      Rubber Stamp
                    </button>
                  </div>

                  {stampKind === 'qr' ? (
                    <>
                      <div>
                        <label className="mb-1 block text-zinc-500">QR URL or Text</label>
                        <input
                          type="text"
                          value={qrPayload}
                          onChange={(e) => setQrPayload(e.target.value)}
                          placeholder="https://example.com"
                          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-zinc-500">QR Color</label>
                        <input
                          type="color"
                          value={qrColor}
                          onChange={(e) => setQrColor(e.target.value)}
                          className="h-8 w-full cursor-pointer rounded border border-zinc-300"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-1">
                        {['APPROVED', 'PAID', 'DRAFT', 'CONFIDENTIAL', 'FINAL', 'VOID'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setRubberText(preset)}
                            className="rounded border border-zinc-200 px-2 py-0.5 font-mono text-[10px] hover:border-zinc-900 dark:border-zinc-700"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <div>
                        <label className="mb-1 block text-zinc-500">Stamp Text</label>
                        <input
                          type="text"
                          value={rubberText}
                          onChange={(e) => setRubberText(e.target.value)}
                          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={rubberIncludeDate}
                            onChange={(e) => setRubberIncludeDate(e.target.checked)}
                          />
                          Include today's date
                        </label>
                        <input
                          type="color"
                          value={rubberColor}
                          onChange={(e) => setRubberColor(e.target.value)}
                          className="h-7 w-12 cursor-pointer rounded border border-zinc-300"
                        />
                      </div>
                    </>
                  )}

                  {activeStampDataUrl && (
                    <div className="flex justify-center rounded-lg border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-950">
                      <img src={activeStampDataUrl} alt="Stamp preview" className="max-h-20 object-contain" />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-zinc-500">Size ({stampSizePct}%)</label>
                      <input
                        type="range"
                        min={8}
                        max={45}
                        value={stampSizePct}
                        onChange={(e) => setStampSizePct(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-500">Angle ({stampRotation}°)</label>
                      <input
                        type="range"
                        min={-30}
                        max={30}
                        value={stampRotation}
                        onChange={(e) => setStampRotation(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={stampAllPages}
                      onChange={(e) => setStampAllPages(e.target.checked)}
                    />
                    Apply placed stamp(s) to all pages
                  </label>
                  <p className="font-mono text-[11px] text-zinc-500">
                    {placedStamps.length} stamp(s) placed. Click page to stamp.
                  </p>
                </div>
              )}

              {/* Links & Attachments */}
              {tool.id === 'links-attachments' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Action</label>
                    <select
                      value={linksAction}
                      onChange={(e) =>
                        setLinksAction(
                          e.target.value as 'export-links-csv' | 'strip-links' | 'export-attachments'
                        )
                      }
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="export-links-csv">Export All Hyperlinks to CSV</option>
                      <option value="strip-links">Remove All Clickable Hyperlinks</option>
                      <option value="export-attachments">Extract Embedded Attachments (ZIP)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Chat with PDF settings */}
              {tool.id === 'chat-with-pdf' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block text-zinc-500">Answer Engine</label>
                    <select
                      value={llmProvider}
                      onChange={(e) => setLlmProvider(e.target.value as LlmProvider)}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="offline">Offline BM25 Passage Search (Free)</option>
                      <option value="gemini">Gemini 2.5 Flash (BYOK)</option>
                      <option value="groq">Groq Llama 3.3 70B (BYOK)</option>
                      <option value="openai">OpenAI GPT-4o-mini (BYOK)</option>
                    </select>
                  </div>
                  {llmProvider !== 'offline' && (
                    <div>
                      <label className="mb-1 block text-zinc-500">API Key (stored locally only)</label>
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => {
                          setApiKey(e.target.value);
                          localStorage.setItem('pdfsareok_api_key', e.target.value);
                        }}
                        placeholder="Paste API key"
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  )}
                  <p className="text-[11px] text-zinc-500">
                    Upload a PDF on the left and ask questions directly in the chat panel.
                  </p>
                </div>
              )}

              {/* PDF to Audio info */}
              {tool.id === 'pdf-to-audio' && (
                <p className="text-xs text-zinc-500">
                  Upload any PDF on the left to listen offline using your browser's built-in voices, adjust reading speed, jump between pages, or export the script.
                </p>
              )}

              {/* Multi-PDF Word & Page Counter info */}
              {tool.id === 'word-page-counter' && (
                <p className="text-xs text-zinc-500">
                  Upload one or many PDFs and run to compute page counts, word counts, character counts, reading time, and a downloadable CSV summary.
                </p>
              )}
            </div>

            {/* Primary Action Button (hidden for live interactive-only panels) */}
            {tool.id !== 'chat-with-pdf' && tool.id !== 'pdf-to-audio' && (
              <button
                type="button"
                disabled={processing || !canRun}
                onClick={handleRun}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              >
                {processing && <Loader2 className="h-4 w-4 animate-spin" />}
                {processing ? statusText || `Processing (${progress}%)` : `Run ${tool.name}`}
              </button>
            )}

            {processing && (
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div
                  className="h-full bg-rose-600 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            )}

            {error && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                {error}
              </div>
            )}

            {output && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                <div className="flex items-center gap-2 text-sm font-medium text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" /> Ready to download
                </div>
                {output.summary && (
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{output.summary}</p>
                )}
                <button
                  type="button"
                  onClick={() => downloadBlob(output.blob, output.filename)}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-emerald-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download {output.filename} ({formatBytes(output.blob.size)})
                </button>

                {outputIsPdf && onContinueWithTool && (
                  <div className="mt-3 border-t border-emerald-200/70 pt-3 dark:border-emerald-900/50">
                    <label className="mb-1.5 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Continue with another tool
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={chainTarget}
                        onChange={(e) => setChainTarget(e.target.value as ToolId)}
                        className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        {CHAIN_TARGETS.filter((id) => id !== tool.id).map((id) => {
                          const t = TOOLS.find((x) => x.id === id);
                          return t ? (
                            <option key={id} value={id}>
                              {t.name}
                            </option>
                          ) : null;
                        })}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const nextFile = new File([output.blob], output.filename, {
                            type: 'application/pdf'
                          });
                          onContinueWithTool(chainTarget, nextFile);
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
                      >
                        Go <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {inspectorOpen && files[0] && (
        <PdfInspectorDrawer
          filename={files[0].name}
          info={inspectorInfo}
          loading={inspectorLoading}
          onClose={() => setInspectorOpen(false)}
        />
      )}
    </div>
  );
};
