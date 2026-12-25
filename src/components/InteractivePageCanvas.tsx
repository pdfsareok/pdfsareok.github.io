import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Undo2, Trash2 } from 'lucide-react';
import { loadPdfJsDocument, renderPageToCanvas } from '../lib/pdfjs';
import type { CanvasAnnotation } from '../lib/engines/editEngine';
import type { RedactionBox, SignaturePlacement } from '../lib/engines/securityEngine';
import type { StampOverlayItem, WhiteoutBox } from '../lib/engines/proUtilitiesEngine';

export type InteractiveMode = 'edit' | 'sign' | 'redact' | 'crop' | 'whiteout' | 'stamp';

interface InteractivePageCanvasProps {
  file: File;
  mode: InteractiveMode;
  // Edit mode
  editTool?: 'text' | 'rect' | 'highlight' | 'draw' | 'image';
  editColor?: string;
  editFontSize?: number;
  editTextValue?: string;
  editImageDataUrl?: string | null;
  annotations?: CanvasAnnotation[];
  onAnnotationsChange?: (items: CanvasAnnotation[]) => void;
  // Sign mode
  signatureDataUrl?: string | null;
  signatures?: SignaturePlacement[];
  onSignaturesChange?: (items: SignaturePlacement[]) => void;
  // Redact mode
  redactions?: RedactionBox[];
  onRedactionsChange?: (items: RedactionBox[]) => void;
  // Whiteout mode
  whiteoutFillColor?: string;
  whiteoutReplacementText?: string;
  whiteoutTextColor?: string;
  whiteoutFontSize?: number;
  whiteouts?: WhiteoutBox[];
  onWhiteoutsChange?: (items: WhiteoutBox[]) => void;
  // Stamp / QR mode
  stampDataUrl?: string | null;
  stampSizePct?: number;
  stampRotation?: number;
  stampAspect?: number;
  stamps?: StampOverlayItem[];
  onStampsChange?: (items: StampOverlayItem[]) => void;
  // Crop mode
  cropMargins?: { top: number; right: number; bottom: number; left: number };
  // Shared page tracking
  currentPage: number;
  onPageChange: (page: number) => void;
}

