const EN_STOP_WORDS = new Set(
  `a an the and or but if then else for nor so yet of in on at to from by with
   about as into like through after over between out against during without
   before under around among is are was were be been being am do does did
   doing have has had having i you he she it we they them his her its our
   your their this that these those there here not no can will just dont
   should now also which who whom what when where why how all any both each
   few more most other some such only own same than too very s t don ve ll
   re m d`.split(/\s+/),
);

export function splitSentences(text: string): string[] {
  return (
    text
      .replace(/\s+/g, ' ')
      // CJK sentence enders split unconditionally; Latin/Cyrillic/etc. split
      // on end punctuation + space; danda (।) ends Devanagari sentences.
      .split(/(?<=[。！？；])|(?<=।)\s*|(?<=[.!?])\s+(?=["'“‘(]?[\p{Lu}\p{N}])/u)
      .map((s) => s.trim())
      .filter((s) => s.length > 1)
  );
}

function words(sentence: string): string[] {
  // Unicode-aware: works for Latin, Cyrillic, Devanagari, Arabic, CJK, etc.
  return sentence.toLowerCase().match(/[\p{L}\p{M}\p{N}']+/gu) ?? [];
}

/**
 * Frequency-based extractive summary, language-agnostic: alongside the
 * English stopword list, words that appear in a large share of sentences are
 * treated as stopwords dynamically — which is what particles and function
 * words look like in any language.
 */
export function summarize(text: string, maxSentences = 5): string[] {
  const sentences = splitSentences(text);
  if (sentences.length <= maxSentences) return sentences;

  // Document frequency: in how many sentences does each word appear?
  const docFreq = new Map<string, number>();
  for (const s of sentences) {
    for (const w of new Set(words(s))) {
      docFreq.set(w, (docFreq.get(w) ?? 0) + 1);
    }
  }
  const dynamicCutoff = Math.max(3, sentences.length * 0.4);
  const isStop = (w: string) =>
    EN_STOP_WORDS.has(w) || (docFreq.get(w) ?? 0) >= dynamicCutoff;

  const freq = new Map<string, number>();
  for (const s of sentences) {
    for (const w of words(s)) {
      if (!isStop(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }

  const scored = sentences.map((s, i) => {
    const ws = words(s).filter((w) => !isStop(w));
    const base =
      ws.reduce((acc, w) => acc + (freq.get(w) ?? 0), 0) /
      Math.sqrt(ws.length || 1);
    // Opening sentences usually set the scene — boost them so the summary
    // reads as a little story, not a bag of dense middle sentences.
    const posBonus = i === 0 ? 1.35 : i < sentences.length * 0.1 ? 1.15 : 1;
    return { i, s, score: base * posBonus };
  });

  // CJK scripts pack whole sentences into ~10 chars — scale the
  // fragment filter to the script.
  const isDense = (s: string) => /[぀-ヿ一-鿿가-힯]/.test(s);
  const seen = new Set<string>();
  return scored
    .filter(({ s }) => (isDense(s) ? s.length > 5 : s.length > 20) && s.length < 400)
    .sort((a, b) => b.score - a.score)
    .filter(({ s }) => {
      const key = s.slice(0, 60).toLowerCase();
      if (seen.has(key)) return false; // drop near-duplicates
      seen.add(key);
      return true;
    })
    .slice(0, maxSentences)
    .sort((a, b) => a.i - b.i)
    .map(({ s }) => s);
}
