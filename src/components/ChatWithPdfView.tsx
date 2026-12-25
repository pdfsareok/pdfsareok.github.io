import React, { useEffect, useRef, useState } from 'react';
import { Send, Loader2, Sparkles, Download, Trash2 } from 'lucide-react';
import {
  askPdfQuestion,
  indexPdfForChat,
  type ChatCitation,
  type IndexedPdfPage,
  type LlmProvider
} from '../lib/engines/intelligenceEngine';
import { downloadBlob, stripExtension } from '../lib/pdfjs';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: ChatCitation[];
}

interface ChatWithPdfViewProps {
  file: File;
  provider: LlmProvider;
  apiKey: string;
}

const STARTER_PROMPTS = [
  'What is the main topic of this document?',
  'List the key dates, numbers, or deadlines mentioned.',
  'Summarize the main conclusions or action items.'
];

export const ChatWithPdfView: React.FC<ChatWithPdfViewProps> = ({ file, provider, apiKey }) => {
  const [pages, setPages] = useState<IndexedPdfPage[]>([]);
  const [indexing, setIndexing] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setIndexing(true);
    setMessages([]);
    setError('');
    indexPdfForChat(file)
      .then((indexed) => {
        if (!cancelled) setPages(indexed);
      })
      .catch(() => {
        if (!cancelled) setError('Could not extract text from this PDF.');
      })
      .finally(() => {
        if (!cancelled) setIndexing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendQuestion = async (qText: string) => {
    const q = qText.trim();
    if (!q || sending || indexing) return;
    setError('');
    setInput('');
    const userMsg: ChatMessage = { id: crypto.randomUUID(), role: 'user', text: q };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setSending(true);

    try {
      const res = await askPdfQuestion(
        pages,
        q,
        nextHistory.map((m) => ({ role: m.role, text: m.text })),
        provider,
        apiKey
      );
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: res.answer,
          citations: res.citations
        }
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to answer question.');
    } finally {
      setSending(false);
    }
  };

  const exportTranscript = () => {
    const md = messages
      .map((m) => `### ${m.role === 'user' ? 'Question' : 'Answer'}\n\n${m.text}`)
      .join('\n\n---\n\n');
    downloadBlob(
      new Blob([md], { type: 'text/markdown;charset=utf-8' }),
      `${stripExtension(file.name)}_chat.md`
    );
  };

  const totalWords = pages.reduce(
    (sum, p) => sum + (p.text ? p.text.split(/\s+/).length : 0),
    0
  );

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 text-xs dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-rose-600" />
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            {indexing
              ? 'Indexing PDF text...'
              : `Indexed ${pages.length} page(s) (${totalWords.toLocaleString()} words)`}
          </span>
        </div>
        {messages.length > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={exportTranscript}
              className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <Download className="h-3 w-3" /> Export
            </button>
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-1 text-zinc-500 hover:text-rose-600 dark:border-zinc-700"
            >
              <Trash2 className="h-3 w-3" /> Clear
            </button>
          </div>
        )}
      </div>

      <div className="max-h-[460px] min-h-[300px] space-y-4 overflow-y-auto p-4 text-xs">
        {!indexing && messages.length === 0 && (
          <div className="space-y-3 py-6 text-center">
            <p className="text-zinc-500">
              Ask any question about <span className="font-medium text-zinc-800 dark:text-zinc-200">{file.name}</span>.
              {provider === 'offline'
                ? ' Running in 100% offline passage-retrieval mode.'
                : ` Powered by ${provider.toUpperCase()} (BYOK).`}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendQuestion(prompt)}
                  className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-left text-[11px] text-zinc-700 transition hover:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-400"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] whitespace-pre-wrap rounded-xl px-3.5 py-2.5 leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200'
              }`}
            >
              {msg.text}
            </div>
            {msg.citations && msg.citations.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {msg.citations.map((cit, i) => (
                  <span
                    key={i}
                    title={cit.snippet}
                    className="rounded-full border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[10px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                  >
                    Page {cit.pageNumber}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="flex items-center gap-2 text-zinc-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching document...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="border-t border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
        className="flex gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={indexing || sending}
          placeholder="Ask a question about this PDF..."
          className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
        />
        <button
          type="submit"
          disabled={indexing || sending || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
        >
          <Send className="h-3.5 w-3.5" /> Ask
        </button>
      </form>
    </div>
  );
};