export const InteractivePageCanvas: React.FC<InteractivePageCanvasProps> = ({
  file,
  mode,
  editTool = 'text',
  editColor = '#e11d48',
  editFontSize = 16,
  editTextValue = 'Sample text',
  editImageDataUrl,
  annotations = [],
  onAnnotationsChange,
  signatureDataUrl,
  signatures = [],
  onSignaturesChange,
  redactions = [],
  onRedactionsChange,
  whiteoutFillColor = '#ffffff',
  whiteoutReplacementText = '',
  whiteoutTextColor = '#18181b',
  whiteoutFontSize = 12,
  whiteouts = [],
  onWhiteoutsChange,
  stampDataUrl,
  stampSizePct = 18,
  stampRotation = 0,
  stampAspect = 1,
  stamps = [],
  onStampsChange,
  cropMargins,
  currentPage,
  onPageChange
}) => {
  const [pageCount, setPageCount] = useState(1);
  const [pageImgUrl, setPageImgUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const containerRef = useRef<HTMLDivElement>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const [drawPoints, setDrawPoints] = useState<{ x: number; y: number }[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const buf = await file.arrayBuffer();
        const doc = await loadPdfJsDocument(buf);
        if (cancelled) return;
        setPageCount(doc.numPages);
        const safePage = Math.min(Math.max(1, currentPage), doc.numPages);
        const canvas = await renderPageToCanvas(doc, safePage, 1.4);
        if (!cancelled) {
          setPageImgUrl(canvas.toDataURL('image/png'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file, currentPage]);

  const getNormCoords = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = containerRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
    };
  };

  const pageIdx = currentPage - 1;

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mode === 'crop') return;
    const pt = getNormCoords(e);

    if (mode === 'sign') {
      if (!signatureDataUrl || !onSignaturesChange) return;
      onSignaturesChange([
        ...signatures,
        {
          pageIndex: pageIdx,
          x: Math.max(0, pt.x - 0.12),
          y: Math.max(0, pt.y - 0.045),
          w: 0.24,
          h: 0.09,
          imageDataUrl: signatureDataUrl
        }
      ]);
      return;
    }

    if (mode === 'stamp') {
      if (!stampDataUrl || !onStampsChange) return;
      const wNorm = Math.min(0.6, Math.max(0.06, stampSizePct / 100));
      const hNorm = Math.min(0.45, Math.max(0.04, wNorm / Math.max(0.4, stampAspect)));
      onStampsChange([
        ...stamps,
        {
          id: crypto.randomUUID(),
          pageIndex: pageIdx,
          x: Math.max(0, Math.min(1 - wNorm, pt.x - wNorm / 2)),
          y: Math.max(0, Math.min(1 - hNorm, pt.y - hNorm / 2)),
          w: wNorm,
          h: hNorm,
          imageDataUrl: stampDataUrl,
          rotation: stampRotation
        }
      ]);
      return;
    }

    if (mode === 'edit' && editTool === 'text') {
      if (!onAnnotationsChange) return;
      onAnnotationsChange([
        ...annotations,
        {
          id: crypto.randomUUID(),
          pageIndex: pageIdx,
          type: 'text',
          x: pt.x,
          y: pt.y,
          text: editTextValue || 'Text',
          fontSize: editFontSize,
          color: editColor
        }
      ]);
      return;
    }

    if (mode === 'edit' && editTool === 'image') {
      if (!editImageDataUrl || !onAnnotationsChange) return;
      onAnnotationsChange([
        ...annotations,
        {
          id: crypto.randomUUID(),
          pageIndex: pageIdx,
          type: 'image',
          x: Math.max(0, pt.x - 0.12),
          y: Math.max(0, pt.y - 0.08),
          w: 0.24,
          h: 0.16,
          color: editColor,
          imageDataUrl: editImageDataUrl
        }
      ]);
      return;
    }

    if (mode === 'edit' && editTool === 'draw') {
      setDrawPoints([pt]);
      return;
    }

    // Box drag (rect, highlight, redact)
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (drawPoints.length > 0) {
      setDrawPoints((prev) => [...prev, getNormCoords(e)]);
      return;
    }
    if (dragStart) {
      setDragCurrent(getNormCoords(e));
    }
  };

  const handleMouseUp = () => {
    if (drawPoints.length > 1 && onAnnotationsChange) {
      onAnnotationsChange([
        ...annotations,
        {
          id: crypto.randomUUID(),
          pageIndex: pageIdx,
          type: 'draw',
          x: drawPoints[0].x,
          y: drawPoints[0].y,
          color: editColor,
          points: drawPoints
        }
      ]);
    }
    setDrawPoints([]);

    if (dragStart && dragCurrent) {
      const x = Math.min(dragStart.x, dragCurrent.x);
      const y = Math.min(dragStart.y, dragCurrent.y);
      const w = Math.abs(dragCurrent.x - dragStart.x);
      const h = Math.abs(dragCurrent.y - dragStart.y);

      if (w > 0.01 && h > 0.008) {
        if (mode === 'redact' && onRedactionsChange) {
          onRedactionsChange([
            ...redactions,
            { id: crypto.randomUUID(), pageIndex: pageIdx, x, y, w, h }
          ]);
        } else if (mode === 'whiteout' && onWhiteoutsChange) {
          onWhiteoutsChange([
            ...whiteouts,
            {
              id: crypto.randomUUID(),
              pageIndex: pageIdx,
              x,
              y,
              w,
              h,
              fillColor: whiteoutFillColor,
              replacementText: whiteoutReplacementText.trim() || undefined,
              textColor: whiteoutTextColor,
              fontSize: whiteoutFontSize
            }
          ]);
        } else if (mode === 'edit' && onAnnotationsChange && (editTool === 'rect' || editTool === 'highlight')) {
          onAnnotationsChange([
            ...annotations,
            {
              id: crypto.randomUUID(),
              pageIndex: pageIdx,
              type: editTool,
              x,
              y,
              w,
              h,
              color: editColor
            }
          ]);
        }
      }
    }
    setDragStart(null);
    setDragCurrent(null);
  };

  const handleUndo = () => {
    if (mode === 'edit' && onAnnotationsChange && annotations.length > 0) {
      onAnnotationsChange(annotations.slice(0, -1));
    } else if (mode === 'redact' && onRedactionsChange && redactions.length > 0) {
      onRedactionsChange(redactions.slice(0, -1));
    } else if (mode === 'whiteout' && onWhiteoutsChange && whiteouts.length > 0) {
      onWhiteoutsChange(whiteouts.slice(0, -1));
    } else if (mode === 'stamp' && onStampsChange && stamps.length > 0) {
      onStampsChange(stamps.slice(0, -1));
    } else if (mode === 'sign' && onSignaturesChange && signatures.length > 0) {
      onSignaturesChange(signatures.slice(0, -1));
    }
  };

  const handleClear = () => {
    if (mode === 'edit' && onAnnotationsChange) onAnnotationsChange([]);
    else if (mode === 'redact' && onRedactionsChange) onRedactionsChange([]);
    else if (mode === 'whiteout' && onWhiteoutsChange) onWhiteoutsChange([]);
    else if (mode === 'stamp' && onStampsChange) onStampsChange([]);
    else if (mode === 'sign' && onSignaturesChange) onSignaturesChange([]);
  };

  const pageAnns = annotations.filter((a) => a.pageIndex === pageIdx);
  const pageRedacts = redactions.filter((r) => r.pageIndex === pageIdx);
  const pageWhiteouts = whiteouts.filter((w) => w.pageIndex === pageIdx);
  const pageStamps = stamps.filter((s) => s.pageIndex === pageIdx);
  const pageSigs = signatures.filter((s) => s.pageIndex === pageIdx);

  return (
    <div className="space-y-3">
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            className="rounded border border-zinc-200 p-1 hover:bg-zinc-100 disabled:opacity-30 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono text-zinc-600 dark:text-zinc-300">
            Page {currentPage} / {pageCount}
          </span>
          <button
            type="button"
            disabled={currentPage >= pageCount}
            onClick={() => onPageChange(currentPage + 1)}
            className="rounded border border-zinc-200 p-1 hover:bg-zinc-100 disabled:opacity-30 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {mode !== 'crop' && (
          <div className="flex items-center gap-2">
            <span className="text-zinc-500">
              {mode === 'sign'
                ? 'Click on page to place signature'
                : mode === 'stamp'
                  ? 'Click on page to place QR code or stamp'
                  : mode === 'redact'
                    ? 'Click and drag to redact'
                    : mode === 'whiteout'
                      ? 'Click and drag to whiteout & cover'
                      : editTool === 'text'
                        ? 'Click on page to place text'
                        : 'Click and drag on page'}
            </span>
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <Undo2 className="h-3 w-3" /> Undo
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-1 text-rose-600 hover:bg-rose-50 dark:border-zinc-700 dark:hover:bg-rose-950/30"
            >
              <Trash2 className="h-3 w-3" /> Clear
            </button>
          </div>
        )}
      </div>

      {/* Interactive page surface */}
      <div className="flex justify-center overflow-auto rounded-xl border border-zinc-200 bg-zinc-100/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
        {loading ? (
          <div className="flex h-96 items-center justify-center text-xs text-zinc-500">
            Rendering page...
          </div>
        ) : (
          <div
            ref={containerRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            className={`relative inline-block select-none shadow-sm ${
              mode === 'crop' ? 'cursor-default' : 'cursor-crosshair'
            }`}
          >
            <img
              src={pageImgUrl}
              alt={`Page ${currentPage}`}
              draggable={false}
              className="block max-h-[620px] w-auto rounded bg-white"
            />

            {/* Crop overlay */}
            {mode === 'crop' && cropMargins && (
              <div
                className="pointer-events-none absolute border-2 border-dashed border-rose-500 bg-rose-500/5"
                style={{
                  top: `${cropMargins.top}%`,
                  right: `${cropMargins.right}%`,
                  bottom: `${cropMargins.bottom}%`,
                  left: `${cropMargins.left}%`
                }}
              />
            )}

            {/* Existing annotations */}
            {pageAnns.map((ann) => {
              if (ann.type === 'text') {
                return (
                  <div
                    key={ann.id}
                    className="pointer-events-none absolute whitespace-nowrap font-medium"
                    style={{
                      left: `${ann.x * 100}%`,
                      top: `${ann.y * 100}%`,
                      color: ann.color,
                      fontSize: `${Math.max(10, (ann.fontSize || 16) * 0.85)}px`
                    }}
                  >
                    {ann.text}
                  </div>
                );
              }
              if (ann.type === 'rect' || ann.type === 'highlight') {
                return (
                  <div
                    key={ann.id}
                    className="pointer-events-none absolute"
                    style={{
                      left: `${ann.x * 100}%`,
                      top: `${ann.y * 100}%`,
                      width: `${(ann.w || 0) * 100}%`,
                      height: `${(ann.h || 0) * 100}%`,
                      border: ann.type === 'rect' ? `2px solid ${ann.color}` : 'none',
                      backgroundColor: ann.type === 'highlight' ? ann.color : 'transparent',
                      opacity: ann.type === 'highlight' ? 0.35 : 1
                    }}
                  />
                );
              }
              if (ann.type === 'image' && ann.imageDataUrl) {
                return (
                  <img
                    key={ann.id}
                    src={ann.imageDataUrl}
                    alt=""
                    className="pointer-events-none absolute object-contain"
                    style={{
                      left: `${ann.x * 100}%`,
                      top: `${ann.y * 100}%`,
                      width: `${(ann.w || 0.24) * 100}%`,
                      height: `${(ann.h || 0.16) * 100}%`
                    }}
                  />
                );
              }
              return null;
            })}

            {/* SVG layer for freehand strokes */}
            {(pageAnns.some((a) => a.type === 'draw') || drawPoints.length > 1) && (
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                {pageAnns
                  .filter((a) => a.type === 'draw' && a.points)
                  .map((a) => (
                    <polyline
                      key={a.id}
                      fill="none"
                      stroke={a.color}
                      strokeWidth="0.45"
                      points={a.points!.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                    />
                  ))}
                {drawPoints.length > 1 && (
                  <polyline
                    fill="none"
                    stroke={editColor}
                    strokeWidth="0.45"
                    points={drawPoints.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                  />
                )}
              </svg>
            )}

            {/* Redaction boxes */}
            {pageRedacts.map((box) => (
              <div
                key={box.id}
                className="pointer-events-none absolute bg-black"
                style={{
                  left: `${box.x * 100}%`,
                  top: `${box.y * 100}%`,
                  width: `${box.w * 100}%`,
                  height: `${box.h * 100}%`
                }}
              />
            ))}

            {/* Whiteout cover boxes */}
            {pageWhiteouts.map((box) => (
              <div
                key={box.id}
                className="pointer-events-none absolute flex items-center overflow-hidden border border-dashed border-zinc-400/70 px-1"
                style={{
                  left: `${box.x * 100}%`,
                  top: `${box.y * 100}%`,
                  width: `${box.w * 100}%`,
                  height: `${box.h * 100}%`,
                  backgroundColor: box.fillColor || '#ffffff',
                  color: box.textColor || '#18181b',
                  fontSize: `${Math.max(9, (box.fontSize || 12) * 0.85)}px`
                }}
              >
                {box.replacementText || ''}
              </div>
            ))}

            {/* QR / Rubber Stamp overlays */}
            {pageStamps.map((st) => (
              <img
                key={st.id}
                src={st.imageDataUrl}
                alt="Stamp"
                className="pointer-events-none absolute object-contain"
                style={{
                  left: `${st.x * 100}%`,
                  top: `${st.y * 100}%`,
                  width: `${st.w * 100}%`,
                  height: `${st.h * 100}%`,
                  transform: st.rotation ? `rotate(${-st.rotation}deg)` : undefined
                }}
              />
            ))}

            {/* Signature overlays */}
            {pageSigs.map((sig, idx) => (
              <img
                key={idx}
                src={sig.imageDataUrl}
                alt="Signature"
                className="pointer-events-none absolute object-contain"
                style={{
                  left: `${sig.x * 100}%`,
                  top: `${sig.y * 100}%`,
                  width: `${sig.w * 100}%`,
                  height: `${sig.h * 100}%`
                }}
              />
            ))}

            {/* Live drag preview */}
            {dragStart && dragCurrent && (
              <div
                className="pointer-events-none absolute border border-dashed"
                style={{
                  left: `${Math.min(dragStart.x, dragCurrent.x) * 100}%`,
                  top: `${Math.min(dragStart.y, dragCurrent.y) * 100}%`,
                  width: `${Math.abs(dragCurrent.x - dragStart.x) * 100}%`,
                  height: `${Math.abs(dragCurrent.y - dragStart.y) * 100}%`,
                  borderColor:
                    mode === 'redact'
                      ? '#000000'
                      : mode === 'whiteout'
                        ? '#71717a'
                        : editColor,
                  backgroundColor:
                    mode === 'redact'
                      ? 'rgba(0,0,0,0.65)'
                      : mode === 'whiteout'
                        ? 'rgba(255,255,255,0.85)'
                        : 'rgba(225,29,72,0.12)'
                }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};
