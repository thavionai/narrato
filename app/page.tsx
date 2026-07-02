'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState, type Ref } from 'react';
import { kvGet, kvSet } from '@/lib/storage';
import { splitSentences, summarize } from '@/lib/summarize';
import { itemsToLines } from '@/lib/pdf-text';
import { segmentLine } from '@/lib/dialogue';
import { PROVIDERS } from '@/lib/providers';

type Mode = 'website' | 'pdf' | 'text' | 'history' | 'ai' | 'translate' | 'support';

// One-time Stripe "buy me a coffee" payment link (pay what you like) —
// same link as Meeting AI (ThavionAI).
const COFFEE_URL = 'https://buy.stripe.com/3cIeVceBc1ZRbyLdVIdZ601';
const SUPPORT_EMAIL = 'support@thavionai.com';

// rec = BCP-47 tag for speech recognition; code = language for translation.
// Recognition quality is the browser's; translation falls back to the AI key
// for any pair Chrome's on-device translator doesn't cover.
const LANGS = [
  { label: 'Afrikaans', rec: 'af-ZA', code: 'af' },
  { label: 'Amharic', rec: 'am-ET', code: 'am' },
  { label: 'Arabic', rec: 'ar-SA', code: 'ar' },
  { label: 'Azerbaijani', rec: 'az-AZ', code: 'az' },
  { label: 'Bengali', rec: 'bn-IN', code: 'bn' },
  { label: 'Bulgarian', rec: 'bg-BG', code: 'bg' },
  { label: 'Catalan', rec: 'ca-ES', code: 'ca' },
  { label: 'Chinese (Mandarin)', rec: 'zh-CN', code: 'zh' },
  { label: 'Chinese (Traditional)', rec: 'zh-TW', code: 'zh-Hant' },
  { label: 'Croatian', rec: 'hr-HR', code: 'hr' },
  { label: 'Czech', rec: 'cs-CZ', code: 'cs' },
  { label: 'Danish', rec: 'da-DK', code: 'da' },
  { label: 'Dutch', rec: 'nl-NL', code: 'nl' },
  { label: 'English (US)', rec: 'en-US', code: 'en' },
  { label: 'English (UK)', rec: 'en-GB', code: 'en' },
  { label: 'English (India)', rec: 'en-IN', code: 'en' },
  { label: 'Filipino', rec: 'fil-PH', code: 'fil' },
  { label: 'Finnish', rec: 'fi-FI', code: 'fi' },
  { label: 'French', rec: 'fr-FR', code: 'fr' },
  { label: 'German', rec: 'de-DE', code: 'de' },
  { label: 'Greek', rec: 'el-GR', code: 'el' },
  { label: 'Gujarati', rec: 'gu-IN', code: 'gu' },
  { label: 'Hebrew', rec: 'he-IL', code: 'he' },
  { label: 'Hindi', rec: 'hi-IN', code: 'hi' },
  { label: 'Hungarian', rec: 'hu-HU', code: 'hu' },
  { label: 'Indonesian', rec: 'id-ID', code: 'id' },
  { label: 'Italian', rec: 'it-IT', code: 'it' },
  { label: 'Japanese', rec: 'ja-JP', code: 'ja' },
  { label: 'Kannada', rec: 'kn-IN', code: 'kn' },
  { label: 'Khmer', rec: 'km-KH', code: 'km' },
  { label: 'Korean', rec: 'ko-KR', code: 'ko' },
  { label: 'Malay', rec: 'ms-MY', code: 'ms' },
  { label: 'Malayalam', rec: 'ml-IN', code: 'ml' },
  { label: 'Marathi', rec: 'mr-IN', code: 'mr' },
  { label: 'Nepali', rec: 'ne-NP', code: 'ne' },
  { label: 'Norwegian', rec: 'nb-NO', code: 'no' },
  { label: 'Persian (Farsi)', rec: 'fa-IR', code: 'fa' },
  { label: 'Polish', rec: 'pl-PL', code: 'pl' },
  { label: 'Portuguese (Brazil)', rec: 'pt-BR', code: 'pt' },
  { label: 'Portuguese (Portugal)', rec: 'pt-PT', code: 'pt' },
  { label: 'Punjabi', rec: 'pa-Guru-IN', code: 'pa' },
  { label: 'Romanian', rec: 'ro-RO', code: 'ro' },
  { label: 'Russian', rec: 'ru-RU', code: 'ru' },
  { label: 'Serbian', rec: 'sr-RS', code: 'sr' },
  { label: 'Slovak', rec: 'sk-SK', code: 'sk' },
  { label: 'Spanish (Spain)', rec: 'es-ES', code: 'es' },
  { label: 'Spanish (Latin America)', rec: 'es-MX', code: 'es' },
  { label: 'Swahili', rec: 'sw-KE', code: 'sw' },
  { label: 'Swedish', rec: 'sv-SE', code: 'sv' },
  { label: 'Tamil', rec: 'ta-IN', code: 'ta' },
  { label: 'Telugu', rec: 'te-IN', code: 'te' },
  { label: 'Thai', rec: 'th-TH', code: 'th' },
  { label: 'Turkish', rec: 'tr-TR', code: 'tr' },
  { label: 'Ukrainian', rec: 'uk-UA', code: 'uk' },
  { label: 'Urdu', rec: 'ur-PK', code: 'ur' },
  { label: 'Uzbek', rec: 'uz-UZ', code: 'uz' },
  { label: 'Vietnamese', rec: 'vi-VN', code: 'vi' },
  { label: 'Zulu', rec: 'zu-ZA', code: 'zu' },
];

// Several entries share a translation code (en/es/pt variants), so language
// selection keys on the unique `rec` tag.
const langByRec = (rec: string) => LANGS.find((l) => l.rec === rec);

interface TransSegment {
  id: number;
  src: string;
  dst: string;
  status: 'pending' | 'done' | 'error';
}

interface AIConnection {
  provider: string;
  key: string;
}

const AI_KEY = 'narrato-ai';

const AI_STYLE_PROMPTS: Record<string, string> = {
  simple: 'Write a clear, friendly summary in 4-6 sentences.',
  kids: 'Retell this as a short, gentle bedtime-style summary for children aged 5-10: warm tone, simple words, 5-8 short sentences, nothing scary.',
  detailed: 'Write a thorough summary in 10-14 sentences covering all the key points in order.',
};

interface HistoryEntry {
  id: string;
  kind: 'website' | 'pdf' | 'text' | 'translation';
  title: string;
  date: number;
  url?: string;
  lines?: string[];
  summaryCount?: number;
  /** Last line index read aloud, for resume. Cleared when finished. */
  position?: number;
  /** Translation entries only. */
  srcLang?: string;
  dstLang?: string;
  segments?: { src: string; dst: string }[];
  /** EPUB chapter markers (line index relative to body + title). */
  chapters?: { line: number; title: string }[];
}

const HISTORY_ICONS: Record<HistoryEntry['kind'], string> = {
  website: '🌐',
  pdf: '📄',
  text: '📝',
  translation: '🎤',
};

// The Stories tab shows uploaded books AND pasted text.
const historyKindMatches = (tab: HistoryEntry['kind'], kind: HistoryEntry['kind']) =>
  tab === 'pdf' ? kind === 'pdf' || kind === 'text' : kind === tab;

const HISTORY_KEY = 'vr-history'; // legacy localStorage key (migrated to IndexedDB)
const HISTORY_MAX = 50;
// Documents above this extracted size are listed in history without their
// text. IndexedDB allows hundreds of MB, so whole books fit.
const HISTORY_MAX_PDF_CHARS = 5_000_000;
const SETTINGS_KEY = 'narrato-settings';

// Tesseract OCR language packs (downloaded on demand, run on-device).
const OCR_LANGS: [string, string][] = [
  ['eng', 'English'],
  ['spa', 'Spanish'],
  ['fra', 'French'],
  ['deu', 'German'],
  ['ita', 'Italian'],
  ['por', 'Portuguese'],
  ['nld', 'Dutch'],
  ['pol', 'Polish'],
  ['rus', 'Russian'],
  ['ukr', 'Ukrainian'],
  ['tur', 'Turkish'],
  ['ara', 'Arabic'],
  ['hin', 'Hindi'],
  ['ben', 'Bengali'],
  ['tel', 'Telugu'],
  ['tam', 'Tamil'],
  ['kan', 'Kannada'],
  ['mal', 'Malayalam'],
  ['chi_sim', 'Chinese (Simplified)'],
  ['chi_tra', 'Chinese (Traditional)'],
  ['jpn', 'Japanese'],
  ['kor', 'Korean'],
  ['vie', 'Vietnamese'],
  ['tha', 'Thai'],
];

