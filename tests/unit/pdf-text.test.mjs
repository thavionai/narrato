import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemsToLines, collapseSpacedLetters } from '../../lib/pdf-text.ts';

function spacedWord(txt, startX, y, letterGap = 2) {
  const items = [];
  let x = startX;
  for (const ch of txt) {
    items.push({ str: ch, transform: [12, 0, 0, 12, x, y], width: 7 });
    x += 7 + letterGap;
  }
  return { items, endX: x };
}

test('reassembles one-glyph-per-letter words using gap sizes', () => {
  let items = [];
  let x = 50;
  for (const w of ['CHIEF', 'LEARNING', 'OFFICER']) {
    const r = spacedWord(w, x, 700);
    items.push(...r.items);
    x = r.endX + 10; // word gap
  }
  assert.deepEqual(itemsToLines(items), ['CHIEF LEARNING OFFICER']);
});

test('keeps normal multi-glyph items as words', () => {
  const items = [
    { str: 'Certificate of', transform: [12, 0, 0, 12, 50, 680], width: 80 },
    { str: 'Membership', transform: [12, 0, 0, 12, 140, 680], width: 60 },
  ];
  assert.deepEqual(itemsToLines(items), ['Certificate of Membership']);
});

test('rows are ordered top to bottom', () => {
  const items = [
    { str: 'bottom line', transform: [12, 0, 0, 12, 50, 100], width: 60 },
    { str: 'top line', transform: [12, 0, 0, 12, 50, 700], width: 60 },
  ];
  assert.deepEqual(itemsToLines(items), ['top line', 'bottom line']);
});

test('collapses baked-in letter spacing with double-space word gaps', () => {
  assert.equal(
    collapseSpacedLetters('C e r t i f i c a t e  o f  M e m b e r s h i p'),
    'Certificate of Membership',
  );
});

test('leaves normal sentences untouched', () => {
  assert.equal(
    collapseSpacedLetters('This is a normal sentence.'),
    'This is a normal sentence.',
  );
});
