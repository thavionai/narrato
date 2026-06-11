// Splits a sentence into narrator text and quoted dialogue, attributing each
// quote to a speaker using "said X" / "X said" patterns. No AI — pure rules.

const VERBS =
  '(?:said|asked|replied|answered|cried|shouted|whispered|exclaimed|muttered|murmured|responded|continued|added|began|called|laughed|sighed|snapped|growled|observed|remarked|inquired|demanded|protested|repeated|interrupted|returned|rejoined|pursued|ventured|stammered|thought)';

export interface Segment {
  text: string;
  /** null = narrator; otherwise a normalized speaker key (e.g. "alice", "the king") */
  speaker: string | null;
}

function cleanSpeaker(raw: string): string {
  return raw
    .trim()
    // drop trailing adverbs/qualifiers: "the king angrily" -> "the king"
    .replace(/\s+(?:\w+ly|again|at last|aloud|once more)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function findSpeaker(before: string, after: string): string | null {
  // "…," said Alice / said the White Rabbit
  let m = after.match(new RegExp(`^[,;:\\s]*${VERBS}\\s+([^,.!?;:"“”()]{1,28})`));
  if (m) return cleanSpeaker(m[1]);
  // "…," Alice said / the old woman whispered
  m = after.match(
    new RegExp(
      `^[,;:\\s]*([A-Z][\\w'’-]*(?:\\s+[A-Z][\\w'’-]*)?|[Tt]he\\s+[\\w'’-]+(?:\\s+[\\w'’-]+)?)\\s+${VERBS}`,
    ),
  );
  if (m) return cleanSpeaker(m[1]);
  // Alice said, "…" / the King said: "…"
  m = before.match(
    new RegExp(
      `([A-Z][\\w'’-]*(?:\\s+[A-Z][\\w'’-]*)?|[Tt]he\\s+[\\w'’-]+(?:\\s+[\\w'’-]+)?)\\s+${VERBS}[^"“”]*$`,
    ),
  );
  if (m) return cleanSpeaker(m[1]);
  return null;
}

export function segmentLine(line: string): Segment[] {
  const re = /["“]([^"“”]+)["”]/g;
  const quotes: { start: number; end: number; text: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    quotes.push({ start: m.index, end: re.lastIndex, text: m[1] });
  }
  if (!quotes.length) return [{ text: line, speaker: null }];

  const segs: Segment[] = [];
  let last = 0;
  let lineSpeaker: string | null = null;
  quotes.forEach((q, qi) => {
    const narration = line.slice(last, q.start).trim();
    if (narration) segs.push({ text: narration, speaker: null });
    const after = line.slice(q.end, quotes[qi + 1]?.start ?? line.length);
    // Continuation quotes ("…," said Alice, "…") inherit the line's speaker.
    const speaker = findSpeaker(line.slice(0, q.start), after) ?? lineSpeaker ?? 'someone';
    lineSpeaker = speaker;
    if (q.text.trim()) segs.push({ text: q.text.trim(), speaker });
    last = q.end;
  });
  const tail = line.slice(last).trim();
  if (tail) segs.push({ text: tail, speaker: null });
  return segs;
}
