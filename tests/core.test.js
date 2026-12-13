const test = require('node:test');
const assert = require('node:assert');
const Q = require('../quiz-core.js');

const quiz = {
  mc: [
    { id: 'm1', topic: 'Proteins', slide: 22, q: 'x', options: ['a', 'b', 'c', 'd'], answer: 2, explain: '' },
    { id: 'm2', topic: 'Enzymes', slide: 31, q: 'y', options: ['a', 'b', 'c', 'd'], answer: 0, explain: '' },
  ],
  diagrams: [
    { id: 'd1', topic: 'Proteins', slide: 24, img: 'img/x.png', blanks: [{ answer: 'helix' }, { answer: 'sheet' }] },
  ],
};

test('filterItems by topic and kind', () => {
  const all = Q.filterItems(quiz, { topics: ['Proteins'], kinds: ['mc', 'diagram'] });
  assert.deepStrictEqual(all.map(i => i.id), ['m1', 'd1']);
  assert.strictEqual(all[0].kind, 'mc');
  assert.strictEqual(all[1].kind, 'diagram');
  const mcOnly = Q.filterItems(quiz, { topics: ['Proteins', 'Enzymes'], kinds: ['mc'] });
  assert.deepStrictEqual(mcOnly.map(i => i.id), ['m1', 'm2']);
});

test('filterItems with nothing selected returns []', () => {
  assert.deepStrictEqual(Q.filterItems(quiz, { topics: [], kinds: ['mc'] }), []);
  assert.deepStrictEqual(Q.filterItems(quiz, { topics: ['Proteins'], kinds: [] }), []);
});

test('filterItems with onlyIds restricts to retry set', () => {
  const r = Q.filterItems(quiz, { topics: ['Proteins', 'Enzymes'], kinds: ['mc', 'diagram'], onlyIds: ['m2', 'd1'] });
  assert.deepStrictEqual(r.map(i => i.id), ['m2', 'd1']);
});

test('shuffle keeps elements and does not mutate input', () => {
  const a = [1, 2, 3, 4, 5];
  let seed = 0.37; const rng = () => (seed = (seed * 9301 + 0.49297) % 1);
  const s = Q.shuffle(a, rng);
  assert.deepStrictEqual(a, [1, 2, 3, 4, 5]);
  assert.deepStrictEqual([...s].sort(), [1, 2, 3, 4, 5]);
});

test('gradeMC', () => {
  assert.strictEqual(Q.gradeMC(quiz.mc[0], 2), true);
  assert.strictEqual(Q.gradeMC(quiz.mc[0], 1), false);
});

test('gradeDiagram per blank, unanswered is wrong', () => {
  assert.deepStrictEqual(Q.gradeDiagram(quiz.diagrams[0], ['helix', 'helix']), [true, false]);
  assert.deepStrictEqual(Q.gradeDiagram(quiz.diagrams[0], ['helix', '']), [true, false]);
});

test('summarize totals per topic', () => {
  const s = Q.summarize([
    { id: 'm1', topic: 'Proteins', correct: true },
    { id: 'd1', topic: 'Proteins', correct: false },
    { id: 'm2', topic: 'Enzymes', correct: true },
  ]);
  assert.deepStrictEqual(s, { Proteins: { right: 1, total: 2 }, Enzymes: { right: 1, total: 1 } });
});

test('loadProgress tolerates garbage and missing', () => {
  assert.deepStrictEqual(Q.loadProgress('garbage{'), { missed: [] });
  assert.deepStrictEqual(Q.loadProgress(null), { missed: [] });
  assert.deepStrictEqual(Q.loadProgress('{"missed":"notarray"}'), { missed: [] });
  assert.deepStrictEqual(Q.loadProgress('{"missed":["m1"]}'), { missed: ['m1'] });
});

test('updateMissed adds wrong and removes right', () => {
  const r = Q.updateMissed(['m1', 'm2'], [{ id: 'm1', correct: true }, { id: 'd1', correct: false }]);
  assert.deepStrictEqual(r.sort(), ['d1', 'm2']);
});

test('shuffleOptions keeps the correct answer attached to its text', () => {
  const item = { options: ['a', 'b', 'c', 'd'], answer: 1 };
  for (let k = 0; k < 20; k++) {
    const s = Q.shuffleOptions(item);
    assert.strictEqual(s.options[s.answer], 'b');
    assert.deepStrictEqual([...s.options].sort(), ['a', 'b', 'c', 'd']);
  }
  assert.deepStrictEqual(item.options, ['a', 'b', 'c', 'd']);
});
