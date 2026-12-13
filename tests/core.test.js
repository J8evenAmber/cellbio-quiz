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

test('updateMissed adds wrong and removes right', () => {
  const r = Q.updateMissed(['m1', 'm2'], [{ id: 'm1', correct: true }, { id: 'd1', correct: false }]);
  assert.deepStrictEqual(r.sort(), ['d1', 'm2']);
});

// ---- run state ----
const clone = x => JSON.parse(JSON.stringify(x));
const runItems = () => Q.filterItems(quiz, { topics: ['Proteins', 'Enzymes'], kinds: ['mc', 'diagram'] });
const byIdOf = items => Object.fromEntries(items.map(i => [i.id, i]));
const dItem = { kind: 'diagram', id: 'd1', topic: 'Proteins', slide: 24, blanks: [{ answer: 'helix' }, { answer: 'sheet' }] };

test('newRun stores a permutation per MC item and none for diagrams', () => {
  const items = runItems();
  const before = clone(items);
  const run = Q.newRun(items, { mode: 'all' });
  assert.deepStrictEqual(items, before);
  assert.strictEqual(run.order.length, 3);
  assert.deepStrictEqual([...run.order].sort(), ['d1', 'm1', 'm2']);
  assert.strictEqual(run.index, 0);
  assert.deepStrictEqual(run.answers, {});
  assert.strictEqual(run.finished, false);
  assert.deepStrictEqual(run.settings, { mode: 'all' });
  assert.deepStrictEqual(Object.keys(run.optionOrder).sort(), ['m1', 'm2']);
  for (const id of ['m1', 'm2']) assert.deepStrictEqual([...run.optionOrder[id]].sort(), [0, 1, 2, 3]);
});

test('newRun keeps the given item order when settings.shuffle is false', () => {
  const items = runItems();
  const zero = () => 0; // a shuffle with this rng would reorder
  assert.notDeepStrictEqual(Q.newRun(items, {}, zero).order, items.map(i => i.id));
  const run = Q.newRun(items, { shuffle: false }, zero);
  assert.deepStrictEqual(run.order, items.map(i => i.id));
  assert.deepStrictEqual(Object.keys(run.optionOrder).sort(), ['m1', 'm2']);
  assert.notDeepStrictEqual(run.optionOrder.m1, [0, 1, 2, 3]);
});

test('answerMC records the original index and locks', () => {
  const items = runItems();
  const run = Q.newRun(items, {});
  const snap = clone(run);
  const r1 = Q.answerMC(run, items[0], 2);
  assert.deepStrictEqual(run, snap);
  assert.deepStrictEqual(r1.answers.m1, { kind: 'mc', pick: 2, correct: true });
  const r2 = Q.answerMC(r1, items[0], 0);
  assert.strictEqual(r2, r1);
  assert.deepStrictEqual(r2.answers.m1, { kind: 'mc', pick: 2, correct: true });
  const w = Q.answerMC(run, items[0], 1);
  assert.strictEqual(w.answers.m1.correct, false);
});

test('answerDiagram with reveal is never correct, with all right picks is correct', () => {
  const run = Q.newRun([dItem], {});
  const snap = clone(run);
  const rev = Q.answerDiagram(run, dItem, ['helix', 'sheet'], true);
  assert.deepStrictEqual(run, snap);
  assert.strictEqual(rev.answers.d1.correct, false);
  assert.strictEqual(rev.answers.d1.revealed, true);
  const ok = Q.answerDiagram(run, dItem, ['helix', 'sheet'], false);
  assert.deepStrictEqual(ok.answers.d1, { kind: 'diagram', picks: ['helix', 'sheet'], marks: [true, true], correct: true, revealed: false });
  const bad = Q.answerDiagram(run, dItem, ['helix', 'x'], false);
  assert.deepStrictEqual(bad.answers.d1.marks, [true, false]);
  assert.strictEqual(bad.answers.d1.correct, false);
  assert.strictEqual(Q.answerDiagram(ok, dItem, ['x', 'y'], false), ok);
});

test('goTo clamps', () => {
  const run = Q.newRun(runItems(), {});
  const snap = clone(run);
  assert.strictEqual(Q.goTo(run, -3).index, 0);
  assert.strictEqual(Q.goTo(run, 99).index, run.order.length - 1);
  assert.strictEqual(Q.goTo(run, 1).index, 1);
  assert.deepStrictEqual(run, snap);
});

