const STOP_WORDS = new Set(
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
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=["'A-Z0-9])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
}

function words(sentence: string): string[] {
  return sentence.toLowerCase().match(/[a-z][a-z']*/g) ?? [];
}

/**
 * Frequency-based extractive summary: scores each sentence by how many
 * high-frequency (non-stopword) terms it contains, then returns the top
 * sentences in their original order.
 */
export function summarize(text: string, maxSentences = 5): string[] {
  const sentences = splitSentences(text);
  if (sentences.length <= maxSentences) return sentences;

  const freq = new Map<string, number>();
  for (const s of sentences) {
    for (const w of words(s)) {
      if (!STOP_WORDS.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }

  const scored = sentences.map((s, i) => {
    const ws = words(s).filter((w) => !STOP_WORDS.has(w));
    const base =
      ws.reduce((acc, w) => acc + (freq.get(w) ?? 0), 0) /
      Math.sqrt(ws.length || 1);
    // Opening sentences usually set the scene — boost them so the summary
    // reads as a little story, not a bag of dense middle sentences.
    const posBonus = i === 0 ? 1.35 : i < sentences.length * 0.1 ? 1.15 : 1;
    return { i, s, score: base * posBonus };
  });

  const seen = new Set<string>();
  return scored
    .filter(({ s }) => s.length > 30 && s.length < 400) // skip fragments & walls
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