// Memoized line: word-boundary (karaoke) updates re-render only the current
// line instead of the whole visible list — matters on low-end phones.
const Line = memo(function Line({
  text,
  idx,
  isCurrent,
  isMatch,
  karaoke,
  onLineClick,
  lineRef,
}: {
  text: string;
  idx: number;
  isCurrent: boolean;
  isMatch: boolean;
  karaoke: { start: number; end: number } | null;
  onLineClick: (i: number) => void;
  lineRef?: Ref<HTMLParagraphElement>;
}) {
  return (
    <p
      id={`line-${idx}`}
      ref={lineRef}
      className={`line${isCurrent ? ' current' : ''}${isMatch ? ' match' : ''}`}
      onClick={() => onLineClick(idx)}
      title="Click to read from here"
    >
      {karaoke ? (
        <>
          {text.slice(0, karaoke.start)}
          <mark className="word">{text.slice(karaoke.start, karaoke.end)}</mark>
          {text.slice(karaoke.end)}
        </>
      ) : (
        text
      )}
    </p>
  );
});

// Rank device voices by quality: neural ("Natural" in Edge), then Apple
// Premium/Enhanced (free downloads in Accessibility settings), then the rest.
function voiceScore(v: SpeechSynthesisVoice): number {
  const n = `${v.name} ${v.voiceURI}`.toLowerCase();
  let s = 0;
  if (n.includes('natural') || n.includes('neural')) s += 100;
  if (n.includes('premium')) s += 90;
  if (n.includes('enhanced')) s += 80;
  if (n.includes('siri')) s += 70;
  if (n.includes('google')) s += 40;
  if (n.includes('eloquence') || n.includes('compact')) s -= 50; // the robotic ones
  if (v.lang.toLowerCase().startsWith('en')) s += 10;
  return s;
}