test('itemStatus', () => {
  const items = runItems();
  let run = Q.newRun(items, {});
  run = Q.answerMC(run, items[0], 2);
  run = Q.answerMC(run, items[1], 3);
  assert.strictEqual(Q.itemStatus(run, 'm1'), 'correct');
  assert.strictEqual(Q.itemStatus(run, 'm2'), 'wrong');
  assert.strictEqual(Q.itemStatus(run, 'd1'), 'unanswered');
});

test('runStats counts skipped separately', () => {
  const items = runItems();
  const byId = byIdOf(items);
  let run = Q.newRun(items, {});
  run = Q.answerMC(run, items[0], 2);
  run = Q.answerMC(run, items[1], 3);
  const snap = clone(run);
  const s = Q.runStats(run, byId);
  assert.deepStrictEqual(run, snap);
  assert.strictEqual(s.total, 3);
  assert.strictEqual(s.answered, 2);
  assert.strictEqual(s.right, 1);
  assert.deepStrictEqual(s.skippedIds, ['d1']);
  assert.deepStrictEqual(s.byTopic, { Proteins: { right: 1, total: 1 }, Enzymes: { right: 0, total: 1 } });
});

test('finishRun ignores skipped', () => {
  const items = runItems();
  const byId = byIdOf(items);
  let run = Q.newRun(items, {});
  run = Q.answerMC(run, items[0], 2); // m1 right
  run = Q.answerMC(run, items[1], 3); // m2 wrong
  const snap = clone(run);
  const missed = ['m1', 'd1'];
  const out = Q.finishRun(run, missed, byId);
  assert.deepStrictEqual(run, snap);
  assert.deepStrictEqual(missed, ['m1', 'd1']);
  assert.strictEqual(out.run.finished, true);
  assert.deepStrictEqual(out.missed.sort(), ['d1', 'm2']);
});

test('restoreRun drops unknown ids and clamps', () => {
  const items = runItems();
  let run = Q.newRun(items, {});
  run = Q.answerMC(run, items[0], 2);
  run = Q.goTo(run, 2);
  run = Object.assign({}, run, { order: ['gone', 'm1', 'm2', 'd1'], index: 3 });
  run.answers = Object.assign({}, run.answers, { gone: { kind: 'mc', pick: 0, correct: false } });
  run.optionOrder = Object.assign({}, run.optionOrder, { gone: [0, 1, 2, 3] });
  const snap = clone(run);
  const byId = { m1: items[0], m2: items[1] };
  const r = Q.restoreRun(run, byId);
  assert.deepStrictEqual(run, snap);
  assert.deepStrictEqual(r.order, ['m1', 'm2']);
  assert.strictEqual(r.index, 1);
  assert.deepStrictEqual(Object.keys(r.answers), ['m1']);
  assert.deepStrictEqual(Object.keys(r.optionOrder).sort(), ['m1', 'm2']);
});

test('restoreRun regenerates a bad optionOrder and fills a missing one', () => {
  const items = runItems();
  const run = Q.newRun(items, {});
  run.optionOrder.m1 = [0, 0, 1, 2];
  delete run.optionOrder.m2;
  const snap = clone(run);
  const r = Q.restoreRun(run, byIdOf(items));
  assert.deepStrictEqual(run, snap);
  for (const id of ['m1', 'm2']) assert.deepStrictEqual([...r.optionOrder[id]].sort(), [0, 1, 2, 3]);
  assert.ok(!('d1' in r.optionOrder));
});

test('restoreRun returns null when nothing left or shape invalid', () => {
  const items = runItems();
  const run = Q.newRun(items, {});
  assert.strictEqual(Q.restoreRun(run, {}), null);
  assert.strictEqual(Q.restoreRun(null, byIdOf(items)), null);
  assert.strictEqual(Q.restoreRun(Object.assign({}, run, { order: 'bad' }), byIdOf(items)), null);
  assert.strictEqual(Q.restoreRun(Object.assign({}, run, { order: [1, 2] }), byIdOf(items)), null);
  assert.strictEqual(Q.restoreRun(Object.assign({}, run, { index: 'x' }), byIdOf(items)), null);
  assert.strictEqual(Q.restoreRun(Object.assign({}, run, { answers: null }), byIdOf(items)), null);
  assert.strictEqual(Q.restoreRun(Object.assign({}, run, { optionOrder: [] }), byIdOf(items)), null);
});

