import React, { useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Play,
  Save,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  Download,
  Upload
} from 'lucide-react';
import { DropZone } from './DropZone';
import { mergePdfs } from '../lib/engines/organizeEngine';
import { compressPdf, ocrPdf, type CompressionLevel } from '../lib/engines/optimizeEngine';
import {
  addPageNumbers,
  addWatermark,
  type PageNumberFormat,
  type PageNumberPosition
} from '../lib/engines/editEngine';
import { protectPdf } from '../lib/engines/securityEngine';
import { pdfToPdfA } from '../lib/engines/convertFromPdfEngine';
import {
  flattenPdf,
  removeBlankPagesAuto,
  resizePagesPdf,
  reverseOrInterleavePdf,
  rotatePdfFixedAngle,
  transformPdfColors,
  updatePdfMetadata,
  type ColorTransformMode
} from '../lib/engines/utilitiesEngine';
import { downloadBlob, formatBytes } from '../lib/pdfjs';
import type { ProcessedOutput } from '../types/tools';

type StepType =
  | 'merge'
  | 'remove-blank-pages'
  | 'reverse'
  | 'rotate'
  | 'resize'
  | 'grayscale'
  | 'page-numbers'
  | 'watermark'
  | 'flatten'
  | 'strip-metadata'
  | 'ocr'
  | 'compress'
  | 'pdfa'
  | 'protect';

interface WorkflowStep {
  id: string;
  type: StepType;
  param?: string;
  secondary?: string;
}

interface SavedWorkflow {
  id: string;
  name: string;
  steps: WorkflowStep[];
}

const STEP_LABELS: Record<StepType, string> = {
  merge: 'Merge PDFs',
  'remove-blank-pages': 'Remove Blank Pages',
  reverse: 'Reverse Pages',
  rotate: 'Rotate Pages',
  resize: 'Resize to Standard Size',
  grayscale: 'Grayscale / Invert',
  'page-numbers': 'Add Page Numbers',
  watermark: 'Add Watermark',
  flatten: 'Flatten PDF',
  'strip-metadata': 'Strip Metadata',
  ocr: 'Run OCR',
  compress: 'Compress PDF',
  pdfa: 'Convert to PDF/A',
  protect: 'Protect with Password'
};

const STORAGE_KEY = 'pdfsareok_workflows_v2';

function loadSavedWorkflows(): SavedWorkflow[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('pdfsareok_workflows_v1');
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [
    {
      id: 'preset-archive',
      name: 'Merge + Number + Compress',
      steps: [
        { id: '1', type: 'merge' },
        { id: '2', type: 'page-numbers', param: 'bottom-center', secondary: 'page-n-of-total' },
        { id: '3', type: 'compress', param: 'recommended' }
      ]
    },
    {
      id: 'preset-privacy-share',
      name: 'Flatten + Strip Metadata + Protect',
      steps: [
        { id: '1', type: 'flatten', param: 'forms' },
        { id: '2', type: 'strip-metadata' },
        { id: '3', type: 'protect', param: '' }
      ]
    },
    {
      id: 'preset-scan-cleanup',
      name: 'Remove Blanks + Grayscale + OCR',
      steps: [
        { id: '1', type: 'remove-blank-pages', param: '0.5' },
        { id: '2', type: 'grayscale', param: 'grayscale' },
        { id: '3', type: 'ocr', param: 'eng' }
      ]
    }
  ];
}

function defaultStep(type: StepType): WorkflowStep {
  switch (type) {
    case 'rotate':
      return { id: crypto.randomUUID(), type, param: '90' };
    case 'compress':
      return { id: crypto.randomUUID(), type, param: 'recommended' };
    case 'watermark':
      return { id: crypto.randomUUID(), type, param: 'CONFIDENTIAL', secondary: '0.22' };
    case 'page-numbers':
      return { id: crypto.randomUUID(), type, param: 'bottom-center', secondary: 'page-n-of-total' };
    case 'grayscale':
      return { id: crypto.randomUUID(), type, param: 'grayscale' };
    case 'flatten':
      return { id: crypto.randomUUID(), type, param: 'forms' };
    case 'remove-blank-pages':
      return { id: crypto.randomUUID(), type, param: '0.5' };
    case 'resize':
      return { id: crypto.randomUUID(), type, param: 'a4' };
    case 'ocr':
      return { id: crypto.randomUUID(), type, param: 'eng' };
    case 'protect':
      return { id: crypto.randomUUID(), type, param: '' };
    default:
      return { id: crypto.randomUUID(), type };
  }
}

