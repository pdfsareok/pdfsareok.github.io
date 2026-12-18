import React, { useEffect, useRef, useState } from 'react';
import { Eraser, Type, PenLine, Upload } from 'lucide-react';

interface SignaturePadProps {
  onSignatureReady: (dataUrl: string | null) => void;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({ onSignatureReady }) => {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedName, setTypedName] = useState('Arjun Ramphal');
  const [inkColor, setInkColor] = useState('#18181b');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  const exportCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onSignatureReady(canvas.toDataURL('image/png'));
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    onSignatureReady(null);
  };

  useEffect(() => {
    if (tab !== 'type') return;
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 140;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = inkColor;
    ctx.font = 'italic 54px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedName || 'Signature', 240, 74);
    onSignatureReady(canvas.toDataURL('image/png'));
  }, [tab, typedName, inkColor, onSignatureReady]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvasRef.current!.width,
      y: ((e.clientY - rect.top) / rect.height) * canvasRef.current!.height
    };
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-1 text-xs dark:border-zinc-800 dark:bg-zinc-950">
        <button
          type="button"
          onClick={() => setTab('draw')}
          className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 font-medium ${
            tab === 'draw' ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100' : 'text-zinc-500'
          }`}
        >
          <PenLine className="h-3.5 w-3.5" /> Draw
        </button>
        <button
          type="button"
          onClick={() => setTab('type')}
          className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 font-medium ${
            tab === 'type' ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100' : 'text-zinc-500'
          }`}
        >
          <Type className="h-3.5 w-3.5" /> Type
        </button>
        <button
          type="button"
          onClick={() => setTab('upload')}
          className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 font-medium ${
            tab === 'upload' ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100' : 'text-zinc-500'
          }`}
        >
          <Upload className="h-3.5 w-3.5" /> Image
        </button>
      </div>

      {tab === 'draw' && (
        <div className="space-y-2">
          <canvas
            ref={canvasRef}
            width={420}
            height={130}
            onPointerDown={(e) => {
              drawingRef.current = true;
              const ctx = canvasRef.current!.getContext('2d')!;
              const pos = getPos(e);
              ctx.strokeStyle = inkColor;
              ctx.lineWidth = 3;
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.beginPath();
              ctx.moveTo(pos.x, pos.y);
            }}
            onPointerMove={(e) => {
              if (!drawingRef.current) return;
              const ctx = canvasRef.current!.getContext('2d')!;
              const pos = getPos(e);
              ctx.lineTo(pos.x, pos.y);
              ctx.stroke();
            }}
            onPointerUp={() => {
              if (!drawingRef.current) return;
              drawingRef.current = false;
              exportCanvas();
            }}
            className="w-full touch-none rounded-lg border border-zinc-300 bg-white dark:border-zinc-700"
          />
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5">
              {['#18181b', '#1d4ed8', '#e11d48'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setInkColor(c)}
                  className={`h-5 w-5 rounded-full border-2 ${inkColor === c ? 'border-zinc-900 dark:border-white' : 'border-transparent'}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={clearCanvas}
              className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
            >
              <Eraser className="h-3.5 w-3.5" /> Clear
            </button>
          </div>
        </div>
      )}

      {tab === 'type' && (
        <div className="space-y-2">
          <input
            type="text"
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder="Type your signature"
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          />
          <div
            className="flex h-20 items-center justify-center rounded-lg border border-zinc-200 bg-white font-serif text-3xl italic dark:border-zinc-800"
            style={{ color: inkColor }}
          >
            {typedName || 'Signature'}
          </div>
        </div>
      )}

      {tab === 'upload' && (
        <input
          type="file"
          accept="image/png,image/jpeg"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const reader = new FileReader();
            reader.onload = () => onSignatureReady(String(reader.result));
            reader.readAsDataURL(f);
          }}
          className="w-full text-xs text-zinc-600 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-900 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white dark:text-zinc-300 dark:file:bg-zinc-100 dark:file:text-zinc-900"
        />
      )}
    </div>
  );
};
