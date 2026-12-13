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

  function updateMissed(missed, results) {
    const s = new Set(missed);
    for (const r of results) r.correct ? s.delete(r.id) : s.add(r.id);
    return [...s];
  }

  // ---- run state (pure: inputs are never mutated) ----
  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const isPerm4 = a => Array.isArray(a) && a.length === 4 && [0, 1, 2, 3].every(n => a.includes(n));

  function newRun(items, settings, rng) {
    const ids = items.map(i => i.id);
    const order = settings && settings.shuffle === false ? ids : shuffle(ids, rng);
    const optionOrder = {};
    for (const it of items) if (it.kind === 'mc') optionOrder[it.id] = shuffle([0, 1, 2, 3], rng);
    return { order, index: 0, answers: {}, optionOrder, settings: Object.assign({}, settings), finished: false };
  }

  function withAnswer(run, id, ans) {
    return Object.assign({}, run, { answers: Object.assign({}, run.answers, { [id]: ans }) });
  }

  function answerMC(run, item, pick) {
    if (run.answers[item.id]) return run;
    if (!Number.isInteger(pick) || pick < 0 || pick > 3) return run;
    return withAnswer(run, item.id, { kind: 'mc', pick, correct: pick === item.answer });
  }

  function answerDiagram(run, item, picks, revealed) {
    if (run.answers[item.id]) return run;
    const p = picks.slice();
    const marks = gradeDiagram(item, p);
    return withAnswer(run, item.id, { kind: 'diagram', picks: p, marks, correct: !revealed && marks.every(Boolean), revealed: !!revealed });
  }

  function goTo(run, i) {
    const max = Math.max(0, run.order.length - 1);
    return Object.assign({}, run, { index: Math.min(max, Math.max(0, i)) });
  }

  function itemStatus(run, id) {
    const a = run.answers[id];
    return !a ? 'unanswered' : a.correct ? 'correct' : 'wrong';
  }

  function answeredResults(run, byId) {
    const out = [];
    for (const id of run.order) {
      const a = run.answers[id];
      if (a && byId[id]) out.push({ id, topic: byId[id].topic, correct: !!a.correct });
    }
    return out;
  }

  function runStats(run, byId) {
    const results = answeredResults(run, byId);
    return {
      total: run.order.length,
      answered: results.length,
      right: results.filter(r => r.correct).length,
      skippedIds: run.order.filter(id => !run.answers[id]),
      byTopic: summarize(results),
    };
  }

  // Only answered items touch the missed list; skipped items leave it alone.
  function finishRun(run, missed, byId) {
    return {
      run: Object.assign({}, run, { finished: true }),
      missed: updateMissed(missed, answeredResults(run, byId)),
    };
  }

  // Validates one saved answer against its item; returns a rebuilt answer (correctness
  // recomputed from the item) or null if the shape is invalid.
  function restoreAnswer(item, a) {
    if (!isObj(a)) return null;
    if (item.kind === 'mc') {
      if (a.kind !== 'mc' || !Number.isInteger(a.pick) || a.pick < 0 || a.pick > 3) return null;
      return { kind: 'mc', pick: a.pick, correct: gradeMC(item, a.pick) };
    }
    if (item.kind === 'diagram') {
      if (a.kind !== 'diagram' || typeof a.revealed !== 'boolean') return null;
      if (!Array.isArray(a.picks) || a.picks.length !== item.blanks.length || !a.picks.every(p => typeof p === 'string')) return null;
      const picks = a.picks.slice();
      const marks = gradeDiagram(item, picks);
      return { kind: 'diagram', picks, marks, correct: !a.revealed && marks.every(Boolean), revealed: a.revealed };
    }
    return null;
  }

  // Returns null for an invalid shape or when no known ids remain. An optionOrder entry for a
  // surviving MC item that is missing or not a permutation of [0,1,2,3] is regenerated (shuffled
  // fresh); entries for non-MC ids are dropped.
  function restoreRun(run, byId, rng) {
    if (!isObj(run) || !Array.isArray(run.order) || !run.order.every(x => typeof x === 'string')) return null;
    if (typeof run.index !== 'number' || !isObj(run.answers) || !isObj(run.optionOrder)) return null;
    const seen = new Set();
    const order = run.order.filter(id => {
      if (!Object.prototype.hasOwnProperty.call(byId, id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (!order.length) return null;
    const answers = {};
    const optionOrder = {};
    for (const id of order) {
      const ans = restoreAnswer(byId[id], run.answers[id]);
      if (ans) answers[id] = ans;
      if (byId[id].kind === 'mc') {
        optionOrder[id] = isPerm4(run.optionOrder[id]) ? run.optionOrder[id].slice() : shuffle([0, 1, 2, 3], rng);
      }
    }
    const idx = Number.isFinite(run.index) ? Math.floor(run.index) : 0;
    return Object.assign({}, run, {
      order, answers, optionOrder,
      index: Math.min(order.length - 1, Math.max(0, idx)),
      settings: isObj(run.settings) ? run.settings : {},
      finished: run.finished === true,
    });
  }

  function parseSave(obj) {
    const out = { rev: 0, run: null, missed: [] };
    if (!isObj(obj)) return out;
    if (Number.isInteger(obj.rev) && obj.rev >= 0) out.rev = obj.rev;
    if (isObj(obj.run) && Array.isArray(obj.run.order)) out.run = obj.run;
    if (Array.isArray(obj.missed)) out.missed = obj.missed.filter(x => typeof x === 'string');
    return out;
  }

  function makeSave(rev, run, missed) {
    return { version: 1, rev, run, missed };
  }

  const api = { filterItems, shuffle, gradeMC, gradeDiagram, summarize, updateMissed,
    newRun, answerMC, answerDiagram, goTo, itemStatus, runStats, finishRun, restoreRun, parseSave, makeSave };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuizCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
