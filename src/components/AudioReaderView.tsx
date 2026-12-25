import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, Square, SkipBack, SkipForward, Volume2, Download } from 'lucide-react';
import { downloadBlob, extractStructuredText, stripExtension } from '../lib/pdfjs';

interface AudioSentence {
  pageNumber: number;
  text: string;
}

interface AudioReaderViewProps {
  file: File;
}

export const AudioReaderView: React.FC<AudioReaderViewProps> = ({ file }) => {
  const [sentences, setSentences] = useState<AudioSentence[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState('');
  const [rate, setRate] = useState(1);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);

  const speakingRef = useRef(false);
  const rateRef = useRef(rate);
  const voiceRef = useRef(selectedVoiceUri);
  rateRef.current = rate;
  voiceRef.current = selectedVoiceUri;

  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!supported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (!voiceRef.current && list.length > 0) {
        const defaultEn = list.find((v) => v.default) || list.find((v) => v.lang.startsWith('en')) || list[0];
        if (defaultEn) setSelectedVoiceUri(defaultEn.voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      window.speechSynthesis.cancel();
    };
  }, [supported]);

  useEffect(() => {
    let cancelled = false;
    if (supported) window.speechSynthesis.cancel();
    speakingRef.current = false;
    setSpeaking(false);
    setPaused(false);
    setCurrentIndex(0);
    setLoading(true);
    setError('');

    extractStructuredText(file)
      .then((pages) => {
        if (cancelled) return;
        setPageCount(pages.length);
        const flat: AudioSentence[] = [];
        for (const p of pages) {
          const clean = p.plainText.replace(/\s+/g, ' ').trim();
          if (!clean) continue;
          const parts = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [clean];
          for (const part of parts) {
            const t = part.trim();
            if (t.length > 1) flat.push({ pageNumber: p.pageNumber, text: t });
          }
        }
        setSentences(flat);
        if (flat.length === 0) {
          setError('No selectable text found in this PDF. Run OCR PDF first to read scanned pages aloud.');
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not read PDF text.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (supported) window.speechSynthesis.cancel();
    };
  }, [file, supported]);

  const speakFrom = (index: number) => {
    if (!supported || sentences.length === 0) return;
    if (index < 0 || index >= sentences.length) {
      speakingRef.current = false;
      setSpeaking(false);
      setPaused(false);
      return;
    }

    window.speechSynthesis.cancel();
    speakingRef.current = true;
    setSpeaking(true);
    setPaused(false);
    setCurrentIndex(index);

    const utter = new SpeechSynthesisUtterance(sentences[index].text);
    utter.rate = rateRef.current;
    const matchVoice = voices.find((v) => v.voiceURI === voiceRef.current);
    if (matchVoice) utter.voice = matchVoice;

    utter.onend = () => {
      if (speakingRef.current) {
        speakFrom(index + 1);
      }
    };
    utter.onerror = () => {
      speakingRef.current = false;
      setSpeaking(false);
      setPaused(false);
    };

    window.speechSynthesis.speak(utter);
  };

  const togglePlayPause = () => {
    if (!supported || sentences.length === 0) return;
    if (speaking && !paused) {
      window.speechSynthesis.pause();
      setPaused(true);
    } else if (speaking && paused) {
      window.speechSynthesis.resume();
      setPaused(false);
    } else {
      speakFrom(currentIndex);
    }
  };

  const stop = () => {
    if (!supported) return;
    speakingRef.current = false;
    window.speechSynthesis.cancel();
    setSpeaking(false);
    setPaused(false);
  };

  const jumpToPage = (pageNum: number) => {
    const idx = sentences.findIndex((s) => s.pageNumber === pageNum);
    if (idx >= 0) {
      if (speaking) speakFrom(idx);
      else setCurrentIndex(idx);
    }
  };

  const pagesWithText = useMemo(
    () => Array.from(new Set(sentences.map((s) => s.pageNumber))),
    [sentences]
  );

  const exportScript = () => {
    const script = sentences.map((s) => `[Page ${s.pageNumber}] ${s.text}`).join('\n');
    downloadBlob(
      new Blob([script], { type: 'text/plain;charset=utf-8' }),
      `${stripExtension(file.name)}_narration_script.txt`
    );
  };

  const currentSentence = sentences[currentIndex];

  return (
    <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          <Volume2 className="h-4 w-4 text-rose-600" />
          <span>
            {loading
              ? 'Extracting text for speech...'
              : `${sentences.length} sentence(s) across ${pageCount} page(s)`}
          </span>
        </div>
        {sentences.length > 0 && (
          <button
            type="button"
            onClick={exportScript}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:border-zinc-900 dark:border-zinc-700 dark:text-zinc-300"
          >
            <Download className="h-3 w-3" /> Export Script (.txt)
          </button>
        )}
      </div>

      {!supported && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
          Your browser does not support Web Speech synthesis. You can still export the narration script above.
        </p>
      )}

      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </p>
      )}

      {!loading && sentences.length > 0 && (
        <>
          {/* Player controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => speakFrom(Math.max(0, currentIndex - 1))}
              className="rounded-lg border border-zinc-200 p-2 hover:border-zinc-900 dark:border-zinc-700"
              aria-label="Previous sentence"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={togglePlayPause}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {speaking && !paused ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {speaking && !paused ? 'Pause' : paused ? 'Resume' : 'Read Aloud'}
            </button>
            <button
              type="button"
              onClick={stop}
              disabled={!speaking}
              className="rounded-lg border border-zinc-200 p-2 hover:border-zinc-900 disabled:opacity-30 dark:border-zinc-700"
              aria-label="Stop"
            >
              <Square className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => speakFrom(Math.min(sentences.length - 1, currentIndex + 1))}
              className="rounded-lg border border-zinc-200 p-2 hover:border-zinc-900 dark:border-zinc-700"
              aria-label="Next sentence"
            >
              <SkipForward className="h-4 w-4" />
            </button>

            <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5 text-zinc-500">
                Speed
                <select
                  value={rate}
                  onChange={(e) => setRate(Number(e.target.value))}
                  className="rounded border border-zinc-300 bg-white px-2 py-1 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                >
                  {[0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
                    <option key={r} value={r}>
                      {r}x
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-zinc-500">
                Jump to Page
                <select
                  value={currentSentence?.pageNumber || 1}
                  onChange={(e) => jumpToPage(Number(e.target.value))}
                  className="rounded border border-zinc-300 bg-white px-2 py-1 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                >
                  {pagesWithText.map((p) => (
                    <option key={p} value={p}>
                      Page {p}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {voices.length > 0 && (
            <div className="text-xs">
              <label className="mb-1 block text-zinc-500">Voice</label>
              <select
                value={selectedVoiceUri}
                onChange={(e) => setSelectedVoiceUri(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
              >
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Live highlighted reading transcript */}
          <div className="max-h-96 space-y-1.5 overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            {sentences.map((s, idx) => {
              const active = idx === currentIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => speakFrom(idx)}
                  className={`block w-full rounded-lg px-2.5 py-1.5 text-left transition ${
                    active
                      ? 'bg-rose-50 font-medium text-zinc-900 ring-1 ring-rose-300 dark:bg-rose-950/40 dark:text-zinc-100 dark:ring-rose-800'
                      : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900'
                  }`}
                >
                  <span className="mr-2 font-mono text-[10px] text-zinc-400">p.{s.pageNumber}</span>
                  {s.text}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