export default function Home() {
  const [mode, setMode] = useState<Mode>('website');
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('');
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  // Single reading list; the first `summaryCount` entries are the PDF summary.
  const [lines, setLines] = useState<string[]>([]);
  const [summaryCount, setSummaryCount] = useState(0);

  const [current, setCurrent] = useState(-1);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  // Karaoke: character range of the word being spoken in the current line.
  const [wordRange, setWordRange] = useState<{ start: number; end: number } | null>(null);
  // EPUB chapter markers: line index (relative to body) + title.
  const [chapters, setChapters] = useState<{ line: number; title: string }[]>([]);
  // Sleep timer: reading stops gently at the deadline (position saved).
  const [sleepMin, setSleepMin] = useState(0);
  const sleepUntilRef = useRef<number | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [ocrFile, setOcrFile] = useState<File | null>(null);
  const [ocrLang, setOcrLang] = useState('eng');
  const [supportType, setSupportType] = useState<'issue' | 'feature'>('issue');
  const [supportMsg, setSupportMsg] = useState('');

  const sendSupport = () => {
    const subject = encodeURIComponent(
      `[Narrato] ${supportType === 'issue' ? 'Issue Report' : 'Feature Request'}`,
    );
    const info = [
      supportMsg.trim(),
      '',
      '── Diagnostics ──',
      `App: Narrato (${typeof location !== 'undefined' ? location.origin : ''})`,
      `Browser: ${navigator.userAgent}`,
    ].join('\n');
    const body = encodeURIComponent(info.slice(0, 1800)); // mailto body limit
    window.open(`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`);
  };
  // Huge documents (full books) would mean 100k+ DOM nodes; render a growing
  // window instead. Speech always uses the full `lines` list.
  const [visibleCount, setVisibleCount] = useState(400);

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURI] = useState('');
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [volume, setVolume] = useState(1);
  const [storyMode, setStoryMode] = useState(true);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  // Which history entry the loaded document belongs to, for position saving.
  const activeIdRef = useRef<string | null>(null);
  const [resumeAt, setResumeAt] = useState<number | null>(null);

  const [query, setQuery] = useState('');
  const [matchIdx, setMatchIdx] = useState(0);
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyKind, setHistoryKind] = useState<HistoryEntry['kind']>('website');

  // Bring-your-own-key AI (optional — everything else works without it).
  const [ai, setAi] = useState<AIConnection | null>(null);
  const [aiSetupProvider, setAiSetupProvider] = useState('anthropic');
  const [aiKeyInput, setAiKeyInput] = useState('');
  const [aiValidating, setAiValidating] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStyle, setAiStyle] = useState('kids');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(AI_KEY);
      if (saved) setAi(JSON.parse(saved));
    } catch {
      // Corrupt store — stay disconnected.
    }
  }, []);

  const callAI = useCallback(
    async (
      conn: AIConnection,
      system: string,
      prompt: string,
      maxTokens: number,
    ): Promise<string> => {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: conn.provider,
          apiKey: conn.key,
          system,
          prompt,
          maxTokens,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'AI request failed');
      return data.text as string;
    },
    [],
  );

  const connectAI = async () => {
    if (!aiKeyInput.trim()) {
      setAiError('Paste your API key first.');
      return;
    }
    setAiValidating(true);
    setAiError('');
    try {
      const conn = { provider: aiSetupProvider, key: aiKeyInput.trim() };
      await callAI(conn, '', 'Reply with exactly: OK', 16);
      localStorage.setItem(AI_KEY, JSON.stringify(conn));
      setAi(conn);
      setAiKeyInput('');
    } catch {
      setAiError('That key was rejected. Double-check and try again.');
    } finally {
      setAiValidating(false);
    }
  };

  const disconnectAI = () => {
    localStorage.removeItem(AI_KEY);
    setAi(null);
    setAiKeyInput('');
    setAiError('');
  };

  const generateAISummary = async () => {
    if (!ai || aiBusy) return;
    setAiBusy(true);
    setError('');
    try {
      const docText = lines.slice(summaryCount).join(' ').slice(0, 40_000);
      const text = await callAI(
        ai,
        'You summarize documents for a read-aloud app. Output only the summary text — no headings, lists, or preamble.',
        `${AI_STYLE_PROMPTS[aiStyle]}\n\nDocument:\n${docText}`,
        1500,
      );
      const newSummary = splitSentences(text);
      if (newSummary.length) {
        stop();
        setLines((prev) => [...newSummary, ...prev.slice(summaryCount)]);
        setSummaryCount(newSummary.length);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI summary failed');
    } finally {
      setAiBusy(false);
    }
  };

  const askAI = async () => {
    if (!ai || aiBusy || !question.trim()) return;
    setAiBusy(true);
    setError('');
    setAnswer('');
    try {
      const docText = lines.slice(summaryCount).join(' ').slice(0, 40_000);
      const text = await callAI(
        ai,
        'You answer questions about a document concisely (2-5 sentences), in a friendly tone. If the answer is not in the document, say so plainly.',
        `Document:\n${docText}\n\nQuestion: ${question.trim()}`,
        600,
      );
      setAnswer(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI question failed');
    } finally {
      setAiBusy(false);
    }
  };

  // ---------- Live translation ----------
  const [srcLang, setSrcLang] = useState('zh-CN');
  const [dstLang, setDstLang] = useState('en-US');
  const [conversation, setConversation] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [segments, setSegments] = useState<TransSegment[]>([]);
  const [speakTranslation, setSpeakTranslation] = useState(true);
  const [transEngine, setTransEngine] = useState<'browser' | 'ai' | 'none'>('none');
  const [transError, setTransError] = useState('');

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  // One cached translator per language direction (conversation mode uses two).
  const translatorsRef = useRef(
    new Map<string, { translate: (t: string) => Promise<string> }>(),
  );
  const listeningRef = useRef(false);
  const speakTransRef = useRef(true);
  const conversationRef = useRef(false);
  // Current direction — swapped live in conversation mode.
  const srcLangRef = useRef('zh-CN');
  const dstLangRef = useRef('en-US');
  // In-flight conversation pipelines (translate → speak → swap → relisten).
  const convPendingRef = useRef(0);
  const segIdRef = useRef(0);
  const transFeedEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    srcLangRef.current = srcLang;
  }, [srcLang]);
  useEffect(() => {
    dstLangRef.current = dstLang;
  }, [dstLang]);
  useEffect(() => {
    conversationRef.current = conversation;
  }, [conversation]);

  useEffect(() => {
    speakTransRef.current = speakTranslation;
  }, [speakTranslation]);

  useEffect(() => {
    transFeedEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [segments, interim]);

  // Speak in the target language using the best matching device voice:
  // exact locale first (es-MX), then any voice of the same language (es-*).
  const speakInLang = useCallback((text: string, rec: string, onEnd?: () => void) => {
    const synth = window.speechSynthesis;
    const u = new SpeechSynthesisUtterance(text);
    const lower = rec.toLowerCase();
    const primary = lower.split('-')[0];
    const all = synth.getVoices();
    const voice =
      all.find((v) => v.lang.toLowerCase().replace('_', '-') === lower) ??
      all.find((v) => v.lang.toLowerCase().startsWith(primary));
    if (voice) u.voice = voice;
    u.lang = rec;
    u.volume = volumeRef.current;
    if (onEnd) {
      u.onend = onEnd;
      u.onerror = onEnd;
    }
    synth.speak(u); // queued — segments play in order
  }, []);

  // Chrome's free on-device Translator API, cached per direction.
  const getBrowserTranslator = useCallback(
    async (fromRec: string, toRec: string) => {
      const T = (window as unknown as { Translator?: {
        availability: (o: object) => Promise<string>;
        create: (o: object) => Promise<{ translate: (t: string) => Promise<string> }>;
      } }).Translator;
      const from = langByRec(fromRec)?.code;
      const to = langByRec(toRec)?.code;
      if (!T || !from || !to) return null;
      const key = `${from}>${to}`;
      const cached = translatorsRef.current.get(key);
      if (cached) return cached;
      try {
        const avail = await T.availability({ sourceLanguage: from, targetLanguage: to });
        if (avail === 'unavailable') return null;
        // May download a language pack on first use (we're in a user gesture).
        const tr = await T.create({ sourceLanguage: from, targetLanguage: to });
        translatorsRef.current.set(key, tr);
        return tr;
      } catch {
        return null;
      }
    },
    [],
  );

  const translateText = useCallback(
    async (text: string, fromRec: string, toRec: string): Promise<string> => {
      const tr = await getBrowserTranslator(fromRec, toRec);
      if (tr) return tr.translate(text);
      if (ai) {
        const from = langByRec(fromRec)?.label ?? fromRec;
        const to = langByRec(toRec)?.label ?? toRec;
        return callAI(
          ai,
          'You are a live interpreter. Output only the translation — no quotes, notes, or preamble.',
          `Translate this from ${from} to ${to}:\n${text}`,
          1000,
        );
      }
      throw new Error('No translation engine available');
    },
    [ai, callAI, getBrowserTranslator],
  );

  // Mirror segments for save-on-stop, and track which history entry the
  // current transcript belongs to (so stop/restart updates, not duplicates).
  const segmentsRef = useRef<TransSegment[]>([]);
  const transcriptIdRef = useRef<string | null>(null);

  useEffect(() => {
    segmentsRef.current = segments;
  }, [segments]);

  const saveTranslation = useCallback(
    (segs: TransSegment[]) => {
      const done = segs
        .filter((s) => s.status === 'done')
        .map(({ src, dst }) => ({ src, dst }));
      if (!done.length) return;
      const title = `${langByRec(srcLang)?.label ?? srcLang} → ${langByRec(dstLang)?.label ?? dstLang}`;
      setHistory((prev) => {
        const id = transcriptIdRef.current;
        if (id && prev.some((h) => h.id === id)) {
          return persistHistory(
            prev.map((h) =>
              h.id === id ? { ...h, segments: done, date: Date.now() } : h,
            ),
          );
        }
        const newId = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
        transcriptIdRef.current = newId;
        const entry: HistoryEntry = {
          id: newId,
          kind: 'translation',
          title,
          date: Date.now(),
          srcLang,
          dstLang,
          segments: done,
        };
        return persistHistory([entry, ...prev].slice(0, HISTORY_MAX));
      });
    },
    [srcLang, dstLang],
  );

  const handleFinalSpeech = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      const from = srcLangRef.current;
      const to = dstLangRef.current;
      const conv = conversationRef.current;
      if (conv) convPendingRef.current++;

      // Conversation mode: after speaking the translation, swap direction
      // and listen again — two people can talk across the phone.
      const relisten = () => {
        if (conv) convPendingRef.current = Math.max(0, convPendingRef.current - 1);
        if (!conv || !listeningRef.current) return;
        srcLangRef.current = to;
        dstLangRef.current = from;
        setSrcLang(to);
        setDstLang(from);
        const rec = recognitionRef.current;
        if (rec) {
          rec.lang = to;
          try {
            rec.start();
          } catch {
            // Already restarting.
          }
        }
      };

      const id = ++segIdRef.current;
      setSegments((prev) => [...prev, { id, src: text.trim(), dst: '', status: 'pending' }]);
      translateText(text.trim(), from, to)
        .then((dst) => {
          setSegments((prev) =>
            prev.map((s) => (s.id === id ? { ...s, dst, status: 'done' } : s)),
          );
          if (speakTransRef.current && dst) speakInLang(dst, to, relisten);
          else relisten();
          // A translation that lands after Stop should still get saved.
          if (!listeningRef.current) {
            setTimeout(() => saveTranslation(segmentsRef.current), 150);
          }
        })
        .catch((e) => {
          setSegments((prev) =>
            prev.map((s) =>
              s.id === id
                ? { ...s, dst: e instanceof Error ? e.message : 'Translation failed', status: 'error' }
                : s,
            ),
          );
          relisten();
        });
    },
    [translateText, speakInLang, saveTranslation],
  );

  const stopListening = useCallback(() => {
    listeningRef.current = false;
    setListening(false);
    setInterim('');
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    saveTranslation(segmentsRef.current);
  }, [saveTranslation]);

  const exportTranscript = useCallback(() => {
    const done = segmentsRef.current.filter((s) => s.status === 'done');
    if (!done.length) return;
    const header = `${langByRec(srcLangRef.current)?.label} ↔ ${langByRec(dstLangRef.current)?.label} — Narrato transcript\n${new Date().toLocaleString()}\n`;
    const body = done.map((s) => `${s.src}\n${s.dst}`).join('\n\n');
    const blob = new Blob([`${header}\n${body}\n`], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'narrato-transcript.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  }, []);

  const shareTranscript = useCallback(async () => {
    const done = segmentsRef.current.filter((s) => s.status === 'done');
    if (!done.length) return;
    const text = done.map((s) => `${s.src}\n${s.dst}`).join('\n\n');
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Narrato transcript', text });
      } catch {
        // User cancelled the share sheet.
      }
    } else {
      exportTranscript();
    }
  }, [exportTranscript]);

  const startListening = useCallback(async () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognition;
      webkitSpeechRecognition?: new () => SpeechRecognition;
    };
    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SR) {
      setTransError('Speech recognition is not supported in this browser — use Chrome, Edge, or Safari.');
      return;
    }
    setTransError('');
    // Warm up the engine(s) — conversation mode needs both directions.
    const forward = await getBrowserTranslator(srcLang, dstLang);
    const backward = conversation ? await getBrowserTranslator(dstLang, srcLang) : forward;
    const browserReady = conversation ? !!forward && !!backward : !!forward;
    const engine: 'browser' | 'ai' | 'none' = browserReady ? 'browser' : ai ? 'ai' : 'none';
    setTransEngine(engine);
    if (engine === 'none') {
      setTransError(
        'No translator available: use Chrome for free on-device translation, or connect an AI key in the ✨ AI tab.',
      );
      return;
    }
    stop(); // silence any document reading
    srcLangRef.current = srcLang;
    dstLangRef.current = dstLang;
    convPendingRef.current = 0;

    const rec = new SR();
    rec.lang = srcLang;
    // Conversation mode listens one utterance at a time, then speaks and
    // swaps — keeping the mic off while the translation plays (no echo).
    rec.continuous = !conversation;
    rec.interimResults = true;
    rec.onresult = (e: SpeechRecognitionEvent) => {
      let interimText = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) handleFinalSpeech(r[0].transcript);
        else interimText += r[0].transcript;
      }
      setInterim(interimText);
    };
    rec.onerror = (e: SpeechRecognitionErrorEvent) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setTransError('Microphone access was denied — allow it in your browser settings.');
        stopListening();
      }
    };
    // Recognition ends after pauses — restart while live, unless a
    // conversation pipeline is about to restart it after speaking.
    rec.onend = () => {
      if (!listeningRef.current) return;
      if (conversationRef.current && convPendingRef.current > 0) return;
      rec.lang = srcLangRef.current;
      try {
        rec.start();
      } catch {
        // Already restarting.
      }
    };

    recognitionRef.current = rec;
    listeningRef.current = true;
    setListening(true);
    rec.start();
    // `stop` is declared later in the component; calling it inside the body
    // is fine, but listing it in deps would hit the TDZ at render time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getBrowserTranslator, srcLang, dstLang, conversation, ai, handleFinalSpeech, stopListening]);

  // Speak free-standing text (AI answers) with the narrator voice — no
  // line highlighting, but Stop still cancels it.
  const speakText = (text: string) => {
    stop();
    stopRef.current = false;
    const synth = window.speechSynthesis;
    const parts = splitSentences(text);
    let i = 0;
    const next = () => {
      if (stopRef.current || i >= parts.length) return;
      const u = new SpeechSynthesisUtterance(parts[i++]);
      u.rate = rateRef.current;
      u.pitch = pitchRef.current;
      u.volume = volumeRef.current;
      const v = synth.getVoices().find((x) => x.voiceURI === voiceRef.current);
      if (v) u.voice = v;
      u.onend = next;
      synth.speak(u);
    };
    setTimeout(next, 60);
  };

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const out: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].toLowerCase().includes(q)) out.push(i);
    }
    return out;
  }, [query, lines]);

  const matchSet = useMemo(() => new Set(matches), [matches]);

  // Scroll the active match into view, expanding the rendered window first.
  useEffect(() => {
    if (!matches.length) return;
    const target = matches[Math.min(matchIdx, matches.length - 1)];
    const bodyIdx = target - summaryCount;
    if (bodyIdx >= 0) setVisibleCount((c) => (bodyIdx >= c ? bodyIdx + 100 : c));
    const t = setTimeout(() => {
      document
        .getElementById(`line-${target}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => clearTimeout(t);
  }, [matchIdx, matches, summaryCount]);

  const stepMatch = (dir: 1 | -1) => {
    if (matches.length) {
      setMatchIdx((i) => (i + dir + matches.length) % matches.length);
    }
  };

  // History lives in IndexedDB (hundreds of MB — whole books fit offline).
  // One-time migration from the legacy localStorage store.
  useEffect(() => {
    (async () => {
      const fromDb = await kvGet<HistoryEntry[]>('history');
      let entries = fromDb ?? [];
      if (!entries.length) {
        try {
          entries = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
          if (entries.length && (await kvSet('history', entries))) {
            localStorage.removeItem(HISTORY_KEY); // frees the 5MB quota
          }
        } catch {
          // Corrupt legacy store — start fresh.
        }
      }
      if (!entries.length) return;
      // Merge in case the user acted before this async load finished.
      setHistory((prev) => [
        ...prev,
        ...entries.filter((e) => !prev.some((p) => p.id === e.id)),
      ]);
    })();
  }, []);

  // Persist player settings across sessions.
  const settingsLoadedRef = useRef(false);
  const savedVoiceRef = useRef('');
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
      if (typeof s.rate === 'number') setRate(s.rate);
      if (typeof s.pitch === 'number') setPitch(s.pitch);
      if (typeof s.volume === 'number') setVolume(s.volume);
      if (typeof s.storyMode === 'boolean') setStoryMode(s.storyMode);
      if (typeof s.voiceURI === 'string') savedVoiceRef.current = s.voiceURI;
    } catch {
      // Corrupt settings — use defaults.
    }
    settingsLoadedRef.current = true;
  }, []);

  useEffect(() => {
    if (!settingsLoadedRef.current) return;
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ voiceURI, rate, pitch, volume, storyMode }),
      );
    } catch {
      // Storage full — settings just won't persist.
    }
  }, [voiceURI, rate, pitch, volume, storyMode]);

  // Offline shell: installed PWA opens and reads stored documents offline.
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  // PWA share target: Share → Narrato from any app lands here with
  // ?url=/?text=/?title= — load the shared link or text immediately.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedUrl = params.get('url') ?? '';
    const sharedText = params.get('text') ?? '';
    const sharedTitle = params.get('title') ?? '';
    if (!sharedUrl && !sharedText && !sharedTitle) return;
    window.history.replaceState({}, '', '/');
    // Android often puts the link in `text` instead of `url`.
    const link = sharedUrl || sharedText.match(/https?:\/\/\S+/)?.[0];
    if (link) {
      setMode('website');
      setUrl(link);
      loadWebsite(link);
    } else {
      const body = [sharedTitle, sharedText].filter(Boolean).join('\n');
      setMode('text');
      setPasteText(body);
      resetDocument();
      finishTextDocument(
        sharedTitle || splitSentences(body)[0]?.slice(0, 60) || 'Shared text',
        body,
        'text',
      );
    }
    // Loader callbacks are declared later in the component; deps would hit
    // the TDZ at render time, and this intentionally runs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistHistory = (entries: HistoryEntry[]): HistoryEntry[] => {
    // Fire-and-forget IndexedDB write; if even that fails, retry without
    // the stored document text so the metadata at least survives.
    void kvSet('history', entries).then((ok) => {
      if (!ok) {
        void kvSet('history', entries.map((h) => ({ ...h, lines: undefined })));
      }
    });
    return entries;
  };

  const addHistory = useCallback((e: Omit<HistoryEntry, 'id' | 'date'>) => {
    const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    activeIdRef.current = id;
    setHistory((prev) => {
      const match = prev.find(
        (h) => h.kind === e.kind && (e.url ? h.url === e.url : h.title === e.title),
      );
      const rest = prev.filter((h) => h !== match);
      // Re-reading the same document keeps its saved position and any
      // offline-saved text (unless the new entry brings its own).
      const entry: HistoryEntry = {
        position: match?.position,
        lines: match?.lines,
        summaryCount: match?.summaryCount,
        ...e,
        id,
        date: Date.now(),
      };
      return persistHistory([entry, ...rest].slice(0, HISTORY_MAX));
    });
  }, []);

  const savePosition = useCallback((pos: number) => {
    const id = activeIdRef.current;
    if (!id) return;
    setHistory((prev) =>
      prev.some((h) => h.id === id)
        ? persistHistory(
            prev.map((h) =>
              h.id === id ? { ...h, position: pos > 0 ? pos : undefined } : h,
            ),
          )
        : prev,
    );
  }, []);

  // Save the spot if the tab is closed or backgrounded mid-read.
  useEffect(() => {
    const save = () => {
      if (currentRef.current > 0) savePosition(currentRef.current);
    };
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, [savePosition]);

  const removeHistory = useCallback((id: string) => {
    setHistory((prev) => persistHistory(prev.filter((h) => h.id !== id)));
  }, []);

  const clearHistory = useCallback(() => {
    setHistory(() => persistHistory([]));
  }, []);

  // Refs so the recursive utterance chain always sees the latest values.
  const linesRef = useRef<string[]>([]);
  const stopRef = useRef(false);
  const rateRef = useRef(1);
  const voiceRef = useRef('');
  const pitchRef = useRef(1);
  const volumeRef = useRef(1);
  const storyModeRef = useRef(true);
  const currentRef = useRef(-1);
  const pausedAtRef = useRef(-1);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentLineEl = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const load = () => {
      const v = [...window.speechSynthesis.getVoices()].sort(
        (a, b) => voiceScore(b) - voiceScore(a),
      );
      if (v.length) {
        setVoices(v);
        // Prefer the user's saved voice if it still exists on this device.
        const saved = v.find((x) => x.voiceURI === savedVoiceRef.current);
        setVoiceURI((prev) => prev || saved?.voiceURI || v[0].voiceURI);
      }
    };
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    // iOS Safari often doesn't fire voiceschanged — poll briefly instead.
    const poll = setInterval(() => {
      if (window.speechSynthesis.getVoices().length) {
        load();
        clearInterval(poll);
      }
    }, 250);
    const pollStop = setTimeout(() => clearInterval(poll), 5000);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', load);
      clearInterval(poll);
      clearTimeout(pollStop);
      window.speechSynthesis.cancel();
    };
  }, []);

  // Keep the screen awake while reading (phones otherwise stop speech on lock).
  const acquireWakeLock = useCallback(async () => {
    try {
      wakeLockRef.current = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      // Not supported or denied — reading still works while the screen is on.
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    wakeLockRef.current?.release().catch(() => {});
    wakeLockRef.current = null;
  }, []);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);
  useEffect(() => {
    voiceRef.current = voiceURI;
  }, [voiceURI]);
  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);
  useEffect(() => {
    pitchRef.current = pitch;
  }, [pitch]);
  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);
  useEffect(() => {
    storyModeRef.current = storyMode;
  }, [storyMode]);

  // Story mode: each detected character gets a stable, distinct voice+pitch
  // combo from the device's voice pool. Narration stays on the user's voice.
  const characterPoolRef = useRef<{ voiceURI: string | null; pitch: number }[]>([]);
  const charStylesRef = useRef(new Map<string, { voiceURI: string | null; pitch: number }>());

  useEffect(() => {
    const en = voices.filter((v) => v.lang.toLowerCase().startsWith('en')).slice(0, 4);
    const pool: { voiceURI: string | null; pitch: number }[] = [];
    for (const p of [1.25, 0.8, 1.45, 0.65]) {
      for (const v of en.length ? en : [null]) {
        pool.push({ voiceURI: v ? v.voiceURI : null, pitch: p });
      }
    }
    characterPoolRef.current = pool;
  }, [voices]);

  const styleFor = (speaker: string) => {
    const map = charStylesRef.current;
    let style = map.get(speaker);
    if (!style) {
      const pool = characterPoolRef.current;
      style = pool.length
        ? pool[map.size % pool.length]
        : { voiceURI: null, pitch: 1.25 };
      map.set(speaker, style);
    }
    return style;
  };

  useEffect(() => {
    currentLineEl.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [current]);

  // Grow the rendered window as reading approaches its edge.
  useEffect(() => {
    const bodyIdx = current - summaryCount;
    if (bodyIdx >= 0) {
      setVisibleCount((c) => (bodyIdx > c - 50 ? bodyIdx + 200 : c));
    }
  }, [current, summaryCount]);

  const speakFrom = useCallback(
    (idx: number) => {
      const synth = window.speechSynthesis;
      synth.cancel();
      stopRef.current = false;
      pausedAtRef.current = -1;
      setPaused(false);
      acquireWakeLock();

      const speakLine = (i: number) => {
        if (stopRef.current) return;
        if (i >= linesRef.current.length) {
          setSpeaking(false);
          setCurrent(-1);
          currentRef.current = -1;
          setWordRange(null);
          releaseWakeLock();
          savePosition(0); // finished — next open starts fresh
          return;
        }
        if (i > 0 && i % 25 === 0) savePosition(i);
        // Sleep timer: stop gently between lines; position is saved by stop().
        if (sleepUntilRef.current && Date.now() >= sleepUntilRef.current) {
          sleepUntilRef.current = null;
          setSleepMin(0);
          stop();
          return;
        }
        const line = linesRef.current[i];
        const segs = storyModeRef.current
          ? segmentLine(line)
          : [{ text: line, speaker: null }];
        // Segment offsets within the line, for word-boundary highlighting.
        let searchFrom = 0;
        const segOffsets = segs.map((seg) => {
          const at = line.indexOf(seg.text, searchFrom);
          if (at >= 0) searchFrom = at + seg.text.length;
          return at;
        });
        setCurrent(i);
        currentRef.current = i;
        setWordRange(null);

        let s = 0;
        const allVoices = synth.getVoices();
        const narratorVoice = allVoices.find((v) => v.voiceURI === voiceRef.current);
        const speakSeg = () => {
          if (stopRef.current) return;
          if (s >= segs.length) {
            speakLine(i + 1);
            return;
          }
          const segOffset = segOffsets[s];
          const seg = segs[s++];
          const u = new SpeechSynthesisUtterance(seg.text);
          if (segOffset >= 0) {
            u.onboundary = (e) => {
              if (e.name !== 'word') return;
              const len =
                e.charLength ??
                (seg.text.slice(e.charIndex).match(/^\S+/)?.[0].length ?? 0);
              if (len > 0) {
                setWordRange({
                  start: segOffset + e.charIndex,
                  end: segOffset + e.charIndex + len,
                });
              }
            };
          }
          u.rate = rateRef.current;
          u.volume = volumeRef.current;
          if (seg.speaker) {
            const style = styleFor(seg.speaker);
            const charVoice = style.voiceURI
              ? allVoices.find((v) => v.voiceURI === style.voiceURI)
              : undefined;
            u.voice = charVoice ?? narratorVoice ?? null;
            u.pitch = style.pitch;
          } else {
            if (narratorVoice) u.voice = narratorVoice;
            u.pitch = pitchRef.current;
          }
          u.onend = () => {
            if (!stopRef.current) speakSeg();
          };
          u.onerror = (e) => {
            // 'interrupted'/'canceled' fire on cancel(); anything else, skip on.
            if (!stopRef.current && e.error !== 'interrupted' && e.error !== 'canceled') {
              speakSeg();
            }
          };
          synth.speak(u);
        };
        speakSeg();
      };

      setSpeaking(true);
      // Small delay lets cancel() settle (Chrome quirk).
      setTimeout(() => speakLine(idx), 60);
    },
    [acquireWakeLock, releaseWakeLock, savePosition],
  );

  const stop = useCallback(() => {
    if (currentRef.current > 0) savePosition(currentRef.current);
    stopRef.current = true;
    pausedAtRef.current = -1;
    window.speechSynthesis.cancel();
    setSpeaking(false);
    setPaused(false);
    setCurrent(-1);
    currentRef.current = -1;
    setWordRange(null);
    releaseWakeLock();
  }, [releaseWakeLock, savePosition]);

  // synth.pause()/resume() is broken on Android Chrome and flaky on iOS, so
  // pause = cancel + remember the line, resume = restart from that line.
  const togglePause = useCallback(() => {
    if (paused) {
      speakFrom(pausedAtRef.current >= 0 ? pausedAtRef.current : 0);
    } else {
      pausedAtRef.current = currentRef.current;
      if (currentRef.current > 0) savePosition(currentRef.current);
      stopRef.current = true;
      window.speechSynthesis.cancel();
      setPaused(true);
      releaseWakeLock();
    }
  }, [paused, speakFrom, releaseWakeLock, savePosition]);

  const resetDocument = useCallback(() => {
    stop();
    charStylesRef.current.clear();
    setError('');
    setTitle('');
    setLines([]);
    setSummaryCount(0);
    setVisibleCount(400);
    setResumeAt(null);
    setQuery('');
    setMatchIdx(0);
    setChapters([]);
    setOcrFile(null);
  }, [stop]);

  const loadWebsite = useCallback(
    async (targetUrl?: string, resumePos?: number, autoPlay = false) => {
      const target = (targetUrl ?? url).trim();
      if (!target) return;
      resetDocument();
      setLoading(true);
      setLoadingMsg('Fetching and extracting article text…');
      try {
        const res = await fetch('/api/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: target }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Extraction failed');
        setTitle(data.title);
        setSummaryCount(0);
        setLines(data.lines);
        // Websites store only the link — reopening re-fetches, so history
        // stays tiny even for full books.
        addHistory({ kind: 'website', title: data.title, url: target });
        if (resumePos && resumePos > 0 && resumePos < data.lines.length) {
          setResumeAt(resumePos);
        } else if (autoPlay) {
          linesRef.current = data.lines;
          speakFrom(0);
        }
      } catch (e) {
        // fetch() throws TypeError("Failed to fetch") when the app server
        // itself is unreachable — give a clearer message than the raw error.
        if (e instanceof TypeError) {
          setError(
            'Could not reach Narrato — check your internet connection and try again.',
          );
        } else {
          setError(e instanceof Error ? e.message : 'Something went wrong');
        }
      } finally {
        setLoading(false);
      }
    },
    [url, resetDocument, addHistory],
  );

  const finishTextDocument = useCallback(
    (docTitle: string, text: string, kind: 'pdf' | 'text', autoPlay = false) => {
      const summary = summarize(text, 5);
      const body = splitSentences(text);
      const allLines = [...summary, ...body];
      setTitle(docTitle);
      setSummaryCount(summary.length);
      setLines(allLines);
      addHistory({
        kind,
        title: docTitle,
        summaryCount: summary.length,
        lines: text.length <= HISTORY_MAX_PDF_CHARS ? allLines : undefined,
      });
      if (autoPlay) {
        // State lands asynchronously — sync the ref so speech starts now.
        linesRef.current = allLines;
        speakFrom(0);
      }
    },
    [addHistory, speakFrom],
  );

  const loadPdf = useCallback(
    async (file: File) => {
      resetDocument();
      setLoading(true);
      setLoadingMsg(`Reading ${file.name}…`);
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString();

        const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
        let text = '';
        for (let p = 1; p <= doc.numPages; p++) {
          setLoadingMsg(`Extracting text… page ${p} of ${doc.numPages}`);
          const page = await doc.getPage(p);
          const content = await page.getTextContent();
          text += itemsToLines(content.items).join('\n') + '\n';
        }
        if (!text.trim()) {
          // Scanned PDF — offer free on-device OCR instead of giving up.
          setOcrFile(file);
          setError(
            'No selectable text found in this PDF — it looks scanned. You can run free on-device OCR below.',
          );
          return;
        }
        finishTextDocument(file.name.replace(/\.pdf$/i, ''), text, 'pdf');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not read that PDF');
      } finally {
        setLoading(false);
      }
    },
    [resetDocument, finishTextDocument],
  );

  const runOcr = useCallback(async () => {
    const file = ocrFile;
    if (!file) return;
    setOcrFile(null);
    setError('');
    setLoading(true);
    setLoadingMsg('Loading OCR engine (one-time download)…');
    try {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker(ocrLang);
      const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      let text = '';
      for (let p = 1; p <= doc.numPages; p++) {
        setLoadingMsg(`Recognizing text… page ${p} of ${doc.numPages} (on-device)`);
        const page = await doc.getPage(p);
        const viewport = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Could not create a canvas for OCR');
        await page.render({ canvasContext: ctx, viewport }).promise;
        const { data } = await worker.recognize(canvas);
        text += data.text + '\n';
      }
      await worker.terminate();
      if (!text.trim()) throw new Error('OCR found no readable text in this PDF.');
      finishTextDocument(file.name.replace(/\.pdf$/i, '') + ' (OCR)', text, 'pdf');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'OCR failed');
    } finally {
      setLoading(false);
    }
  }, [ocrFile, ocrLang, finishTextDocument]);

  const loadEpub = useCallback(
    async (file: File) => {
      resetDocument();
      setLoading(true);
      setLoadingMsg(`Opening ${file.name}…`);
      try {
        const { parseEpub } = await import('@/lib/epub');
        const book = await parseEpub(await file.arrayBuffer());
        if (!book.chapters.length) {
          throw new Error('No readable chapters found in this EPUB.');
        }
        const body: string[] = [];
        const marks: { line: number; title: string }[] = [];
        for (const ch of book.chapters) {
          marks.push({ line: body.length, title: ch.title });
          body.push(...ch.text.split('\n').flatMap((p) => splitSentences(p)));
        }
        const fullText = book.chapters.map((c) => c.text).join('\n');
        const summary = summarize(fullText, 5);
        const allLines = [...summary, ...body];
        setTitle(book.title);
        setSummaryCount(summary.length);
        setLines(allLines);
        setChapters(marks);
        addHistory({
          kind: 'pdf',
          title: book.title,
          summaryCount: summary.length,
          lines: fullText.length <= HISTORY_MAX_PDF_CHARS ? allLines : undefined,
          chapters: marks,
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not read that EPUB');
      } finally {
        setLoading(false);
      }
    },
    [resetDocument, addHistory],
  );

  const loadBookFile = useCallback(
    (file: File) => {
      if (/\.epub$/i.test(file.name) || file.type === 'application/epub+zip') {
        loadEpub(file);
      } else {
        loadPdf(file);
      }
    },
    [loadEpub, loadPdf],
  );

  const loadText = useCallback(() => {
    const text = pasteText.trim();
    if (!text) return;
    resetDocument();
    const firstWords = splitSentences(text)[0]?.slice(0, 60) || 'Pasted text';
    finishTextDocument(firstWords, text, 'text', true);
  }, [pasteText, resetDocument, finishTextDocument]);

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    if (mode === 'translate') stopListening();
    setMode(m);
    // Errors are tab-specific — don't let them linger across tabs.
    setError('');
    setTransError('');
    // Peeking at history or AI settings shouldn't wipe the loaded document.
    if (m === 'website' || m === 'pdf') resetDocument();
  };

  const openHistory = (h: HistoryEntry) => {
    if (h.kind === 'translation') {
      setMode('translate');
      if (h.srcLang && langByRec(h.srcLang)) setSrcLang(h.srcLang);
      if (h.dstLang && langByRec(h.dstLang)) setDstLang(h.dstLang);
      setSegments(
        (h.segments ?? []).map((s) => ({
          id: ++segIdRef.current,
          src: s.src,
          dst: s.dst,
          status: 'done' as const,
        })),
      );
      // Talking again continues this same history entry.
      transcriptIdRef.current = h.id;
      return;
    }
    if (h.kind === 'website' && h.url) {
      setMode('website');
      setUrl(h.url);
      if (h.lines?.length) {
        // Saved offline — open instantly from device storage, no network.
        resetDocument();
        activeIdRef.current = h.id;
        setTitle(h.title);
        setSummaryCount(h.summaryCount ?? 0);
        setLines(h.lines);
        if (h.position && h.position > 0 && h.position < h.lines.length) {
          setResumeAt(h.position);
        }
      } else {
        loadWebsite(h.url, h.position);
      }
    } else if (h.kind === 'pdf' || h.kind === 'text') {
      setMode(h.kind === 'text' ? 'text' : 'pdf');
      if (h.lines?.length) {
        resetDocument();
        activeIdRef.current = h.id;
        setTitle(h.title);
        setSummaryCount(h.summaryCount ?? 0);
        setLines(h.lines);
        setChapters(h.chapters ?? []);
        if (h.position && h.position > 0 && h.position < h.lines.length) {
          setResumeAt(h.position);
        }
      } else {
        setError(
          'This PDF was too large to keep in history — please upload it again.',
        );
      }
    }
  };

  const saveOffline = () => {
    const id = activeIdRef.current;
    if (!id || !lines.length) return;
    setHistory((prev) =>
      persistHistory(prev.map((h) => (h.id === id ? { ...h, lines, summaryCount } : h))),
    );
  };

  const activeEntry = history.find((h) => h.id === activeIdRef.current);
  const offlineSaved = !!activeEntry?.lines?.length;

  const summaryLines = lines.slice(0, summaryCount);
  const bodyLines = lines.slice(summaryCount);

  const renderLine = (text: string, globalIdx: number) => {
    const isCurrent = globalIdx === current;
    return (
      <Line
        key={globalIdx}
        text={text}
        idx={globalIdx}
        isCurrent={isCurrent}
        isMatch={matchSet.has(globalIdx)}
        karaoke={
          isCurrent && wordRange && wordRange.end <= text.length ? wordRange : null
        }
        onLineClick={speakFrom}
        lineRef={isCurrent ? currentLineEl : undefined}
      />
    );
  };

  return (
    <main className="container">
      <h1>🎙️ Narrato</h1>
      <p className="subtitle">
        Paste a link or upload a PDF — Narrato reads it aloud, line by line.
      </p>

      <div className="tabs">
        <button
          className={`tab${mode === 'website' ? ' active' : ''}`}
          onClick={() => switchMode('website')}
        >
          🌐 Website
        </button>
        <button
          className={`tab${mode === 'pdf' ? ' active' : ''}`}
          onClick={() => switchMode('pdf')}
        >
          📄 Book
        </button>
        <button
          className={`tab${mode === 'text' ? ' active' : ''}`}
          onClick={() => switchMode('text')}
        >
          📝 Text
        </button>
        <button
          className={`tab${mode === 'history' ? ' active' : ''}`}
          onClick={() => switchMode('history')}
        >
          🕘 History{history.length > 0 ? ` (${history.length})` : ''}
        </button>
        <button
          className={`tab${mode === 'ai' ? ' active' : ''}`}
          onClick={() => switchMode('ai')}
        >
          ✨ AI{ai ? ' ✓' : ''}
        </button>
        <button
          className={`tab${mode === 'translate' ? ' active' : ''}`}
          onClick={() => switchMode('translate')}
        >
          🎤 Translate
        </button>
        <button
          className={`tab${mode === 'support' ? ' active' : ''}`}
          onClick={() => switchMode('support')}
        >
          🛟 Support
        </button>
      </div>

      {mode === 'support' && (
        <div className="ai-panel">
          <h2 className="ai-title">Support &amp; feedback</h2>
          <p className="hint">
            Found a bug or have an idea? Tell us below — it opens an email to{' '}
            {SUPPORT_EMAIL} with your note pre-filled.
          </p>
          <div className="support-type">
            <label className="toggle">
              <input
                type="radio"
                name="support-type"
                checked={supportType === 'issue'}
                onChange={() => setSupportType('issue')}
              />
              🐛 Report an issue
            </label>
            <label className="toggle">
              <input
                type="radio"
                name="support-type"
                checked={supportType === 'feature'}
                onChange={() => setSupportType('feature')}
              />
              💡 Request a feature
            </label>
          </div>
          <textarea
            className="support-text"
            rows={5}
            placeholder={
              supportType === 'issue'
                ? 'What happened? What did you expect instead?'
                : 'What would you like Narrato to do?'
            }
            value={supportMsg}
            onChange={(e) => setSupportMsg(e.target.value)}
          />
          <button
            className="primary"
            onClick={sendSupport}
            disabled={!supportMsg.trim()}
          >
            ✉️ Send email
          </button>
          <p className="hint">
            If your email app doesn&apos;t open, write to us directly at{' '}
            {SUPPORT_EMAIL}.
          </p>

          <hr className="support-divider" />

          <p className="hint">
            Narrato is completely free — no ads, no accounts, no tracking. If
            it makes your day a little easier, you can buy me a coffee (pay
            what you like). 💜
          </p>
          <button
            className="btn-coffee"
            onClick={() => window.open(COFFEE_URL, '_blank', 'noopener')}
          >
            ☕ Buy me a coffee
          </button>
          <p className="hint support-footer">A ThavionAI app.</p>
        </div>
      )}

      {mode === 'translate' && (
        <div className="trans-panel">
          <div className="trans-langs">
            <label>
              From{' '}
              <select
                value={srcLang}
                disabled={listening}
                onChange={(e) => setSrcLang(e.target.value)}
              >
                {LANGS.map((l) => (
                  <option key={l.rec} value={l.rec}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="trans-swap"
              disabled={listening}
              onClick={() => {
                setSrcLang(dstLang);
                setDstLang(srcLang);
              }}
              title="Swap languages"
            >
              ⇄
            </button>
            <label>
              To{' '}
              <select
                value={dstLang}
                disabled={listening}
                onChange={(e) => setDstLang(e.target.value)}
              >
                {LANGS.map((l) => (
                  <option key={l.rec} value={l.rec}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={speakTranslation}
                onChange={(e) => setSpeakTranslation(e.target.checked)}
              />
              🔊 Speak translation
            </label>
            <label
              className="toggle"
              title="After each sentence, languages swap automatically so two people can talk face to face"
            >
              <input
                type="checkbox"
                checked={conversation}
                disabled={listening}
                onChange={(e) => setConversation(e.target.checked)}
              />
              💬 Conversation
            </label>
          </div>
          {conversation && !listening && (
            <p className="hint">
              💬 Conversation mode: speak, hear the translation, then the
              languages swap automatically for the other person to reply.
            </p>
          )}

          <button
            className={`talk${listening ? ' live' : ''}`}
            onClick={listening ? stopListening : startListening}
            disabled={langByRec(srcLang)?.code === langByRec(dstLang)?.code}
          >
            {listening ? '⏹ Stop' : '🎤 Talk'}
          </button>
          {langByRec(srcLang)?.code === langByRec(dstLang)?.code && (
            <p className="hint">Pick two different languages to start.</p>
          )}
          {listening && (
            <p className="hint trans-live-hint">
              <span className="live-dot" /> Listening in{' '}
              {langByRec(srcLang)?.label}…{' '}
              {transEngine === 'browser'
                ? 'translating free on-device'
                : 'translating with your AI key'}
            </p>
          )}
          {transError && <div className="error">{transError}</div>}

          {(segments.length > 0 || interim) && (
            <div className="trans-feed">
              {segments.map((s) => (
                <div key={s.id} className="trans-seg">
                  <p className="trans-src">{s.src}</p>
                  <p
                    className={`trans-dst${s.status === 'pending' ? ' pending' : ''}${
                      s.status === 'error' ? ' trans-err' : ''
                    }`}
                  >
                    {s.status === 'pending' ? 'Translating…' : s.dst}
                  </p>
                </div>
              ))}
              {interim && <p className="trans-interim">{interim}</p>}
              <div ref={transFeedEnd} />
            </div>
          )}
          {segments.length > 0 && !listening && (
            <>
              <div className="trans-actions">
                <button onClick={exportTranscript}>⬇ Export .txt</button>
                <button onClick={shareTranscript}>↗ Share</button>
              </div>
              <button
                className="show-more"
                onClick={() => {
                  setSegments([]);
                  // Next Talk session becomes a fresh history entry.
                  transcriptIdRef.current = null;
                }}
              >
                Clear transcript (saved in 🕘 History)
              </button>
            </>
          )}
        </div>
      )}

      {mode === 'ai' && (
        <div className="ai-panel">
          {ai ? (
            <>
              <p className="hint">Connected AI provider</p>
              <div className="ai-badge">
                ✨ {PROVIDERS.find((p) => p.id === ai.provider)?.label ?? ai.provider}
              </div>
              <p className="hint">
                AI summaries (including a 🧸 kids bedtime style) and document
                Q&amp;A are now available in the reader whenever a website or
                PDF is loaded.
              </p>
              <button className="primary" onClick={disconnectAI}>
                Switch provider or key
              </button>
            </>
          ) : (
            <>
              <h2 className="ai-title">Connect your AI</h2>
              <p className="hint">
                Narrato is free — you bring your own API key. Your key is
                stored only in this browser; each request passes through
                Narrato straight to your provider and is never logged or
                saved. AI features are optional — everything else works
                without them.
              </p>
              <div className="ai-cards">
                {PROVIDERS.map((p) => (
                  <button
                    key={p.id}
                    className={`ai-card${aiSetupProvider === p.id ? ' active' : ''}`}
                    onClick={() => {
                      setAiSetupProvider(p.id);
                      setAiError('');
                    }}
                  >
                    <span className="ai-card-label">{p.label}</span>
                    <span className="ai-card-blurb">{p.blurb}</span>
                  </button>
                ))}
              </div>
              <div className="ai-key-row">
                <label>
                  {PROVIDERS.find((p) => p.id === aiSetupProvider)?.label} API key{' '}
                  <a
                    href={PROVIDERS.find((p) => p.id === aiSetupProvider)?.keyUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Get a key →
                  </a>
                </label>
                <input
                  type="password"
                  placeholder={
                    PROVIDERS.find((p) => p.id === aiSetupProvider)?.placeholder
                  }
                  value={aiKeyInput}
                  onChange={(e) => setAiKeyInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && connectAI()}
                />
              </div>
              {aiError && <div className="error">{aiError}</div>}
              <button className="primary" onClick={connectAI} disabled={aiValidating}>
                {aiValidating ? 'Validating…' : 'Validate & Continue'}
              </button>
              <p className="hint">
                You can change the provider or key anytime in this tab.
              </p>
            </>
          )}
        </div>
      )}

      {mode === 'history' && (
        <div className="history">
          <div className="history-tabs">
            {(
              [
                ['website', '🌐 Websites'],
                ['pdf', '📄 Stories'],
                ['translation', '🎤 Translations'],
              ] as [HistoryEntry['kind'], string][]
            ).map(([kind, label]) => (
              <button
                key={kind}
                className={`history-tab${historyKind === kind ? ' active' : ''}`}
                onClick={() => setHistoryKind(kind)}
              >
                {label} ({history.filter((h) => historyKindMatches(kind, h.kind)).length})
              </button>
            ))}
          </div>
          {history.filter((h) => historyKindMatches(historyKind, h.kind)).length === 0 ? (
            <p className="hint">
              {historyKind === 'website' &&
                'No websites yet — read one and it will show up here.'}
              {historyKind === 'pdf' &&
                'No stories yet — upload a PDF and it will show up here.'}
              {historyKind === 'translation' &&
                'No translations yet — finish a 🎤 Talk session and the transcript will be saved here.'}{' '}
              History is stored only on this device.
            </p>
          ) : (
            <>
              <div className="search-row">
                <input
                  type="search"
                  placeholder="Search history…"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                />
              </div>
              {history
                .filter((h) => historyKindMatches(historyKind, h.kind))
                .filter((h) => {
                  const q = historyQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    h.title.toLowerCase().includes(q) ||
                    (h.url ?? '').toLowerCase().includes(q) ||
                    (h.segments ?? []).some(
                      (s) =>
                        s.src.toLowerCase().includes(q) ||
                        s.dst.toLowerCase().includes(q),
                    )
                  );
                })
                .map((h) => (
                <div key={h.id} className="history-item">
                  <button className="history-open" onClick={() => openHistory(h)}>
                    <span>{HISTORY_ICONS[h.kind]}</span>
                    <span className="history-title">{h.title}</span>
                    <span className="history-date">
                      {h.kind !== 'translation' && h.lines?.length ? '💾 · ' : ''}
                      {h.kind === 'translation'
                        ? `${(h.segments ?? []).length} lines · `
                        : h.position
                          ? `⏸ line ${h.position.toLocaleString()} · `
                          : ''}
                      {new Date(h.date).toLocaleDateString()}
                    </span>
                  </button>
                  <button
                    className="history-del"
                    onClick={() => removeHistory(h.id)}
                    title="Remove from history"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button className="show-more" onClick={clearHistory}>
                Clear all history
              </button>
            </>
          )}
        </div>
      )}

      {mode === 'website' && (
        <div className="input-row">
          <input
            type="url"
            placeholder="https://example.com/article"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadWebsite(undefined, undefined, true)}
          />
          <button
            className="primary"
            onClick={() => loadWebsite(undefined, undefined, true)}
            disabled={loading}
          >
            {loading ? 'Loading…' : 'Read it'}
          </button>
        </div>
      )}
      {mode === 'pdf' && (
        <>
          <div
            className="dropzone"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (
                f &&
                (f.type === 'application/pdf' || /\.(pdf|epub)$/i.test(f.name))
              ) {
                loadBookFile(f);
              } else {
                setError('Please drop a PDF or EPUB file.');
              }
            }}
          >
            {loading ? loadingMsg : 'Click or drop a PDF or EPUB here'}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.epub,application/pdf,application/epub+zip"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadBookFile(f);
              e.target.value = '';
            }}
          />
          {ocrFile && !loading && (
            <div className="ocr-row">
              <label className="hint">
                Document language{' '}
                <select value={ocrLang} onChange={(e) => setOcrLang(e.target.value)}>
                  {OCR_LANGS.map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button className="primary ocr-btn" onClick={runOcr}>
                🔍 Run free on-device OCR on “{ocrFile.name}”
              </button>
            </div>
          )}
        </>
      )}
      {mode === 'text' && (
        <div className="text-input">
          <textarea
            placeholder="Paste any text here — an email, notes, homework, a story…"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={7}
          />
          <button
            className="primary"
            onClick={loadText}
            disabled={!pasteText.trim()}
          >
            Read it
          </button>
        </div>
      )}

      {loading && mode === 'website' && <p className="hint">{loadingMsg}</p>}
      {error && <div className="error">{error}</div>}

      {lines.length > 0 && (
        <>
          <div className="controls">
            {resumeAt !== null && resumeAt > 0 && resumeAt < lines.length && (
              <button
                className="resume"
                onClick={() => {
                  const r = resumeAt;
                  setResumeAt(null);
                  speakFrom(r);
                }}
              >
                ⏯ Resume where you left off
              </button>
            )}
            <button className="btn-play" onClick={() => speakFrom(0)}>
              ▶ {summaryCount > 0 ? 'Read summary + doc' : 'Read aloud'}
            </button>
            {summaryCount > 0 && (
              <button className="btn-skip" onClick={() => speakFrom(summaryCount)}>
                ⏭ Skip to full text
              </button>
            )}
            <button className="btn-pause" onClick={togglePause} disabled={!speaking}>
              {paused ? '⏵ Resume' : '⏸ Pause'}
            </button>
            <button className="btn-stop" onClick={stop} disabled={!speaking}>
              ⏹ Stop
            </button>
            {activeEntry &&
              (offlineSaved ? (
                <span className="offline-badge" title="Stored on this device — readable in flight mode">
                  💾 Offline
                </span>
              ) : (
                <button
                  className="btn-offline"
                  onClick={saveOffline}
                  title="Store the full text on this device so you can read it without internet"
                >
                  ⬇ Save offline
                </button>
              ))}
            <label>
              Voice{' '}
              <select value={voiceURI} onChange={(e) => setVoiceURI(e.target.value)}>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Speed {rate.toFixed(1)}×{' '}
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.1"
                value={rate}
                onChange={(e) => setRate(parseFloat(e.target.value))}
              />
            </label>
            <label>
              Depth{' '}
              <input
                type="range"
                min="0.5"
                max="1.3"
                step="0.05"
                value={pitch}
                onChange={(e) => setPitch(parseFloat(e.target.value))}
                title="Lower = deeper narrator voice"
              />
            </label>
            <label>
              🔊 {Math.round(volume * 100)}%{' '}
              <input
                type="range"
                min="0.2"
                max="1"
                step="0.05"
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
              />
            </label>
            <label className="toggle" title="Quoted dialogue gets its own voice per character">
              <input
                type="checkbox"
                checked={storyMode}
                onChange={(e) => setStoryMode(e.target.checked)}
              />
              🎭 Character voices
            </label>
            <button
              className="btn-soothe"
              onClick={() => {
                setPitch(0.85);
                setRate(0.9);
              }}
              title="Deeper, slower narrator — great for bedtime stories"
            >
              🌙 Soothing
            </button>
            <label title="Reading stops gently when the timer runs out (your spot is saved)">
              ⏲ Sleep{' '}
              <select
                value={sleepMin}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setSleepMin(v);
                  sleepUntilRef.current = v ? Date.now() + v * 60_000 : null;
                }}
              >
                <option value={0}>Off</option>
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
              </select>
            </label>
            {chapters.length > 1 && (
              <label>
                📑 Chapter{' '}
                <select
                  value=""
                  onChange={(e) => {
                    const idx = parseInt(e.target.value, 10);
                    if (!Number.isNaN(idx)) {
                      speakFrom(summaryCount + chapters[idx].line);
                    }
                  }}
                >
                  <option value="" disabled>
                    Jump to…
                  </option>
                  {chapters.map((c, i) => (
                    <option key={i} value={i}>
                      {c.title.slice(0, 50)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {current >= 0 && (
              <div className="progress-wrap">
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${((current + 1) / lines.length) * 100}%` }}
                  />
                </div>
                <span className="progress-text">
                  {(current + 1).toLocaleString()} / {lines.length.toLocaleString()}
                </span>
              </div>
            )}
          </div>

          <div className="search-row">
            <input
              type="search"
              placeholder="Search in document…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setMatchIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') stepMatch(e.shiftKey ? -1 : 1);
              }}
            />
            {query.trim().length >= 2 && (
              <>
                <span className="search-count">
                  {matches.length
                    ? `${Math.min(matchIdx, matches.length - 1) + 1} / ${matches.length}`
                    : 'No results'}
                </span>
                <button onClick={() => stepMatch(-1)} disabled={!matches.length} title="Previous match">
                  ↑
                </button>
                <button onClick={() => stepMatch(1)} disabled={!matches.length} title="Next match">
                  ↓
                </button>
                <button
                  className="btn-match"
                  onClick={() =>
                    matches.length &&
                    speakFrom(matches[Math.min(matchIdx, matches.length - 1)])
                  }
                  disabled={!matches.length}
                >
                  ▶ Read from match
                </button>
              </>
            )}
          </div>

          {ai ? (
            <>
              <div className="ai-row">
                <select value={aiStyle} onChange={(e) => setAiStyle(e.target.value)}>
                  <option value="kids">🧸 Kids bedtime style</option>
                  <option value="simple">📝 Simple</option>
                  <option value="detailed">🔍 Detailed</option>
                </select>
                <button className="btn-ai" onClick={generateAISummary} disabled={aiBusy}>
                  {aiBusy ? '✨ Thinking…' : '✨ AI summary'}
                </button>
                <input
                  type="text"
                  placeholder="Ask about this document…"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && askAI()}
                />
                <button
                  className="btn-ai"
                  onClick={askAI}
                  disabled={aiBusy || !question.trim()}
                >
                  Ask
                </button>
              </div>
              {answer && (
                <div className="ai-answer">
                  <p>{answer}</p>
                  <button onClick={() => speakText(answer)}>🔊 Read answer aloud</button>
                </div>
              )}
            </>
          ) : (
            <p className="hint">
              ✨ Want smarter summaries (including a kids bedtime style) and
              document Q&amp;A? Connect your own AI key in the AI tab — free,
              optional, and stored only on this device.
            </p>
          )}

          <article className="paper">
            <h2 className="doc-title">{title}</h2>
            <p className="hint">
              Click any line to start reading from it. 💡 Voices come from your
              device — for far more natural ones (free), download an “Enhanced”
              or “Premium” voice on macOS/iOS (Settings → Accessibility → Spoken
              Content → Voices) or open this app in Microsoft Edge for its
              “Natural” neural voices, then refresh.
            </p>

            {summaryCount > 0 && (
              <>
                <div className="section-label">Summary</div>
                {summaryLines.map((l, i) => renderLine(l, i))}
                <div className="section-label">Full text</div>
              </>
            )}
            {bodyLines.slice(0, visibleCount).map((l, i) => renderLine(l, summaryCount + i))}
            {bodyLines.length > visibleCount && (
              <button
                className="show-more"
                onClick={() => setVisibleCount((c) => c + 1000)}
              >
                Show more — {(bodyLines.length - visibleCount).toLocaleString()} lines
                below (reading continues past them automatically)
              </button>
            )}
          </article>
        </>
      )}
    </main>
  );
}
