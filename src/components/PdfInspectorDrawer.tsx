import React from 'react';
import { X, FileText, Shield, Layers, Calendar, Ruler } from 'lucide-react';
import type { PdfDocumentInspection } from '../lib/engines/utilitiesEngine';
import { formatBytes } from '../lib/pdfjs';

interface PdfInspectorDrawerProps {
  filename: string;
  info: PdfDocumentInspection | null;
  loading: boolean;
  onClose: () => void;
}

function describePageSize(w: number, h: number): string {
  const short = Math.min(w, h);
  const long = Math.max(w, h);
  const orient = w > h ? 'Landscape' : 'Portrait';
  if (Math.abs(short - 595) <= 6 && Math.abs(long - 842) <= 6) return `A4 (${orient})`;
  if (Math.abs(short - 612) <= 6 && Math.abs(long - 792) <= 6) return `US Letter (${orient})`;
  if (Math.abs(short - 612) <= 6 && Math.abs(long - 1008) <= 6) return `US Legal (${orient})`;
  if (Math.abs(short - 842) <= 6 && Math.abs(long - 1191) <= 6) return `A3 (${orient})`;
  if (Math.abs(short - 420) <= 6 && Math.abs(long - 595) <= 6) return `A5 (${orient})`;
  return `${w} x ${h} pt (${orient})`;
}

export const PdfInspectorDrawer: React.FC<PdfInspectorDrawerProps> = ({
  filename,
  info,
  loading,
  onClose
}) => {
  const uniqueSizes = info
    ? Array.from(
        new Set(info.pageDimensions.map((d) => describePageSize(d.width, d.height)))
      )
    : [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">PDF Inspector</h2>
            <p className="truncate text-xs text-zinc-500">{filename}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 hover:border-zinc-900 hover:text-zinc-900 dark:border-zinc-800 dark:hover:border-zinc-500 dark:hover:text-zinc-100"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {loading && (
            <p className="py-8 text-center text-zinc-500">Inspecting PDF structure...</p>
          )}

          {!loading && !info && (
            <p className="py-8 text-center text-zinc-500">
              Could not inspect this PDF. It may be encrypted or corrupted.
            </p>
          )}

          {!loading && info && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                    <FileText className="h-3.5 w-3.5" /> Pages
                  </div>
                  <p className="mt-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    {info.pageCount}
                  </p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                    <Layers className="h-3.5 w-3.5" /> File Size
                  </div>
                  <p className="mt-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    {formatBytes(info.fileSize)}
                  </p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                    <Shield className="h-3.5 w-3.5" /> Security
                  </div>
                  <p className="mt-1 font-medium text-zinc-900 dark:text-zinc-100">
                    {info.isEncrypted ? 'Encrypted' : 'Unencrypted'}
                  </p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                    <Calendar className="h-3.5 w-3.5" /> Form Fields
                  </div>
                  <p className="mt-1 font-medium text-zinc-900 dark:text-zinc-100">
                    {info.formFieldCount} field(s)
                  </p>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-zinc-200 p-3.5 dark:border-zinc-800">
                <div className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                  <Ruler className="h-3.5 w-3.5" /> Page Dimensions
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {uniqueSizes.map((s) => (
                    <span
                      key={s}
                      className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-mono text-[11px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    >
                      {s}
                    </span>
                  ))}
                </div>
                {uniqueSizes.length > 1 && (
                  <p className="text-[11px] text-zinc-500">
                    Mixed page sizes detected. Use Resize Pages to standardize them.
                  </p>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-zinc-200 p-3.5 dark:border-zinc-800">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">Embedded Metadata</p>
                <dl className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {(
                    [
                      ['Title', info.title],
                      ['Author', info.author],
                      ['Subject', info.subject],
                      ['Keywords', info.keywords],
                      ['Creator', info.creator],
                      ['Producer', info.producer],
                      ['Created', info.creationDate ? info.creationDate.slice(0, 19).replace('T', ' ') : ''],
                      ['Modified', info.modificationDate ? info.modificationDate.slice(0, 19).replace('T', ' ') : ''],
                      ['XMP Stream', info.hasXmp ? 'Present' : 'None']
                    ] as const
                  ).map(([label, val]) => (
                    <div key={label} className="flex justify-between gap-4 py-1.5">
                      <dt className="shrink-0 text-zinc-500">{label}</dt>
                      <dd className="truncate text-right font-mono text-zinc-800 dark:text-zinc-200">
                        {val || <span className="text-zinc-400">(empty)</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
