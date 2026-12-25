import { jsPDF } from 'jspdf';
import { ProcessedOutput } from '../../types/tools';
import { extractStructuredText, stripExtension } from '../pdfjs';

export type LlmProvider = 'offline' | 'gemini' | 'openai' | 'groq';

const STOP_WORDS = new Set([
  'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on',
  'with', 'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we',
  'say', 'her', 'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their',
  'what', 'so', 'up', 'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when', 'is',
  'are', 'was', 'were', 'been', 'has', 'had', 'can', 'could', 'should', 'may', 'might', 'also'
]);

function extractiveSummarize(fullText: string, maxSentences: number): string {
  const cleaned = fullText.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'No selectable text found in this PDF. Try running OCR PDF first.';

  const rawSentences = cleaned.match(/[^.!?]+[.!?]+/g) || [cleaned];
  const sentences = rawSentences.map((s) => s.trim()).filter((s) => s.length > 25);
  if (sentences.length <= maxSentences) return sentences.join('\n\n');

  // Word frequency scoring (TF)
  const freq = new Map<string, number>();
  for (const s of sentences) {
    const words = s.toLowerCase().match(/[a-z]{3,}/g) || [];
    for (const w of words) {
      if (!STOP_WORDS.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
    }
  }

  const scored = sentences.map((sentence, idx) => {
    const words = sentence.toLowerCase().match(/[a-z]{3,}/g) || [];
    let score = 0;
    for (const w of words) score += freq.get(w) || 0;
    score = score / Math.max(1, Math.sqrt(words.length));
    // Slight positional boost for opening sentences
    if (idx < 3) score *= 1.15;
    return { idx, sentence, score };
  });

  const top = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .sort((a, b) => a.idx - b.idx);

  const wordCount = cleaned.split(/\s+/).length;
  const readMins = Math.max(1, Math.round(wordCount / 220));

  return [
    `## Key Takeaways (${wordCount.toLocaleString()} words, ~${readMins} min read)`,
    '',
    ...top.map((t) => `- ${t.sentence}`)
  ].join('\n');
}

async function callLlm(
  provider: Exclude<LlmProvider, 'offline'>,
  apiKey: string,
  systemPrompt: string,
  userContent: string
): Promise<string> {
  if (!apiKey.trim()) throw new Error(`Please provide your ${provider.toUpperCase()} API key.`);

  const truncated = userContent.slice(0, 48000);

  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${systemPrompt}\n\n${truncated}` }] }]
      })
    });
    if (!res.ok) throw new Error(`Gemini API error (${res.status}): ${await res.text()}`);
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
  }

  const endpoint =
    provider === 'groq'
      ? 'https://api.groq.com/openai/v1/chat/completions'
      : 'https://api.openai.com/v1/chat/completions';
  const model = provider === 'groq' ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini';

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: truncated }
      ]
    })
  });
  if (!res.ok) throw new Error(`${provider.toUpperCase()} API error (${res.status}): ${await res.text()}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content || 'No response generated.';
}

export async function summarizePdf(
  file: File,
  provider: LlmProvider,
  apiKey: string,
  length: 'short' | 'medium' | 'detailed',
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(25);
  const pages = await extractStructuredText(file);
  const fullText = pages.map((p) => p.plainText).join('\n\n').trim();
  onProgress?.(55);

  let summaryText: string;
  if (provider === 'offline') {
    const count = length === 'short' ? 5 : length === 'medium' ? 10 : 16;
    summaryText = extractiveSummarize(fullText, count);
  } else {
    const prompt =
      length === 'short'
        ? 'Provide a crisp 5-bullet executive summary of this PDF document.'
        : length === 'medium'
          ? 'Provide a clear structured summary with Overview, Key Points, and Actionable Takeaways in Markdown.'
          : 'Provide a comprehensive section-by-section summary with key facts, figures, and conclusions in Markdown.';
    summaryText = await callLlm(provider, apiKey, prompt, fullText);
  }

  onProgress?.(100);
  const blob = new Blob([summaryText], { type: 'text/markdown;charset=utf-8' });
  return {
    blob,
    filename: `${stripExtension(file.name)}_summary.md`,
    originalSize: file.size,
    summary: `Generated ${length} summary (${provider === 'offline' ? '100% offline' : provider.toUpperCase()}).`,
    previewText: summaryText
  };
}

export async function translatePdf(
  file: File,
  targetLang: string,
  provider: 'free-api' | 'gemini' | 'openai' | 'groq',
  apiKey: string,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(15);
  const pages = await extractStructuredText(file);
  const translatedPages: string[] = [];

  if (provider !== 'free-api') {
    for (let i = 0; i < pages.length; i++) {
      const text = pages[i].plainText.trim();
      if (!text) {
        translatedPages.push('');
        continue;
      }
      const translated = await callLlm(
        provider,
        apiKey,
        `Translate the following PDF page cleanly into ${targetLang}. Preserve headings and paragraph breaks. Output only the translation.`,
        text
      );
      translatedPages.push(translated);
      onProgress?.(15 + Math.round(((i + 1) / pages.length) * 70));
    }
  } else {
    // Free MyMemory client-side translation API (chunked at 450 chars)
    for (let i = 0; i < pages.length; i++) {
      const text = pages[i].plainText.trim();
      if (!text) {
        translatedPages.push('');
        continue;
      }
      const chunks: string[] = [];
      let cursor = 0;
      while (cursor < text.length && chunks.length < 12) {
        chunks.push(text.slice(cursor, cursor + 450));
        cursor += 450;
      }
      const outChunks: string[] = [];
      for (const chunk of chunks) {
        const res = await fetch(
          `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=autodetect|${encodeURIComponent(targetLang)}`
        );
        const data = await res.json();
        outChunks.push(data?.responseData?.translatedText || chunk);
      }
      translatedPages.push(outChunks.join(' '));
      onProgress?.(15 + Math.round(((i + 1) / pages.length) * 70));
    }
  }

  // Render translated output into a clean PDF
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  translatedPages.forEach((content, idx) => {
    if (idx > 0) pdf.addPage();
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);
    pdf.setTextColor(24, 24, 27);
    const lines = pdf.splitTextToSize(content || '(Blank page)', 515);
    let y = 52;
    for (const line of lines) {
      if (y > 790) {
        pdf.addPage();
        y = 52;
      }
      pdf.text(line, 40, y);
      y += 16;
    }
  });

  onProgress?.(100);
  const fullTranslated = translatedPages
    .map((p, i) => `--- Page ${i + 1} ---\n${p}`)
    .join('\n\n');

  return {
    blob: pdf.output('blob'),
    filename: `${stripExtension(file.name)}_${targetLang}.pdf`,
    originalSize: file.size,
    summary: `Translated ${pages.length} page(s) to ${targetLang}.`,
    previewText: fullTranslated
  };
}

