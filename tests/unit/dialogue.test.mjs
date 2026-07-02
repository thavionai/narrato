import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segmentLine } from '../../lib/dialogue.ts';

test('attributes "cried Alice" after the quote', () => {
  const segs = segmentLine('"Oh dear!" cried Alice, "I shall be late!"');
  assert.equal(segs[0].speaker, 'alice');
  assert.equal(segs[2].speaker, 'alice'); // continuation quote inherits
});

test('attributes "The King said," before the quote', () => {
  const segs = segmentLine('The King said, "Begin at the beginning."');
  const quote = segs.find((s) => s.speaker);
  assert.equal(quote?.speaker, 'the king');
});

test('attributes lowercase subject "the old woman whispered"', () => {
  const segs = segmentLine('"Come here," the old woman whispered softly, "and sit."');
  assert.equal(segs[0].speaker, 'the old woman');
});

test('narration without quotes has no speaker', () => {
  const segs = segmentLine('It was a bright cold day in April.');
  assert.equal(segs.length, 1);
  assert.equal(segs[0].speaker, null);
});

test('unattributed quotes fall back to "someone"', () => {
  const segs = segmentLine('"Hello there."');
  assert.equal(segs[0].speaker, 'someone');
});
