import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Moon,
  Sun,
  ShieldCheck,
  Layers,
  Layers2,
  Scissors,
  Columns2,
  HardDrive,
  Trash2,
  FileMinus2,
  FilePlus2,
  FileOutput,
  LayoutGrid,
  ArrowUpDown,
  Bookmark,
  Camera,
  Minimize2,
  Wrench,
  Compass,
  ScanText,
  Image,
  Smartphone,
  ImageDown,
  FileText,
  Type,
  BookMarked,
  Presentation,
  Table,
  Code2,
  Images,
  FileType,
  MonitorPlay,
  FileSpreadsheet,
  Sheet,
  Globe,
  BookText,
  AlignLeft,
  Archive,
  RotateCw,
  Hash,
  PanelTop,
  ListOrdered,
  Stamp,
  DropletOff,
  Crop,
  Maximize2,
  Grid2x2,
  BookOpen,
  Contrast,
  Palette,
  Eraser,
  QrCode,
  Pencil,
  FormInput,
  Unlock,
  Lock,
  FileBadge,
  Link2,
  PenTool,
  EyeOff,
  GitCompare,
  MessageSquareText,
  Sparkles,
  Languages,
  Volume2,
  FileCode,
  Calculator,
  Workflow,
  Pin,
  Clock,
  WifiOff
} from 'lucide-react';
import { CATEGORIES, TOOLS, type ToolCategory, type ToolDefinition, type ToolId } from './types/tools';
import { ToolWorkspace } from './components/ToolWorkspace';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Layers,
  Layers2,
  Scissors,
  Columns2,
  HardDrive,
  Trash2,
  FileMinus2,
  FilePlus2,
  FileOutput,
  LayoutGrid,
  ArrowUpDown,
  Bookmark,
  Camera,
  Minimize2,
  Wrench,
  Compass,
  ScanText,
  Image,
  Smartphone,
  ImageDown,
  FileText,
  Type,
  BookMarked,
  Presentation,
  Table,
  Code2,
  Images,
  FileType,
  MonitorPlay,
  FileSpreadsheet,
  Sheet,
  Globe,
  BookText,
  AlignLeft,
  Archive,
  RotateCw,
  Hash,
  PanelTop,
  ListOrdered,
  Stamp,
  DropletOff,
  Crop,
  Maximize2,
  Grid2x2,
  BookOpen,
  Contrast,
  Palette,
  Eraser,
  QrCode,
  Pencil,
  FormInput,
  Unlock,
  Lock,
  FileBadge,
  Link2,
  PenTool,
  EyeOff,
  GitCompare,
  MessageSquareText,
  Sparkles,
  Languages,
  Volume2,
  FileCode,
  Calculator,
  Workflow
};

const PINNED_STORAGE_KEY = 'pdfsareok_pinned_tools';
const RECENT_STORAGE_KEY = 'pdfsareok_recent_tools';

function getToolFromPath(pathname: string): ToolDefinition | null {
  const slug = pathname.replace(/^\/+|\/+$/g, '');
  if (!slug) return null;
  return TOOLS.find((t) => t.id === slug) || null;
}