export async function pdfToMarkdown(
  file: File,
  includePageHeaders: boolean,
  onProgress?: (pct: number) => void
): Promise<ProcessedOutput> {
  onProgress?.(25);
  const pages = await extractStructuredText(file);

  // Compute global median font size to infer headings accurately
  const allSizes = pages.flatMap((p) => p.items.map((i) => i.fontSize)).sort((a, b) => a - b);
  const bodySize = allSizes.length > 0 ? allSizes[Math.floor(allSizes.length * 0.5)] : 12;

  const mdSections: string[] = [];

  pages.forEach((page, idx) => {
    const outLines: string[] = [];
    if (includePageHeaders && pages.length > 1) {
      outLines.push(`<!-- Page ${page.pageNumber} -->`);
    }

    const lines = page.plainText.split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      const match = page.items.find((it) => line.startsWith(it.str.trim()));
      const fs = match ? match.fontSize : bodySize;

      if (/^[•·▪◦-]\s+/.test(line)) {
        outLines.push(`- ${line.replace(/^[•·▪◦-]\s+/, '')}`);
      } else if (fs >= bodySize * 1.55 && line.length < 120) {
        outLines.push(`\n# ${line}\n`);
      } else if (fs >= bodySize * 1.28 && line.length < 120) {
        outLines.push(`\n## ${line}\n`);
      } else if (fs >= bodySize * 1.12 && line.length < 100) {
        outLines.push(`\n### ${line}\n`);
      } else {
        outLines.push(line);
      }
    }

    mdSections.push(outLines.join('\n'));
    onProgress?.(25 + Math.round(((idx + 1) / pages.length) * 70));
  });

  const markdown = mdSections.join('\n\n---\n\n').replace(/\n{3,}/g, '\n\n').trim();
  onProgress?.(100);

  return {
    blob: new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
    filename: `${stripExtension(file.name)}.md`,
    originalSize: file.size,
    summary: `Converted ${pages.length} page(s) to structured Markdown.`,
    previewText: markdown
  };
}

export interface ChatCitation {
  pageNumber: number;
  snippet: string;
  score: number;
}

export interface PdfChatAnswer {
  answer: string;
  citations: ChatCitation[];
}

export interface IndexedPdfPage {
  pageNumber: number;
  text: string;
}

