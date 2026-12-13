// Pure quiz logic: no DOM. Works in the browser (window.QuizCore) and in Node (require).
(function (root) {
  function filterItems(quiz, opts) {
    const topics = new Set(opts.topics || []);
    const kinds = new Set(opts.kinds || []);
    const only = opts.onlyIds ? new Set(opts.onlyIds) : null;
    const items = [];
    if (kinds.has('mc')) for (const m of quiz.mc || []) items.push(Object.assign({ kind: 'mc' }, m));
    if (kinds.has('diagram')) for (const d of quiz.diagrams || []) items.push(Object.assign({ kind: 'diagram' }, d));
    return items.filter(i => topics.has(i.topic) && (!only || only.has(i.id)));
  }

  function shuffle(arr, rng) {
    rng = rng || Math.random;
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Returns new {options, answer} with options shuffled and answer re-pointed at the same text.
  function shuffleOptions(item, rng) {
    const order = shuffle(item.options.map((_, i) => i), rng);
    return { options: order.map(i => item.options[i]), answer: order.indexOf(item.answer) };
  }

  function gradeMC(item, choiceIdx) {
    return choiceIdx === item.answer;
  }

  function gradeDiagram(item, picks) {
    return item.blanks.map((b, i) => picks[i] === b.answer);
  }

  function summarize(results) {
    const out = {};
    for (const r of results) {
      const t = out[r.topic] || (out[r.topic] = { right: 0, total: 0 });
      t.total++;
      if (r.correct) t.right++;
    }
    return out;
  }

  function loadProgress(str) {
    try {
      const p = JSON.parse(str);
      if (p && Array.isArray(p.missed)) return { missed: p.missed.filter(x => typeof x === 'string') };
    } catch (e) { /* fall through */ }
    return { missed: [] };
  }

  function updateMissed(missed, results) {
    const s = new Set(missed);
    for (const r of results) r.correct ? s.delete(r.id) : s.add(r.id);
    return [...s];
  }

  const api = { filterItems, shuffle, shuffleOptions, gradeMC, gradeDiagram, summarize, loadProgress, updateMissed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuizCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