function loadIdList(key: string): ToolId[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = new Set(TOOLS.map((t) => t.id));
    return parsed.filter((id): id is ToolId => typeof id === 'string' && valid.has(id as ToolId));
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTool, setActiveTool] = useState<ToolDefinition | null>(() =>
    getToolFromPath(window.location.pathname)
  );
  const [queuedFiles, setQueuedFiles] = useState<File[] | undefined>(undefined);
  const [category, setCategory] = useState<ToolCategory>('all');
  const [query, setQuery] = useState('');
  const [pinnedIds, setPinnedIds] = useState<ToolId[]>(() => loadIdList(PINNED_STORAGE_KEY));
  const [recentIds, setRecentIds] = useState<ToolId[]>(() => loadIdList(RECENT_STORAGE_KEY));
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem('pdfsareok_theme');
    if (saved) return saved === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('pdfsareok_theme', dark ? 'dark' : 'light');
  }, [dark]);

  // Sync browser Online/Offline indicator (PWA)
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Sync document title with active tool
  useEffect(() => {
    document.title = activeTool
      ? `${activeTool.name} | pdfsareok.`
      : 'pdfsareok. | Minimalist Client-Side PDF Suite';
  }, [activeTool]);

  // Browser back/forward navigation support
  useEffect(() => {
    const onPopState = () => {
      setActiveTool(getToolFromPath(window.location.pathname));
      setQueuedFiles(undefined);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const recordRecent = useCallback((id: ToolId) => {
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 6);
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const openTool = useCallback(
    (tool: ToolDefinition | null, initialFiles?: File[]) => {
      setActiveTool(tool);
      setQueuedFiles(initialFiles);
      const targetPath = tool ? `/${tool.id}` : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ toolId: tool?.id || null }, '', targetPath);
      }
      if (tool) {
        recordRecent(tool.id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [recordRecent]
  );

  const handleContinueWithTool = useCallback(
    (toolId: ToolId, file: File) => {
      const nextTool = TOOLS.find((t) => t.id === toolId);
      if (nextTool) {
        openTool(nextTool, [file]);
      }
    },
    [openTool]
  );

  const togglePin = useCallback((id: ToolId, e: React.MouseEvent) => {
    e.stopPropagation();
    setPinnedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
      localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  // '/' keyboard shortcut to focus search, Escape to go back home
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        openTool(null);
        setTimeout(() => searchRef.current?.focus(), 20);
      } else if (e.key === 'Escape' && activeTool) {
        openTool(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTool, openTool]);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOLS.filter((t) => {
      const catMatch = category === 'all' || t.category === category;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const pinnedTools = useMemo(
    () =>
      pinnedIds
        .map((id) => TOOLS.find((t) => t.id === id))
        .filter((t): t is ToolDefinition => Boolean(t)),
    [pinnedIds]
  );

  const recentTools = useMemo(
    () =>
      recentIds
        .filter((id) => !pinnedIds.includes(id))
        .map((id) => TOOLS.find((t) => t.id === id))
        .filter((t): t is ToolDefinition => Boolean(t)),
    [recentIds, pinnedIds]
  );

  const renderToolCard = (tool: ToolDefinition) => {
    const Icon = ICON_MAP[tool.icon] || FileText;
    const isPinned = pinnedIds.includes(tool.id);
    return (
      <div
        key={tool.id}
        role="button"
        tabIndex={0}
        onClick={() => openTool(tool)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openTool(tool);
          }
        }}
        className="group relative flex cursor-pointer flex-col items-start rounded-xl border border-zinc-200/90 bg-white p-4 text-left transition-all hover:border-zinc-900 hover:shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:border-zinc-800 dark:bg-zinc-900/50 dark:hover:border-zinc-400"
      >
        <div className="mb-3 flex w-full items-center justify-between gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 transition-colors group-hover:border-rose-200 group-hover:bg-rose-50 group-hover:text-rose-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:group-hover:border-rose-900/60 dark:group-hover:bg-rose-950/30 dark:group-hover:text-rose-400">
            <Icon className="h-4 w-4" />
          </div>
          <div className="flex items-center gap-1.5">
            {tool.badge && (
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                {tool.badge}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => togglePin(tool.id, e)}
              title={isPinned ? 'Unpin tool' : 'Pin tool to top'}
              aria-label={isPinned ? `Unpin ${tool.name}` : `Pin ${tool.name}`}
              className={`rounded-md p-1 transition ${
                isPinned
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-zinc-300 opacity-0 group-hover:opacity-100 hover:text-zinc-700 dark:text-zinc-600 dark:hover:text-zinc-300'
              }`}
            >
              <Pin className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} />
            </button>
          </div>
        </div>
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{tool.name}</h2>
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          {tool.description}
        </p>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 transition-colors dark:bg-zinc-950 dark:text-zinc-100">
      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-zinc-50/85 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/85">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => {
              openTool(null);
              setQuery('');
            }}
            className="flex items-center gap-1.5 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
          >
            <span>pdfsareok</span>
            <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
          </button>

          <div className="flex items-center gap-2">
            {isOffline && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                <WifiOff className="h-3 w-3" /> Offline ready
              </span>
            )}
            <a
              href="https://mediaisok.arjunramphal.dev"
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:border-zinc-900 hover:text-zinc-900 sm:inline-flex dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-100"
            >
              Media Tools
            </a>
            <button
              type="button"
              onClick={() => openTool(TOOLS.find((t) => t.id === 'workflows') || null)}
              className="hidden rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-900 sm:inline-flex dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-500"
            >
              Workflows
            </button>
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-zinc-900 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-100"
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        {activeTool ? (
          <ToolWorkspace
            key={activeTool.id}
            tool={activeTool}
            initialFiles={queuedFiles}
            onContinueWithTool={handleContinueWithTool}
            onBack={() => openTool(null)}
          />
        ) : (
          <div className="space-y-8">
            {/* Minimal Hero */}
            <section className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                {TOOLS.length} PDF tools. 100% client-side. Files never leave your device.
              </div>
              <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl dark:text-zinc-100">
                Every PDF tool, minus the noise.
              </h1>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Merge, split, compress, OCR, convert, impose, flatten, sanitize, sign, redact, compare, and automate PDFs directly in your browser.
              </p>
            </section>

            {/* Search + Category Filter Row */}
            <section className="space-y-4">
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search tools (press /)"
                  className="w-full rounded-xl border border-zinc-200 bg-white py-2.5 pr-4 pl-10 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-400"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      category === cat.id
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-100'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Pinned Tools Row */}
            {!query && category === 'all' && pinnedTools.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
                  <Pin className="h-3 w-3 text-rose-600" /> Pinned
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {pinnedTools.map(renderToolCard)}
                </div>
              </section>
            )}

            {/* Recent Tools Strip */}
            {!query && category === 'all' && recentTools.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
                  <Clock className="h-3 w-3" /> Recent
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentTools.map((tool) => {
                    const Icon = ICON_MAP[tool.icon] || FileText;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => openTool(tool)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-500 dark:hover:text-zinc-100"
                      >
                        <Icon className="h-3.5 w-3.5 text-zinc-500" />
                        {tool.name}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Minimal Tool Grid */}
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredTools.map(renderToolCard)}
            </section>

            {filteredTools.length === 0 && (
              <div className="rounded-xl border border-dashed border-zinc-300 py-12 text-center text-sm text-zinc-500 dark:border-zinc-800">
                No tools matching "{query}".
              </div>
            )}
          </div>
        )}
      </main>

      {/* Minimal Footer */}
      <footer className="mt-12 border-t border-zinc-200/70 py-6 dark:border-zinc-800/70">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-zinc-500 sm:px-6">
          <span>pdfsareok.arjunramphal.dev</span>
          <span>All processing runs locally in your browser. Works offline.</span>
        </div>
      </footer>
    </div>
  );
}