export const WorkflowBuilder: React.FC = () => {
  const [files, setFiles] = useState<File[]>([]);
  const [steps, setSteps] = useState<WorkflowStep[]>([
    defaultStep('merge'),
    defaultStep('strip-metadata'),
    defaultStep('compress')
  ]);
  const [workflowName, setWorkflowName] = useState('Custom Workflow');
  const [saved, setSaved] = useState<SavedWorkflow[]>(loadSavedWorkflows);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [output, setOutput] = useState<ProcessedOutput | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const addStep = (type: StepType) => {
    setSteps((prev) => [...prev, defaultStep(type)]);
  };

  const removeStep = (id: string) => {
    setSteps((prev) => prev.filter((s) => s.id !== id));
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= steps.length) return;
    const copy = [...steps];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setSteps(copy);
  };

  const updateStep = (id: string, patch: Partial<WorkflowStep>) => {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const savePreset = () => {
    if (!workflowName.trim() || steps.length === 0) return;
    const next: SavedWorkflow[] = [
      { id: crypto.randomUUID(), name: workflowName.trim(), steps },
      ...saved
    ].slice(0, 15);
    setSaved(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  const deletePreset = (id: string) => {
    const next = saved.filter((p) => p.id !== id);
    setSaved(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  const exportPresetsJson = () => {
    const payload = {
      exportedBy: 'pdfsareok',
      version: 2,
      currentWorkflow: { name: workflowName, steps },
      presets: saved
    };
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      'pdfsareok_workflows.json'
    );
  };

  const importPresetsJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const validTypes = new Set(Object.keys(STEP_LABELS));
      const sanitizeSteps = (arr: unknown): WorkflowStep[] =>
        Array.isArray(arr)
          ? arr
              .filter(
                (s): s is WorkflowStep =>
                  Boolean(s && typeof s === 'object' && validTypes.has((s as WorkflowStep).type))
              )
              .map((s) => ({
                id: crypto.randomUUID(),
                type: s.type,
                param: typeof s.param === 'string' ? s.param : undefined,
                secondary: typeof s.secondary === 'string' ? s.secondary : undefined
              }))
          : [];

      if (parsed.currentWorkflow?.steps) {
        const importedSteps = sanitizeSteps(parsed.currentWorkflow.steps);
        if (importedSteps.length > 0) {
          setWorkflowName(String(parsed.currentWorkflow.name || 'Imported Workflow'));
          setSteps(importedSteps);
        }
      }

      if (Array.isArray(parsed.presets)) {
        const importedPresets: SavedWorkflow[] = parsed.presets
          .map((p: { name?: string; steps?: unknown }) => ({
            id: crypto.randomUUID(),
            name: String(p.name || 'Imported Preset'),
            steps: sanitizeSteps(p.steps)
          }))
          .filter((p: SavedWorkflow) => p.steps.length > 0);
        if (importedPresets.length > 0) {
          const merged = [...importedPresets, ...saved].slice(0, 15);
          setSaved(merged);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        }
      }
      setError('');
    } catch {
      setError('Invalid workflow JSON file.');
    }
  };

  const runPipeline = async () => {
    if (files.length === 0) {
      setError('Upload at least one PDF file to run the workflow.');
      return;
    }
    if (steps.length === 0) {
      setError('Add at least one step to the workflow.');
      return;
    }
    setRunning(true);
    setError('');
    setOutput(null);

    try {
      let currentFile = files[0];
      let latestOutput: ProcessedOutput | null = null;

      const wrap = (out: ProcessedOutput) => {
        latestOutput = out;
        currentFile = new File([out.blob], out.filename, { type: 'application/pdf' });
      };

      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        setStatus(`Step ${i + 1}/${steps.length}: ${STEP_LABELS[step.type]}...`);

        if (step.type === 'merge') {
          if (files.length > 1) {
            wrap(await mergePdfs(files));
          }
        } else if (step.type === 'remove-blank-pages') {
          const threshold = Number(step.param) || 0.5;
          wrap(await removeBlankPagesAuto(currentFile, threshold));
        } else if (step.type === 'reverse') {
          wrap(await reverseOrInterleavePdf([currentFile], 'reverse', false));
        } else if (step.type === 'rotate') {
          const angle = Number(step.param) || 90;
          wrap(await rotatePdfFixedAngle(currentFile, angle));
        } else if (step.type === 'resize') {
          const size = (step.param as 'a4' | 'letter' | 'legal') || 'a4';
          wrap(
            await resizePagesPdf(currentFile, {
              targetSize: size,
              customWidthMm: 210,
              customHeightMm: 297,
              orientation: 'auto',
              fitMode: 'contain',
              marginPt: 0
            })
          );
        } else if (step.type === 'grayscale') {
          const mode = (step.param as ColorTransformMode) || 'grayscale';
          wrap(await transformPdfColors(currentFile, mode, 1.5));
        } else if (step.type === 'page-numbers') {
          wrap(
            await addPageNumbers(currentFile, {
              position: (step.param as PageNumberPosition) || 'bottom-center',
              format: (step.secondary as PageNumberFormat) || 'page-n-of-total',
              startNumber: 1,
              fontSize: 10,
              margin: 24,
              color: '#52525b',
              skipFirst: false
            })
          );
        } else if (step.type === 'watermark') {
          wrap(
            await addWatermark(currentFile, {
              mode: 'text',
              text: step.param || 'CONFIDENTIAL',
              opacity: Math.min(0.9, Math.max(0.05, Number(step.secondary) || 0.22)),
              rotation: 45,
              fontSize: 42,
              color: '#71717a',
              mosaic: false
            })
          );
        } else if (step.type === 'flatten') {
          const mode = step.param === 'full' ? 'full' : 'forms';
          wrap(await flattenPdf(currentFile, mode, 1.8));
        } else if (step.type === 'strip-metadata') {
          wrap(
            await updatePdfMetadata(
              currentFile,
              'strip',
              { title: '', author: '', subject: '', keywords: '', creator: '', producer: '' },
              true
            )
          );
        } else if (step.type === 'ocr') {
          wrap(await ocrPdf(currentFile, step.param || 'eng'));
        } else if (step.type === 'compress') {
          const level = (step.param as CompressionLevel) || 'recommended';
          wrap(await compressPdf(currentFile, level));
        } else if (step.type === 'pdfa') {
          wrap(await pdfToPdfA(currentFile));
        } else if (step.type === 'protect') {
          const pw = step.param || 'password123';
          wrap(await protectPdf(currentFile, pw, pw, true, true));
        }
      }

      if (latestOutput) {
        const outFinal: ProcessedOutput = latestOutput;
        setOutput({
          ...outFinal,
          filename: `${workflowName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'workflow'}.pdf`,
          summary: `Completed ${steps.length} workflow step(s) successfully.`
        });
      }
      setStatus('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workflow failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-5 lg:col-span-7">
        <DropZone
          accept=".pdf,application/pdf"
          multiple
          files={files}
          onFilesChange={setFiles}
          label="Drop one or more PDFs to process through this pipeline"
        />

        {/* Pipeline steps */}
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={workflowName}
              onChange={(e) => setWorkflowName(e.target.value)}
              className="rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-zinc-900 focus:border-zinc-300 focus:outline-none dark:text-zinc-100 dark:focus:border-zinc-700"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={exportPresetsJson}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                title="Export workflows JSON"
              >
                <Download className="h-3 w-3" /> Export
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                title="Import workflows JSON"
              >
                <Upload className="h-3 w-3" /> Import
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                onChange={importPresetsJson}
                className="hidden"
              />
              <button
                type="button"
                onClick={savePreset}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                <Save className="h-3.5 w-3.5" /> Save
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {steps.map((step, idx) => (
              <div
                key={step.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-900 font-mono text-[10px] text-white dark:bg-zinc-100 dark:text-zinc-900">
                    {idx + 1}
                  </span>
                  <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                    {STEP_LABELS[step.type]}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {step.type === 'rotate' && (
                    <select
                      value={step.param || '90'}
                      onChange={(e) => updateStep(step.id, { param: e.target.value })}
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="90">90° CW</option>
                      <option value="180">180°</option>
                      <option value="270">270° (90° CCW)</option>
                    </select>
                  )}
                  {step.type === 'compress' && (
                    <select
                      value={step.param || 'recommended'}
                      onChange={(e) => updateStep(step.id, { param: e.target.value })}
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="low">Low (Lossless)</option>
                      <option value="recommended">Recommended</option>
                      <option value="extreme">Extreme</option>
                    </select>
                  )}
                  {step.type === 'grayscale' && (
                    <select
                      value={step.param || 'grayscale'}
                      onChange={(e) => updateStep(step.id, { param: e.target.value })}
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="grayscale">Grayscale</option>
                      <option value="invert">Invert (Dark)</option>
                      <option value="high-contrast">High-Contrast</option>
                    </select>
                  )}
                  {step.type === 'flatten' && (
                    <select
                      value={step.param || 'forms'}
                      onChange={(e) => updateStep(step.id, { param: e.target.value })}
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="forms">Forms Only</option>
                      <option value="full">Full Visual</option>
                    </select>
                  )}
                  {step.type === 'resize' && (
                    <select
                      value={step.param || 'a4'}
                      onChange={(e) => updateStep(step.id, { param: e.target.value })}
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="a4">A4</option>
                      <option value="letter">US Letter</option>
                      <option value="legal">US Legal</option>
                    </select>
                  )}
                  {step.type === 'page-numbers' && (
                    <select
                      value={step.param || 'bottom-center'}
                      onChange={(e) => updateStep(step.id, { param: e.target.value })}
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="bottom-center">Bottom Center</option>
                      <option value="bottom-right">Bottom Right</option>
                      <option value="top-right">Top Right</option>
                    </select>
                  )}
                  {step.type === 'remove-blank-pages' && (
                    <input
                      type="number"
                      min={0.1}
                      max={5}
                      step={0.1}
                      value={step.param || '0.5'}
                      onChange={(e) => updateStep(step.id, { param: e.target.value })}
                      className="w-16 rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                      title="Max ink % threshold"
                    />
                  )}
                  {step.type === 'ocr' && (
                    <select
                      value={step.param || 'eng'}
                      onChange={(e) => updateStep(step.id, { param: e.target.value })}
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="eng">English</option>
                      <option value="afr">Afrikaans</option>
                      <option value="fra">French</option>
                      <option value="spa">Spanish</option>
                      <option value="deu">German</option>
                    </select>
                  )}
                  {step.type === 'watermark' && (
                    <>
                      <input
                        type="text"
                        value={step.param || ''}
                        onChange={(e) => updateStep(step.id, { param: e.target.value })}
                        placeholder="Watermark text"
                        className="w-32 rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                      />
                      <input
                        type="number"
                        min={0.05}
                        max={0.9}
                        step={0.05}
                        value={step.secondary || '0.22'}
                        onChange={(e) => updateStep(step.id, { secondary: e.target.value })}
                        className="w-16 rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                        title="Opacity (0.05 - 0.9)"
                      />
                    </>
                  )}
                  {step.type === 'protect' && (
                    <input
                      type="password"
                      value={step.param || ''}
                      onChange={(e) => updateStep(step.id, { param: e.target.value })}
                      placeholder="Password"
                      className="w-32 rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    />
                  )}
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveStep(idx, -1)}
                    className="rounded p-1 text-zinc-400 hover:text-zinc-900 disabled:opacity-30 dark:hover:text-zinc-100"
                    aria-label="Move step up"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === steps.length - 1}
                    onClick={() => moveStep(idx, 1)}
                    className="rounded p-1 text-zinc-400 hover:text-zinc-900 disabled:opacity-30 dark:hover:text-zinc-100"
                    aria-label="Move step down"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeStep(step.id)}
                    className="rounded p-1 text-zinc-400 hover:text-rose-600"
                    aria-label="Remove step"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Add step pills */}
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            {(Object.keys(STEP_LABELS) as StepType[]).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => addStep(type)}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-700 hover:border-zinc-900 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-400"
              >
                <Plus className="h-3 w-3" /> {STEP_LABELS[type]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right column: Presets + Run */}
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
          <h3 className="mb-3 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
            Saved Presets
          </h3>
          <div className="space-y-2">
            {saved.map((preset) => (
              <div
                key={preset.id}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 transition hover:border-zinc-900 dark:border-zinc-800 dark:hover:border-zinc-500"
              >
                <button
                  type="button"
                  onClick={() => {
                    setWorkflowName(preset.name);
                    setSteps(preset.steps.map((s) => ({ ...s, id: crypto.randomUUID() })));
                  }}
                  className="flex min-w-0 flex-1 items-center justify-between text-left text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate font-medium text-zinc-900 dark:text-zinc-100">{preset.name}</p>
                    <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                      {preset.steps.map((s) => STEP_LABELS[s.type] || s.type).join(' -> ')}
                    </p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                </button>
                <button
                  type="button"
                  onClick={() => deletePreset(preset.id)}
                  className="rounded p-1 text-zinc-400 hover:text-rose-600"
                  aria-label="Delete preset"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={running || files.length === 0}
            onClick={runPipeline}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
          >
            <Play className="h-4 w-4" />
            {running ? status || 'Running pipeline...' : 'Run Workflow'}
          </button>

          {error && (
            <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          )}

          {output && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <div className="flex items-center gap-2 text-sm font-medium text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> Pipeline Complete
              </div>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{output.summary}</p>
              <button
                type="button"
                onClick={() => downloadBlob(output.blob, output.filename)}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" />
                Download {output.filename} ({formatBytes(output.blob.size)})
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
