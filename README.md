# 🎙️ Narrato

**Live at [narrato-tau.vercel.app](https://narrato-tau.vercel.app)** — a
ThavionAI app.

Narrato reads websites, PDFs, EPUB books, and pasted text aloud — and live-
translates speech between ~50 languages. Built around your device's native
text-to-speech, so the core app is **completely free**: no API keys, no AI
tokens, no accounts. Optional AI features are bring-your-own-key.

Works on macOS, Windows, **iOS, and Android** (any modern browser). On phones
you can install it to the home screen (Share → Add to Home Screen on iOS,
Install App on Android) and it behaves like a native app — including offline.

## Reading features

- **🌐 Website mode** — paste a link; the server extracts the readable
  article text (Mozilla Readability) and reading starts automatically,
  sentence by sentence with the current line highlighted.
- **📄 Books** — upload or drag-drop a **PDF or EPUB**. EPUBs get a
  **chapter picker** to jump anywhere; PDFs get a spoken summary first, then
  the full text. Letter-spaced PDF text ("C H I E F") is reassembled into
  words using glyph positions.
- **🔍 OCR for scanned PDFs** — if a PDF has no text layer, one tap runs
  free on-device OCR (tesseract.js); nothing is uploaded.
- **📝 Text mode** — paste anything (email, notes, homework) and it reads
  immediately.
- **🎭 Character voices** — quoted dialogue is attributed to speakers
  ("…!" cried Alice) and each character gets a distinct voice + pitch, while
  narration stays on your chosen voice. Pure rules, no AI.
- **Karaoke highlighting** — the exact word being spoken lights up inside
  the current line. Great for kids reading along.
- **⏲ Sleep timer** — 15/30/45/60 minutes; reading stops gently and your
  spot is saved. Pair with the 🌙 Soothing preset (deeper, slower narrator).
- **Player** — play/pause/stop, voice picker (best voices auto-ranked),
  speed 0.5×–2×, depth (pitch), volume, progress bar, click-any-line to jump,
  in-document search with read-from-match.

## Memory & offline

- **🕘 History** — everything is saved locally (browser localStorage, never
  uploaded), organized into Websites / Stories / Translations tabs with
  search.
- **Resume** — your reading position saves automatically; reopening offers
  one-tap "Resume where you left off".
- **✈️ Offline / flight mode** — a service worker caches the app, and
  "⬇ Save offline" stores a website's full text on-device. PDFs, EPUBs, and
  pasted text are stored automatically. Saved items (💾) read aloud with
  zero network.

## Translation

- **🎤 Live translation** across ~50 languages (Mandarin, Hindi, Spanish,
  Telugu, Tamil, Arabic, Japanese…): hit Talk and speak — live transcript,
  each sentence translated and spoken aloud in the target language. Uses
  the browser's speech recognition plus Chrome's free on-device Translator
  API, falling back to your AI key for uncovered pairs.
- **💬 Conversation mode** — languages auto-swap after each sentence so two
  people can talk face to face; the mic stays off while the translation
  plays.
- Transcripts save to history and can be **exported (.txt) or shared**.

## Optional AI (bring your own key)

Connect your own Anthropic, OpenAI, Google Gemini, or Groq API key in the
✨ AI tab to unlock AI summaries (simple / detailed / 🧸 kids bedtime style)
and ask-about-this-document Q&A with spoken answers. The key lives only in
your browser's localStorage; each request passes straight to your provider
and is never logged or stored. Everything else works without a key.

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Deployed with Vercel (`npx vercel deploy --prod`).

> Tip: voice quality depends on the voices installed in your browser/OS —
> download "Enhanced/Premium" voices on macOS/iOS (Settings → Accessibility →
> Spoken Content) or use Microsoft Edge for free neural "Natural" voices.

### Mobile notes

- Pause/resume is implemented as cancel-and-restart-the-line, because native
  `speechSynthesis.pause()` is broken on Android Chrome and flaky on iOS.
- A screen Wake Lock is held while reading so the phone doesn't lock and cut
  speech off mid-document (released on pause/stop/finish).
- iOS loads voices lazily; the voice picker polls briefly until they appear.
- Microphone (live translation) requires HTTPS — use the production URL.

## How it works

| Piece | Where | What |
| --- | --- | --- |
| `app/api/extract/route.ts` | server | Fetches the URL, runs Readability over the DOM (jsdom), returns title + sentence lines |
| `app/api/ai/route.ts` | server | BYOK proxy — forwards one request to the user's AI provider, never stores the key |
| `lib/summarize.ts` | shared | Sentence splitting + frequency-based extractive summarizer |
| `lib/dialogue.ts` | client | Rule-based dialogue speaker attribution for character voices |
| `lib/pdf-text.ts` | client | Glyph-position PDF text reassembly (fixes letter-spaced text) |
| `lib/epub.ts` | client | EPUB (zip + OPF spine) chapter text extraction |
| `app/page.tsx` | client | UI, speech engine, translation engine, history, offline |
| `public/sw.js` | client | Offline shell service worker |

Documents never leave your machine — PDF/EPUB parsing, OCR, summarization,
and on-device translation all happen in the browser.
