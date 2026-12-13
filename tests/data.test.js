const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ['data/questions.js', 'data/diagrams.js', 'data/diagram_explain.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
}
const { QUIZ_TOPICS: TOPICS, QUIZ_MC: MC, QUIZ_DIAGRAMS: DG, QUIZ_DIAGRAM_EXPLAIN: DX } = ctx.window;

test('topics list exists', () => {
  assert.ok(Array.isArray(TOPICS) && TOPICS.length >= 10);
});

test('MC items are well formed', () => {
  const ids = new Set();
  for (const m of MC) {
    assert.ok(!ids.has(m.id), 'duplicate id ' + m.id); ids.add(m.id);
    assert.ok(TOPICS.includes(m.topic), m.id + ' bad topic ' + m.topic);
    assert.strictEqual(m.options.length, 4, m.id + ' needs 4 options');
    assert.strictEqual(new Set(m.options).size, 4, m.id + ' duplicate options');
    assert.ok(Number.isInteger(m.answer) && m.answer >= 0 && m.answer <= 3, m.id + ' answer');
    assert.ok(m.slide >= 1 && m.slide <= 172, m.id + ' slide');
    assert.ok(m.q && m.explain, m.id + ' text');
  }
});

test('MC count and topic coverage', () => {
  assert.ok(MC.length >= 55, 'only ' + MC.length);
  for (const t of TOPICS) assert.ok(MC.some(m => m.topic === t), 'no MC for ' + t);
});

test('diagrams are well formed', () => {
  assert.ok(DG.length >= 10);
  const ids = new Set(MC.map(m => m.id));
  for (const d of DG) {
    assert.ok(!ids.has(d.id), 'duplicate id ' + d.id); ids.add(d.id);
    assert.ok(TOPICS.includes(d.topic), d.id + ' bad topic');
    assert.ok(fs.existsSync(path.join(root, d.img)), d.id + ' missing image');
    const answers = d.blanks.map(b => b.answer);
    assert.strictEqual(new Set(answers).size, answers.length, d.id + ' duplicate answers');
    for (const b of d.blanks) {
      for (const k of ['x', 'y', 'w', 'h']) assert.ok(b[k] >= -1 && b[k] <= 101, `${d.id} ${b.answer} ${k}=${b[k]}`);
      assert.ok(b.x + b.w <= 101 && b.y + b.h <= 101, d.id + ' box out of image ' + b.answer);
    }
  }
});

test('MC explanations are complete', () => {
  const sentences = s => (s.match(/[.!?](\s|$)/g) || []).length;
  for (const m of MC) {
    assert.ok(typeof m.explain === 'string' && m.explain.length >= 80, m.id + ' explain too short');
    assert.ok(sentences(m.explain) >= 2, m.id + ' explain needs >= 2 sentences');
    assert.ok(sentences(m.explain) <= 3, m.id + ' explain needs <= 3 sentences');
    assert.ok(Array.isArray(m.whyWrong) && m.whyWrong.length === 4, m.id + ' whyWrong length');
    assert.strictEqual(m.whyWrong[m.answer], null, m.id + ' whyWrong[answer] must be null');
    m.whyWrong.forEach((w, i) => {
      if (i === m.answer) return;
      assert.ok(typeof w === 'string' && w.trim(), m.id + ' whyWrong[' + i + '] empty');
      assert.ok(w.trim().split(/\s+/).length <= 25, m.id + ' whyWrong[' + i + '] > 25 words');
    });
  }
});

test('every diagram label has an explanation', () => {
  assert.ok(DX, 'QUIZ_DIAGRAM_EXPLAIN missing');
  for (const d of DG) {
    const ex = DX[d.id];
    assert.ok(ex, 'no explanations for ' + d.id);
    const labels = d.blanks.map(b => b.answer);
    for (const l of labels) {
      const t = ex[l];
      assert.ok(typeof t === 'string' && t.trim(), d.id + ' missing ' + l);
      const sentences = t.split(/(?<=[.!?])\s+/).filter(Boolean);
      assert.ok(sentences.length >= 1 && sentences.length <= 2, d.id + '/' + l + ' sentences: ' + sentences.length);
      assert.ok(t.trim().split(/\s+/).length <= 45, d.id + '/' + l + ' too long');
    }
    for (const k of Object.keys(ex)) assert.ok(labels.includes(k), d.id + ' extra key ' + k);
  }
  for (const k of Object.keys(DX)) assert.ok(DG.some(d => d.id === k), 'extra diagram ' + k);
});