export async function indexPdfForChat(file: File): Promise<IndexedPdfPage[]> {
  const pages = await extractStructuredText(file);
  return pages.map((p) => ({
    pageNumber: p.pageNumber,
    text: p.plainText.replace(/\s+/g, ' ').trim()
  }));
}

function tokenizeQuery(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]{2,}/g) || []).filter((w) => !STOP_WORDS.has(w));
}

function retrieveRelevantPassages(
  pages: IndexedPdfPage[],
  question: string,
  topK = 4
): ChatCitation[] {
  const qTokens = tokenizeQuery(question);
  if (qTokens.length === 0) return [];

  interface Passage {
    pageNumber: number;
    text: string;
    tokens: string[];
  }

  const passages: Passage[] = [];
  for (const page of pages) {
    if (!page.text) continue;
    const sentences = page.text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [page.text];
    // Group every 2-3 sentences into a sliding passage window
    for (let i = 0; i < sentences.length; i += 2) {
      const chunk = sentences.slice(i, i + 3).join(' ').trim();
      if (chunk.length < 15) continue;
      passages.push({
        pageNumber: page.pageNumber,
        text: chunk,
        tokens: tokenizeQuery(chunk)
      });
    }
  }

  if (passages.length === 0) return [];

  const avgLen =
    passages.reduce((acc, p) => acc + p.tokens.length, 0) / Math.max(1, passages.length);
  const df = new Map<string, number>();
  for (const t of new Set(qTokens)) {
    let count = 0;
    for (const p of passages) {
      if (p.tokens.includes(t)) count++;
    }
    df.set(t, count);
  }

  const k1 = 1.5;
  const b = 0.75;
  const N = passages.length;
  const lowerQ = question.toLowerCase().trim();

  const scored = passages
    .map((p) => {
      let score = 0;
      const tf = new Map<string, number>();
      for (const tok of p.tokens) tf.set(tok, (tf.get(tok) || 0) + 1);
      for (const qt of qTokens) {
        const freq = tf.get(qt) || 0;
        if (freq === 0) continue;
        const docFreq = df.get(qt) || 0;
        const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1);
        score += (idf * freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * p.tokens.length) / Math.max(1, avgLen)));
      }
      if (lowerQ.length >= 4 && p.text.toLowerCase().includes(lowerQ)) {
        score += 4;
      }
      return { pageNumber: p.pageNumber, snippet: p.text, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored;
}

export async function askPdfQuestion(
  pages: IndexedPdfPage[],
  question: string,
  history: { role: 'user' | 'assistant'; text: string }[],
  provider: LlmProvider,
  apiKey: string
): Promise<PdfChatAnswer> {
  const nonEmptyPages = pages.filter((p) => p.text.length > 0);
  if (nonEmptyPages.length === 0) {
    return {
      answer: 'No selectable text was found in this PDF. Run OCR PDF first to make scanned pages searchable.',
      citations: []
    };
  }

  const citations = retrieveRelevantPassages(nonEmptyPages, question, 5);

  if (provider === 'offline') {
    if (citations.length === 0) {
      return {
        answer:
          'No matching passages were found offline for those keywords. Try rephrasing with specific terms from the document, or switch to a BYOK AI model (Gemini, Groq, or OpenAI) for semantic answers.',
        citations: []
      };
    }
    const bullets = citations
      .slice(0, 3)
      .map((c) => `- **[Page ${c.pageNumber}]** ${c.snippet}`)
      .join('\n\n');
    return {
      answer: `Here are the most relevant passages found in the document:\n\n${bullets}`,
      citations: citations.slice(0, 3)
    };
  }

  const contextBlock =
    citations.length > 0
      ? citations.map((c) => `[Page ${c.pageNumber}]: ${c.snippet}`).join('\n\n')
      : nonEmptyPages
          .slice(0, 8)
          .map((p) => `[Page ${p.pageNumber}]: ${p.text.slice(0, 2000)}`)
          .join('\n\n');

  const recentHistory = history
    .slice(-4)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
    .join('\n');

  const systemPrompt =
    'You are a concise, accurate PDF document assistant. Answer the user question using ONLY the provided PDF excerpts. Cite page numbers inline like [Page 3]. If the answer is not in the document, say so clearly.';

  const userPayload = `${recentHistory ? `Previous conversation:\n${recentHistory}\n\n` : ''}Document excerpts:\n${contextBlock}\n\nUser question: ${question}`;
  const answer = await callLlm(provider, apiKey, systemPrompt, userPayload);
  return {
    answer,
    citations: citations.slice(0, 4)
  };
}
