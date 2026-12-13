const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ['data/questions.js', 'data/diagrams.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
}
const { QUIZ_TOPICS: TOPICS, QUIZ_MC: MC, QUIZ_DIAGRAMS: DG } = ctx.window;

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