test('parseSave tolerates garbage', () => {
  assert.deepStrictEqual(Q.parseSave(null), { rev: 0, run: null, missed: [] });
  assert.deepStrictEqual(Q.parseSave('x'), { rev: 0, run: null, missed: [] });
  assert.deepStrictEqual(Q.parseSave({ rev: 'a' }), { rev: 0, run: null, missed: [] });
  assert.deepStrictEqual(Q.parseSave({ rev: 3, run: { order: 'bad' } }), { rev: 3, run: null, missed: [] });
  assert.deepStrictEqual(Q.parseSave({ rev: 2, missed: [1, 'm1'] }), { rev: 2, run: null, missed: ['m1'] });
  assert.deepStrictEqual(Q.parseSave({ rev: 1, missed: 'no' }).missed, []);
  const run = Q.newRun(runItems(), {});
  assert.strictEqual(Q.parseSave({ rev: 5, run, missed: ['a'] }).run, run);
});

test('makeSave shape', () => {
  const run = Q.newRun(runItems(), {});
  assert.deepStrictEqual(Q.makeSave(4, run, ['a']), { version: 1, rev: 4, run, missed: ['a'] });
});

test('newRun with a fixed rng is deterministic', () => {
  const items = runItems();
  const run = Q.newRun(items, {}, () => 0);
  assert.deepStrictEqual(run.order, ['m2', 'd1', 'm1']);
  assert.deepStrictEqual(run.optionOrder, { m1: [1, 2, 3, 0], m2: [1, 2, 3, 0] });
});

test('newRun settings copy is independent of the caller object', () => {
  const settings = { mode: 'all' };
  const run = Q.newRun(runItems(), settings);
  settings.mode = 'changed';
  assert.deepStrictEqual(run.settings, { mode: 'all' });
  run.settings.extra = 1;
  assert.deepStrictEqual(settings, { mode: 'changed' });
});

test('restoreRun regenerates optionOrder deterministically with a given rng', () => {
  const items = runItems();
  const run = Q.newRun(items, {});
  run.optionOrder.m1 = [9, 9, 9, 9];
  delete run.optionOrder.m2;
  const r = Q.restoreRun(run, byIdOf(items), () => 0);
  assert.deepStrictEqual(r.optionOrder.m1, [1, 2, 3, 0]);
  assert.deepStrictEqual(r.optionOrder.m2, [1, 2, 3, 0]);
});

test('restoreRun dedupes order keeping the first occurrence', () => {
  const items = runItems();
  const run = Q.newRun(items, {});
  const r = Q.restoreRun(Object.assign({}, run, { order: ['m2', 'm1', 'm2', 'd1', 'm1'] }), byIdOf(items));
  assert.deepStrictEqual(r.order, ['m2', 'm1', 'd1']);
});

test('restoreRun drops invalid answers and recomputes correctness', () => {
  const items = runItems();
  const run = Q.newRun(items, {});
  run.answers = {
    m1: { kind: 'mc', pick: 7, correct: true },            // out of range
    m2: { kind: 'mc', pick: 0, correct: false },           // valid; correct is recomputed
    d1: { kind: 'diagram', picks: ['helix', 'sheet'], revealed: false }, // marks missing -> recomputed
  };
  let r = Q.restoreRun(run, byIdOf(items));
  assert.ok(!('m1' in r.answers));
  assert.deepStrictEqual(r.answers.m2, { kind: 'mc', pick: 0, correct: true });
  assert.deepStrictEqual(r.answers.d1, { kind: 'diagram', picks: ['helix', 'sheet'], marks: [true, true], correct: true, revealed: false });

  run.answers = {
    m1: { kind: 'mc', pick: 1.5 },
    m2: { kind: 'diagram', picks: [], revealed: false },    // wrong kind for item
    d1: { kind: 'diagram', picks: ['helix'], revealed: false }, // wrong picks length
  };
  r = Q.restoreRun(run, byIdOf(items));
  assert.deepStrictEqual(r.answers, {});

  run.answers = {
    d1: { kind: 'diagram', picks: ['helix', 'sheet'], revealed: true },
  };
  r = Q.restoreRun(run, byIdOf(items));
  assert.strictEqual(r.answers.d1.correct, false);
  assert.deepStrictEqual(r.answers.d1.marks, [true, true]);
  run.answers = { d1: { kind: 'diagram', picks: ['helix', 3], revealed: false } };
  assert.deepStrictEqual(Q.restoreRun(run, byIdOf(items)).answers, {});
  run.answers = { d1: { kind: 'diagram', picks: ['helix', 'x'], revealed: 'no' } };
  assert.deepStrictEqual(Q.restoreRun(run, byIdOf(items)).answers, {});
});

test('answerMC ignores picks that are not integers 0-3', () => {
  const items = runItems();
  const run = Q.newRun(items, {});
  for (const bad of [-1, 4, 1.5, '2', null, undefined, NaN]) assert.strictEqual(Q.answerMC(run, items[0], bad), run);
});
