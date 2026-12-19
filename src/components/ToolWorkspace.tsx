import React, { useEffect, useRef, useState } from 'react';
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
  Loader2
} from 'lucide-react';
import type { ProcessedOutput, ToolDefinition } from '../types/tools';
import { DropZone } from './DropZone';
import { InteractivePageCanvas } from './InteractivePageCanvas';
import { SignaturePad } from './SignaturePad';
import { WorkflowBuilder } from './WorkflowBuilder';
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
  imagesToPdf,
  powerpointToPdf,
  wordToPdf,
  type OrientationOption,
  type PageSizeOption
} from '../lib/engines/convertToPdfEngine';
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

interface ToolWorkspaceProps {
  tool: ToolDefinition;
  onBack: () => void;
}

const THUMBNAIL_TOOLS = new Set(['remove-pages', 'extract-pages', 'organize', 'rotate']);
const INTERACTIVE_TOOLS = new Set(['edit-pdf', 'sign', 'redact', 'crop']);

export const ToolWorkspace: React.FC<ToolWorkspaceProps> = ({ tool, onBack }) => {
  const [files, setFiles] = useState<File[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState('');
  const [output, setOutput] = useState<ProcessedOutput | null>(null);
  const [copied, setCopied] = useState(false);

  // Thumbnail state (Remove, Extract, Organize, Rotate)
  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());
  const [orgPlan, setOrgPlan] = useState<OrganizedPageItem[]>([]);
  const [pageRotations, setPageRotations] = useState<Record<number, number>>({});

  // Split options
  const [splitMode, setSplitMode] = useState<'ranges' | 'fixed' | 'all'>('ranges');
  const [splitRanges, setSplitRanges] = useState('1-2; 3-4');
  const [splitStep, setSplitStep] = useState(1);
  const [extractAsZip, setExtractAsZip] = useState(false);

  // Scan to PDF state
  const [scans, setScans] = useState<string[]>([]);
  const [cameraActive, setCameraActive] = useState(false);
  const [scanContrast, setScanContrast] = useState(true);
  const [scanGrayscale, setScanGrayscale] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Optimize options
  const [compressLevel, setCompressLevel] = useState<CompressionLevel>('recommended');
  const [ocrLang, setOcrLang] = useState('eng');

  // Convert options
  const [imgPageSize, setImgPageSize] = useState<PageSizeOption>('a4');
  const [imgOrientation, setImgOrientation] = useState<OrientationOption>('portrait');
  const [imgMargin, setImgMargin] = useState(20);
  const [htmlCode, setHtmlCode] = useState(
    '<h1>Hello from pdfsareok.</h1>\n<p>Paste any HTML or upload an .html file to convert it into a crisp PDF document.</p>'
  );
  const [pdfToImgFormat, setPdfToImgFormat] = useState<'jpeg' | 'png'>('jpeg');
  const [pdfToImgScale, setPdfToImgScale] = useState(2);
  const [pdfToWordFormat, setPdfToWordFormat] = useState<'docx' | 'doc'>('docx');

  // Edit options
  const [globalRotation, setGlobalRotation] = useState(0);
  const [numPosition, setNumPosition] = useState<PageNumberPosition>('bottom-center');
  const [numFormat, setNumFormat] = useState<PageNumberFormat>('page-n-of-total');
  const [numStart, setNumStart] = useState(1);
  const [numFontSize, setNumFontSize] = useState(10);
  const [numSkipFirst, setNumSkipFirst] = useState(false);
  const [wmMode, setWmMode] = useState<'text' | 'image'>('text');
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmImageFile, setWmImageFile] = useState<File | null>(null);
  const [wmOpacity, setWmOpacity] = useState(0.25);
  const [wmRotation, setWmRotation] = useState(45);
  const [wmFontSize, setWmFontSize] = useState(44);
  const [wmColor, setWmColor] = useState('#71717a');
  const [wmMosaic, setWmMosaic] = useState(false);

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
    setSelectedPages(new Set());
    setPageRotations({});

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
  }, [files, tool.id]);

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

      switch (tool.id) {
        case 'merge':
          if (files.length < 2) throw new Error('Select at least 2 PDF files to merge.');
          res = await mergePdfs(files, setProgress);
          break;
        case 'split':
          if (!primary) throw new Error('Upload a PDF to split.');
          res = await splitPdf(primary, splitMode, splitRanges, splitStep, setProgress);
          break;
        case 'remove-pages':
          if (!primary) throw new Error('Upload a PDF first.');
          res = await removePagesFromPdf(primary, Array.from(selectedPages), setProgress);
          break;
        case 'extract-pages':
          if (!primary) throw new Error('Upload a PDF first.');
          res = await extractPagesFromPdf(
            primary,
            Array.from(selectedPages).sort((a, b) => a - b),
            extractAsZip,
            setProgress
          );
          break;
        case 'organize':
          if (!primary) throw new Error('Upload a PDF first.');
          res = await organizePdf(primary, orgPlan, setProgress);
          break;
        case 'scan-to-pdf':
          res = await scanImagesToPdf(scans, scanContrast, scanGrayscale, setProgress);
          break;
        case 'compress':
          if (!primary) throw new Error('Upload a PDF to compress.');
          res = await compressPdf(primary, compressLevel, setProgress);
          break;
        case 'repair':
          if (!primary) throw new Error('Upload a PDF to repair.');
          res = await repairPdf(primary, setProgress);
          break;
        case 'ocr':
          if (!primary) throw new Error('Upload a PDF for OCR.');
          res = await ocrPdf(primary, ocrLang, (p, s) => {
            setProgress(p);
            if (s) setStatusText(s);
          });
          break;
        case 'jpg-to-pdf':
          if (files.length === 0) throw new Error('Upload one or more images.');
          res = await imagesToPdf(files, imgPageSize, imgOrientation, imgMargin, setProgress);
          break;
        case 'word-to-pdf':
          if (!primary) throw new Error('Upload a .doc or .docx file.');
          res = await wordToPdf(primary, setProgress);
          break;
        case 'powerpoint-to-pdf':
          if (!primary) throw new Error('Upload a .pptx file.');
          res = await powerpointToPdf(primary, setProgress);
          break;
        case 'excel-to-pdf':
          if (!primary) throw new Error('Upload an .xlsx, .xls, or .csv file.');
          res = await excelToPdf(primary, setProgress);
          break;
        case 'html-to-pdf':
          res = await htmlToPdf(htmlCode, primary ? `${primary.name.replace(/\.[^.]+$/, '')}.pdf` : 'document.pdf', setProgress);
          break;
        case 'pdf-to-jpg':
          if (!primary) throw new Error('Upload a PDF.');
          res = await pdfToImages(primary, pdfToImgFormat, pdfToImgScale, setProgress);
          break;
        case 'pdf-to-word':
          if (!primary) throw new Error('Upload a PDF.');
          res = await pdfToWord(primary, pdfToWordFormat, setProgress);
          break;
        case 'pdf-to-powerpoint':
          if (!primary) throw new Error('Upload a PDF.');
          res = await pdfToPowerpoint(primary, setProgress);
          break;
        case 'pdf-to-excel':
          if (!primary) throw new Error('Upload a PDF.');
          res = await pdfToExcel(primary, setProgress);
          break;
        case 'pdf-to-pdfa':
          if (!primary) throw new Error('Upload a PDF.');
          res = await pdfToPdfA(primary, setProgress);
          break;
        case 'rotate':
          if (!primary) throw new Error('Upload a PDF.');
          res = await rotatePdf(primary, pageRotations, globalRotation, setProgress);
          break;
        case 'page-numbers':
          if (!primary) throw new Error('Upload a PDF.');
          res = await addPageNumbers(
            primary,
            {
              position: numPosition,
              format: numFormat,
              startNumber: numStart,
              fontSize: numFontSize,
              margin: 24,
              color: '#3f3f46',
              skipFirst: numSkipFirst
            },
            setProgress
          );
          break;
        case 'watermark':
          if (!primary) throw new Error('Upload a PDF.');
          res = await addWatermark(
            primary,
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
            setProgress
          );
          break;
        case 'crop':
          if (!primary) throw new Error('Upload a PDF.');
          res = await cropPdf(primary, cropMargins, cropAllPages ? 'all' : currentPage - 1, setProgress);
          break;
        case 'edit-pdf':
          if (!primary) throw new Error('Upload a PDF.');
          res = await applyEditsToPdf(primary, annotations, setProgress);
          break;
        case 'pdf-forms':
          if (!primary) throw new Error('Upload a PDF.');
          res = await savePdfForms(primary, formFields, newFields, flattenForm, setProgress);
          break;
        case 'unlock':
          if (!primary) throw new Error('Upload a PDF.');
          res = await unlockPdf(primary, unlockPassword, setProgress);
          break;
        case 'protect':
          if (!primary) throw new Error('Upload a PDF.');
          res = await protectPdf(
            primary,
            protectPassword,
            protectPassword,
            allowPrinting,
            allowCopying,
            setProgress
          );
          break;
        case 'sign':
          if (!primary) throw new Error('Upload a PDF.');
          res = await signPdf(primary, signatures, setProgress);
          break;
        case 'redact':
          if (!primary) throw new Error('Upload a PDF.');
          res = await redactPdf(primary, redactions, setProgress);
          break;
        case 'compare': {
          if (files.length < 2) throw new Error('Upload 2 PDF files to compare.');
          const cmp = await comparePdfs(files[0], files[1], setProgress);
          setCompareResults(cmp);
          break;
        }
        case 'ai-summarizer':
          if (!primary) throw new Error('Upload a PDF.');
          res = await summarizePdf(primary, llmProvider, apiKey, summaryLength, setProgress);
          break;
        case 'translate-pdf':
          if (!primary) throw new Error('Upload a PDF.');
          res = await translatePdf(primary, targetLang, translateProvider, apiKey, setProgress);
          break;
        case 'pdf-to-markdown':
          if (!primary) throw new Error('Upload a PDF.');
          res = await pdfToMarkdown(primary, mdPageHeaders, setProgress);
          break;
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
      : tool.id === 'scan-to-pdf'
        ? scans.length > 0
        : tool.id === 'merge' || tool.id === 'compare'
          ? files.length >= 2
          : files.length > 0;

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
        <span className="rounded-full border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          local-only
        </span>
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
          ) : (
            <DropZone
              accept={tool.accept}
              multiple={tool.multiple}
              files={files}
              onFilesChange={setFiles}
              label={
                tool.id === 'compare'
                  ? 'Drop 2 PDF files to compare (Original first, Revised second)'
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
                            ? tool.id === 'remove-pages'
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
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Interactive Page Canvas (Edit / Sign / Redact / Crop) */}
          {INTERACTIVE_TOOLS.has(tool.id) && files[0] && (
            <InteractivePageCanvas
              file={files[0]}
              mode={tool.id === 'edit-pdf' ? 'edit' : (tool.id as 'sign' | 'redact' | 'crop')}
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
              cropMargins={cropMargins}
              currentPage={currentPage}
              onPageChange={setCurrentPage}
            />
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

              {/* Compress PDF */}
              {tool.id === 'compress' && (
                <div className="space-y-2">
                  {(
                    [
                      ['low', 'Low (Lossless)', 'Optimizes internal streams, preserves vector text.'],
                      ['recommended', 'Recommended', 'Balanced visual quality and solid size reduction.'],
                      ['extreme', 'Extreme', 'Maximum compression for email/upload limits.']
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

              {/* JPG to PDF */}
              {tool.id === 'jpg-to-pdf' && (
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
                    <p className="font-medium text-zinc-700 dark:text-zinc-300">Add New Field (Page 1)</p>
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
                              pageIndex: 0,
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
            </div>

            {/* Primary Action Button */}
            <button
              type="button"
              disabled={processing || !canRun}
              onClick={handleRun}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {processing && <Loader2 className="h-4 w-4 animate-spin" />}
              {processing ? statusText || `Processing (${progress}%)` : `Run ${tool.name}`}
            </button>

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
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
