import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSentences, summarize } from '../../lib/summarize.ts';

test('splits English sentences on punctuation + capital', () => {
  const out = splitSentences('Hello world. This is a test! Is it working? Yes.');
  assert.equal(out.length, 4);
  assert.equal(out[0], 'Hello world.');
});

test('splits Hindi sentences on danda', () => {
  const out = splitSentences('भारत एक देश है। दिल्ली राजधानी है। गंगा नदी है।');
  assert.equal(out.length, 3);
});

test('splits Chinese sentences on 。without spaces', () => {
  const out = splitSentences('中国是一个国家。北京是首都。长城很长。');
  assert.equal(out.length, 3);
});

test('does not split on abbreviations followed by lowercase', () => {
  const out = splitSentences('The item costs 5.50 dollars total. Next sentence here.');
  assert.equal(out.length, 2);
});

const EN_DOC = `The quick brown fox jumps over the lazy dog near the river every morning.
Dogs are loyal animals that have lived with humans for thousands of years.
The fox is known for cunning behavior in many folk tales told to children.
Rivers provide water for all the animals living in the forest.
Every morning the forest wakes with birdsong and gentle light.
Foxes hunt small animals near rivers when food is scarce in winter.
Winters in the forest are long and cold for every animal there.
The tale of the fox and the dog is told across many countries.`.replace(/\n/g, ' ');

test('English summary returns requested count in original order', () => {
  const out = summarize(EN_DOC, 3);
  assert.equal(out.length, 3);
  const sentences = splitSentences(EN_DOC);
  const idx = out.map((s) => sentences.indexOf(s));
  assert.deepEqual(idx, [...idx].sort((a, b) => a - b)); // original order
});

test('short documents are returned whole', () => {
  const out = summarize('One sentence only.', 5);
  assert.deepEqual(out, ['One sentence only.']);
});

test('Chinese summary is not empty (dense-script filter)', () => {
  const zh =
    '中国是一个历史悠久的国家。长城是世界上最伟大的建筑之一。北京是中国的首都。北京有很多著名的景点。故宫位于北京的中心。每年有很多游客参观故宫和长城。中国的文化影响了整个亚洲。汉字是世界上最古老的文字之一。';
  const out = summarize(zh, 2);
  assert.equal(out.length, 2);
});

test('Hindi summary is not empty', () => {
  const hi =
    'भारत एक विशाल देश है। यहाँ अनेक भाषाएँ बोली जाती हैं। भारत की राजधानी दिल्ली है। दिल्ली में लाल किला प्रसिद्ध है। गंगा भारत की सबसे लंबी नदी है। भारत में अनेक त्योहार मनाए जाते हैं। होली रंगों का त्योहार है। दिवाली दीपों का त्योहार है।';
  const out = summarize(hi, 2);
  assert.equal(out.length, 2);
});

test('near-duplicate sentences are deduped', () => {
  const doc = Array(10)
    .fill('The exact same sentence repeated many times in this document body here.')
    .concat(['A different closing sentence about the forest and the river bank.'])
    .join(' ');
  const out = summarize(doc, 5);
  const firsts = out.map((s) => s.slice(0, 60));
  assert.equal(new Set(firsts).size, firsts.length);
});
