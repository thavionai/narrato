// Turns pdf.js text items into readable lines, fixing letter-spaced text
// ("C H I E F" stored as one glyph per item) that would otherwise be read
// aloud letter by letter.

interface Glyph {
  str: string;
  x: number;
  w: number;
  y: number;
  h: number;
}

interface RawItem {
  str?: string;
  transform?: number[];
  width?: number;
}

function isRawItem(it: unknown): it is Required<RawItem> {
  const o = it as RawItem;
  return typeof o?.str === 'string' && Array.isArray(o.transform);
}

/**
 * Collapses segments that are entirely single spaced-out characters:
 * "C H I E F  L E A R N I N G" -> "CHIEF LEARNING". Two-plus spaces mark
 * word boundaries; lower→upper case transitions split joined blobs.
 */
export function collapseSpacedLetters(line: string): string {
  return line
    .split(/\s{2,}/)
    .map((seg) => {
      const s = seg.trim();
      if (/^(?:\S )+\S$/.test(s)) {
        return s.replace(/ /g, '').replace(/([a-z])([A-Z])/g, '$1 $2');
      }
      return s;
    })
    .filter(Boolean)
    .join(' ');
}

function joinRow(row: Glyph[]): string {
  const singles = row.filter((g) => g.str.trim().length === 1).length;
  const letterSpaced = row.length >= 4 && singles / row.length > 0.7;

  if (!letterSpaced) {
    return collapseSpacedLetters(row.map((g) => g.str).join(' '));
  }

  // One glyph per item: classify each gap as letter-gap or word-gap by
  // comparing against the median gap and the font size.
  const gaps: number[] = [];
  for (let i = 1; i < row.length; i++) {
    gaps.push(row[i].x - (row[i - 1].x + row[i - 1].w));
  }
  const median = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0;
  const fontH = row[0].h;

  let out = row[0].str.trim();
  for (let i = 1; i < row.length; i++) {
    const isWordGap = gaps[i - 1] > Math.max(median * 1.75, fontH * 0.4);
    out += (isWordGap ? ' ' : '') + row[i].str.trim();
  }
  return out;
}

export function itemsToLines(items: unknown[]): string[] {
  const glyphs: Glyph[] = [];
  for (const it of items) {
    if (!isRawItem(it) || !it.str.trim()) continue;
    glyphs.push({
      str: it.str,
      x: it.transform[4],
      w: it.width ?? 0,
      y: it.transform[5],
      h: Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || 10,
    });
  }

  // Group glyphs into rows by baseline, then read top-to-bottom (PDF y
  // grows upward), left-to-right.
  const rows: Glyph[][] = [];
  for (const g of glyphs) {
    const row = rows.find(
      (r) => Math.abs(r[0].y - g.y) < Math.max(r[0].h, g.h) * 0.5,
    );
    if (row) row.push(g);
    else rows.push([g]);
  }
  rows.sort((a, b) => b[0].y - a[0].y);

  return rows.map((row) => joinRow([...row].sort((a, b) => a.x - b.x)));
}
