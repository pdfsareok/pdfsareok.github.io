import React, { useState } from 'react';
import { Plus, Trash2, Play, Save, ArrowRight, CheckCircle2, Download } from 'lucide-react';
import { DropZone } from './DropZone';
import { mergePdfs } from '../lib/engines/organizeEngine';
import { compressPdf } from '../lib/engines/optimizeEngine';
import { addPageNumbers, addWatermark, rotatePdf } from '../lib/engines/editEngine';
import { protectPdf } from '../lib/engines/securityEngine';
import { pdfToPdfA } from '../lib/engines/convertFromPdfEngine';
import { downloadBlob, formatBytes } from '../lib/pdfjs';
import type { ProcessedOutput } from '../types/tools';

type StepType =
  | 'merge'
  | 'rotate'
  | 'page-numbers'
  | 'watermark'
  | 'compress'
  | 'pdfa'
  | 'protect';

interface WorkflowStep {
  id: string;
  type: StepType;
  param?: string;
}

interface SavedWorkflow {
  id: string;
  name: string;
  steps: WorkflowStep[];
}

const STEP_LABELS: Record<StepType, string> = {
  merge: 'Merge PDFs',
  rotate: 'Rotate 90° CW',
  'page-numbers': 'Add Page Numbers',
  watermark: 'Add Watermark',
  compress: 'Compress PDF',
  pdfa: 'Convert to PDF/A',
  protect: 'Protect with Password'
};

const STORAGE_KEY = 'pdfsareok_workflows_v1';

function loadSavedWorkflows(): SavedWorkflow[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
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
        { id: '2', type: 'page-numbers' },
        { id: '3', type: 'compress' }
      ]
    },
    {
      id: 'preset-secure',
      name: 'Watermark + Protect',
      steps: [
        { id: '1', type: 'watermark', param: 'CONFIDENTIAL' },
        { id: '2', type: 'protect', param: 'secret123' }
      ]
    }
  ];
}

export const WorkflowBuilder: React.FC = () => {
  const [files, setFiles] = useState<File[]>([]);
  const [steps, setSteps] = useState<WorkflowStep[]>([
    { id: crypto.randomUUID(), type: 'merge' },
    { id: crypto.randomUUID(), type: 'compress' }
  ]);
  const [workflowName, setWorkflowName] = useState('Custom Workflow');
  const [saved, setSaved] = useState<SavedWorkflow[]>(loadSavedWorkflows);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [output, setOutput] = useState<ProcessedOutput | null>(null);

  const addStep = (type: StepType) => {
    setSteps((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        type,
        param: type === 'watermark' ? 'CONFIDENTIAL' : type === 'protect' ? '' : undefined
      }
    ]);
  };

  const removeStep = (id: string) => {
    setSteps((prev) => prev.filter((s) => s.id !== id));
  };

  const updateParam = (id: string, param: string) => {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, param } : s)));
  };

  const savePreset = () => {
    if (!workflowName.trim() || steps.length === 0) return;
    const next: SavedWorkflow[] = [
      { id: crypto.randomUUID(), name: workflowName.trim(), steps },
      ...saved
    ].slice(0, 10);
    setSaved(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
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

      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        setStatus(`Step ${i + 1}/${steps.length}: ${STEP_LABELS[step.type]}...`);

        if (step.type === 'merge') {
          if (files.length > 1) {
            latestOutput = await mergePdfs(files);
            currentFile = new File([latestOutput.blob], latestOutput.filename, {
              type: 'application/pdf'
            });
          }
        } else if (step.type === 'rotate') {
          latestOutput = await rotatePdf(currentFile, {}, 90);
          currentFile = new File([latestOutput.blob], latestOutput.filename, {
            type: 'application/pdf'
          });
        } else if (step.type === 'page-numbers') {
          latestOutput = await addPageNumbers(currentFile, {
            position: 'bottom-center',
            format: 'page-n-of-total',
            startNumber: 1,
            fontSize: 10,
            margin: 24,
            color: '#52525b',
            skipFirst: false
          });
          currentFile = new File([latestOutput.blob], latestOutput.filename, {
            type: 'application/pdf'
          });
        } else if (step.type === 'watermark') {
          latestOutput = await addWatermark(currentFile, {
            mode: 'text',
            text: step.param || 'CONFIDENTIAL',
            opacity: 0.22,
            rotation: 45,
            fontSize: 42,
            color: '#71717a',
            mosaic: false
          });
          currentFile = new File([latestOutput.blob], latestOutput.filename, {
            type: 'application/pdf'
          });
        } else if (step.type === 'compress') {
          latestOutput = await compressPdf(currentFile, 'recommended');
          currentFile = new File([latestOutput.blob], latestOutput.filename, {
            type: 'application/pdf'
          });
        } else if (step.type === 'pdfa') {
          latestOutput = await pdfToPdfA(currentFile);
          currentFile = new File([latestOutput.blob], latestOutput.filename, {
            type: 'application/pdf'
          });
        } else if (step.type === 'protect') {
          const pw = step.param || 'password123';
          latestOutput = await protectPdf(currentFile, pw, pw, true, true);
          currentFile = new File([latestOutput.blob], latestOutput.filename, {
            type: 'application/pdf'
          });
        }
      }

      if (latestOutput) {
        setOutput({
          ...latestOutput,
          filename: `${workflowName.toLowerCase().replace(/\s+/g, '_')}.pdf`,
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
          <div className="mb-4 flex items-center justify-between gap-2">
            <input
              type="text"
              value={workflowName}
              onChange={(e) => setWorkflowName(e.target.value)}
              className="rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-zinc-900 focus:border-zinc-300 focus:outline-none dark:text-zinc-100 dark:focus:border-zinc-700"
            />
            <button
              type="button"
              onClick={savePreset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <Save className="h-3.5 w-3.5" /> Save preset
            </button>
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
                  <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    {STEP_LABELS[step.type]}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {(step.type === 'watermark' || step.type === 'protect') && (
                    <input
                      type={step.type === 'protect' ? 'password' : 'text'}
                      value={step.param || ''}
                      onChange={(e) => updateParam(step.id, e.target.value)}
                      placeholder={step.type === 'protect' ? 'Password' : 'Watermark text'}
                      className="w-36 rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => removeStep(step.id)}
                    className="rounded p-1 text-zinc-400 hover:text-rose-600"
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
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setWorkflowName(preset.name);
                  setSteps(preset.steps.map((s) => ({ ...s, id: crypto.randomUUID() })));
                }}
                className="flex w-full items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 text-left text-xs transition hover:border-zinc-900 dark:border-zinc-800 dark:hover:border-zinc-500"
              >
                <div>
                  <p className="font-medium text-zinc-900 dark:text-zinc-100">{preset.name}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    {preset.steps.map((s) => STEP_LABELS[s.type]).join(' -> ')}
                  </p>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
              </button>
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
