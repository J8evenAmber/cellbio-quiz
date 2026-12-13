// DOM UI. Logic lives in quiz-core.js; content in data/*.js; progress lives on disk via server.py.
(function () {
  const Q = window.QuizCore;
  const QUIZ = { mc: window.QUIZ_MC, diagrams: window.QUIZ_DIAGRAMS };
  const TOPICS = window.QUIZ_TOPICS;
  const DX = window.QUIZ_DIAGRAM_EXPLAIN || {};
  const ALL = { topics: TOPICS, kinds: ['mc', 'diagram'] };
  const BY_ID = Object.fromEntries(Q.filterItems(QUIZ, ALL).map(i => [i.id, i]));
  const app = document.getElementById('app');
  const $banner = document.getElementById('banner');
  const $progressFill = document.getElementById('progress-fill');
  const $progressLabel = document.getElementById('progress-label');
  const NO_SERVER = "Progress can't be saved — start the quiz with start.sh (or start.command / start.bat).";
  const saveError = status => `Progress couldn't be saved (server error ${status}). Your answers are still here — try Save & exit again.`;
  const readError = detail => `Your saved progress couldn't be read (${detail}). Saving is paused so it isn't overwritten.`;
  const SAVE_FAIL = "Couldn't save — your answers are still here. Try Save & exit again, or keep going.";
  const STALE = 'Newer progress was saved in another window. Reload to continue.';

  let settings = { topics: TOPICS.slice(), kinds: ['mc', 'diagram'], shuffle: true };
  let rev = 0, missed = [], saved = null; // saved: the run as loaded from disk (null if none usable)
  let run = null;                         // the live run while on the quiz or results screen
  let canSave = true, blocked = false;
  let pendingSnap = null, waiters = [], pumping = false; // save queue: at most one PUT in flight, one waiting
  const drafts = {};                      // unlocked diagram picks, in memory only
  const labelOrder = {};                  // shuffled dropdown labels per diagram, in memory only
  let zoom = false, slideLabels = false, keyHandler = null;

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(k));
    return n;
  }

  // ---------- banner + saving ----------
  function banner(text, withReload) {
    $banner.replaceChildren(text, withReload ? el('button', { onclick: () => location.reload() }, 'Reload') : '');
    $banner.hidden = !text;
  }

  // Resolves true only when the server answered 200 for this snapshot.
  async function putOnce(snap) {
    if (!canSave) return false;
    try {
      const res = await fetch('/api/progress', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Q.makeSave(rev, snap.run, snap.missed)) });
      if (res.status === 200) { rev = (await res.json()).rev; banner(''); return true; }
      else if (res.status === 409) { canSave = false; blockInput(); banner(STALE, true); }
      else banner(saveError(res.status));
    } catch (e) { banner(NO_SERVER); }
    return false;
  }
  // After a 409 nothing more can be saved, so stop all quiz input; only the banner's Reload works.
  function blockInput() { keyHandler = null; blocked = true; app.inert = true; app.classList.add('blocked'); }
  // Serialized and coalesced: at most one PUT in flight, and a newer persist() replaces the waiting
  // snapshot instead of stacking. The body is snapshotted here from `saved` (the run to keep on
  // disk, not the live screen state) and `missed`; only `rev` is read when the PUT runs. The
  // returned promise resolves (true if written, false if not) once this snapshot, or a newer one
  // that includes it, was attempted.
  function persist() {
    pendingSnap = { run: saved, missed: missed.slice() };
    const done = new Promise(res => waiters.push(res));
    if (!pumping) pump();
    return done;
  }
  async function pump() {
    pumping = true;
    while (pendingSnap) {
      const snap = pendingSnap, ws = waiters;
      pendingSnap = null; waiters = [];
      const ok = await putOnce(snap);
      ws.forEach(r => r(ok));
    }
    pumping = false;
  }

  async function load() {
    try {
      const res = await fetch('/api/progress', { cache: 'no-store' });
      if (!res.ok) { canSave = false; banner(readError('server error ' + res.status)); home(); return; }
      let body;
      try { body = await res.json(); } catch (e) { canSave = false; banner(readError('unexpected response from the server')); home(); return; }
      const s = Q.parseSave(body);
      rev = s.rev; missed = s.missed; saved = Q.restoreRun(s.run, BY_ID);
    } catch (e) { canSave = false; banner(NO_SERVER); }
    home();
  }

  function setBar(done, total, label) {
    $progressFill.style.width = total ? (100 * done / total) + '%' : '0';
    $progressLabel.textContent = label || '';
  }

  // ---------- Home ----------
  function home(msg) {
    keyHandler = null; run = null; setBar(0, 0);
    const known = missed.filter(id => BY_ID[id]);
    const counts = {};
    for (const t of TOPICS) counts[t] = Q.filterItems(QUIZ, { topics: [t], kinds: ['mc', 'diagram'] }).length;
    const warn = el('div', { class: 'warn' }, msg || '');
    const topicBoxes = TOPICS.map(t => el('label', {},
      el('input', { type: 'checkbox', checked: settings.topics.includes(t), onchange: e => {
        settings.topics = e.target.checked ? [...settings.topics, t] : settings.topics.filter(x => x !== t);
      } }), t, el('span', { class: 'count' }, String(counts[t]))));
    const kindBox = (k, label) => el('label', {}, el('input', { type: 'checkbox', checked: settings.kinds.includes(k), onchange: e => {
      settings.kinds = e.target.checked ? [...settings.kinds, k] : settings.kinds.filter(x => x !== k);
    } }), label);
    const setAll = on => { settings.topics = on ? TOPICS.slice() : []; home(); };
    const unfinished = saved && !saved.finished;
    const resumeBtn = unfinished ? el('button', { class: 'primary', onclick: () => { run = saved; show(); } },
      `Resume (question ${saved.index + 1} of ${saved.order.length}, ${Q.runStats(saved, BY_ID).answered} answered)`) : null;
    const lastBtn = saved && saved.finished ? el('button', { onclick: () => { run = saved; results(); } }, 'View last results') : null;

    app.replaceChildren(el('div', { class: 'card' },
      el('h1', {}, 'Cell Biology Final: Practice Quiz'),
      el('p', { class: 'muted' }, `${QUIZ.mc.length} multiple-choice questions and ${QUIZ.diagrams.length} labeling diagrams from the B2020 summary slides. Every answer shows its source slide.`),
      resumeBtn || lastBtn ? el('div', { class: 'row resume' }, resumeBtn, lastBtn) : null,
      el('div', { class: 'row spread' }, el('h2', {}, 'Topics'),
        el('div', {}, el('button', { class: 'link', onclick: () => setAll(true) }, 'All'), el('button', { class: 'link', onclick: () => setAll(false) }, 'None'))),
      el('div', { class: 'topics' }, topicBoxes),
      el('h2', {}, 'Question types'),
      el('div', { class: 'opts' }, kindBox('mc', 'Multiple choice'), kindBox('diagram', 'Label the diagram'),
        el('label', {}, el('input', { type: 'checkbox', checked: settings.shuffle, onchange: e => { settings.shuffle = e.target.checked; } }), 'Shuffle order')),
      warn,
      el('div', { class: 'row' },
        el('button', { class: resumeBtn ? '' : 'primary', onclick: () => start(null, warn) }, 'Start'),
        known.length ? el('button', { onclick: () => start(known, warn) }, `Retry missed (${known.length})`) : null,
        missed.length ? el('button', { class: 'link', onclick: () => { missed = []; persist(); home(); } }, 'Clear missed list') : null),
      el('p', { class: 'muted' }, 'Keyboard: ', el('kbd', {}, '1'), '–', el('kbd', {}, '4'), ' answer, ', el('kbd', {}, '←'), ' ', el('kbd', {}, '→'), ' navigate, ', el('kbd', {}, 'Enter'), ' next.')));
  }

  // A new run starts with clean in-memory UI state (Resume within the page session keeps it).
  function resetRunUi() {
    for (const k of Object.keys(drafts)) delete drafts[k];
    for (const k of Object.keys(labelOrder)) delete labelOrder[k];
  }

  function start(onlyIds, warn) {
    const opts = onlyIds ? Object.assign({ onlyIds }, ALL) : settings;
    const items = Q.filterItems(QUIZ, opts);
    if (!items.length) { warn.textContent = 'No questions match. Pick at least one topic and one question type.'; return; }
    if (saved && !saved.finished && !confirm('Replace your unfinished run?')) return;
    resetRunUi();
    setRun(Q.newRun(items, { topics: opts.topics.slice(), kinds: opts.kinds.slice(), shuffle: settings.shuffle }));
    show();
  }

  // ---------- Quiz ----------
  const curItem = () => BY_ID[run.order[run.index]];
  const setRun = r => { run = saved = r; };
  const go = i => { setRun(Q.goTo(run, i)); persist(); show(); };
  function next() { if (run.index >= run.order.length - 1) confirmEnd(); else go(run.index + 1); }
  function confirmEnd() {
    const n = Q.runStats(run, BY_ID).skippedIds.length;
    if (n && !confirm(`End this run? ${n} ${n === 1 ? 'question is' : 'questions are'} unanswered.`)) return;
    end();
  }
  function end() {
    const f = Q.finishRun(run, missed, BY_ID);
    setRun(f.run); missed = f.missed; persist(); results();
  }
  // Only go home once the save really succeeded. After a 409 input is blocked and the banner says
  // why; after any other failed save stay on the question so the answers are not lost. If saving was
  // already paused at load (read error / no server), a retry can never succeed and the persistent
  // banner says nothing is saved, so leave as before.
  function exit() {
    if (!canSave && !blocked) { home(); return; }
    document.querySelectorAll('.save-fail').forEach(n => n.remove());
    const idx = run.index;
    persist().then(ok => {
      if (ok) home();
      else if (!blocked && run && run.index === idx && app.querySelector('#nav')) { // still on the same question
        const actions = [...app.querySelectorAll('.actions')].pop(); // the card's own row, not a diagram's
        if (actions) actions.before(el('p', { class: 'warn save-fail', role: 'alert' }, SAVE_FAIL));
      }
    });
  }
  function lock(newRun) { setRun(newRun); persist(); show(); }

  function navigator() {
    return el('div', { id: 'nav', class: 'nav', role: 'navigation', 'aria-label': 'Questions' }, run.order.map((id, i) =>
      el('button', { class: 'sq ' + Q.itemStatus(run, id) + (i === run.index ? ' cur' : ''), title: `Question ${i + 1}`,
        'aria-label': `Question ${i + 1}, ${Q.itemStatus(run, id)}`, onclick: () => go(i) }, String(i + 1))));
  }

  function show() {
    const item = curItem();
    const st = Q.runStats(run, BY_ID);
    setBar(st.answered, st.total, `${run.index + 1} / ${st.total}`);
    const meta = el('div', { class: 'meta' }, el('span', { class: 'chip' }, item.topic),
      el('span', { class: 'muted' }, `Slide ${item.slide}`));
    const actions = el('div', { class: 'actions' },
      el('button', { class: 'link', onclick: confirmEnd }, 'End & see results'),
      el('span', { style: 'flex:1' }),
      el('button', { onclick: exit }, 'Save & exit'),
      el('button', { disabled: run.index === 0, onclick: () => go(run.index - 1) }, '← Previous'),
      el('button', { class: 'primary', onclick: next }, 'Next →'));
    const body = item.kind === 'mc' ? mcBody(item) : diagramBody(item);
    app.replaceChildren(el('div', { class: 'card' }, navigator(), meta, body, actions));
    keyHandler = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const tag = e.target.tagName;
      if (tag === 'SELECT' || tag === 'INPUT') return;
      const locked = !!run.answers[item.id];
      if (item.kind === 'mc' && !locked && e.key >= '1' && e.key <= '4') pickMC(item, +e.key - 1);
      else if (e.key === 'ArrowLeft' && run.index > 0) go(run.index - 1);
      else if (e.key === 'ArrowRight' && run.index < run.order.length - 1) go(run.index + 1);
      else if (e.key === 'Enter' && locked && !(e.target.closest && e.target.closest('button'))) { e.preventDefault(); next(); }
    };
  }

  // ---------- MC ----------
  function pickMC(item, displayIdx) {
    if (run.answers[item.id]) return;
    lock(Q.answerMC(run, item, run.optionOrder[item.id][displayIdx]));
  }

  function mcBody(item) {
    const ans = run.answers[item.id];
    const order = run.optionOrder[item.id];
    const btns = order.map((orig, j) => el('button', {
      class: 'choice' + (ans && orig === item.answer ? ' correct' : '') + (ans && orig === ans.pick && !ans.correct ? ' wrong' : ''),
      disabled: !!ans, onclick: () => pickMC(item, j) },
      el('span', { class: 'key' }, String(j + 1)), el('span', {}, item.options[orig])));
    let fb = null;
    if (ans) {
      const why = !ans.correct && item.whyWrong && item.whyWrong[ans.pick];
      fb = el('div', { class: 'feedback ' + (ans.correct ? 'good' : 'bad') },
        el('strong', {}, ans.correct ? 'Correct.' : 'Not quite.'),
        !ans.correct ? el('p', { class: 'whywrong' }, `Why not “${item.options[ans.pick]}”${why ? ': ' + why : ''}`) : null,
        el('p', { class: 'explain' }, `${item.options[item.answer]} — ${item.explain}`, el('span', { class: 'muted' }, ` (slide ${item.slide})`)));
    }
    return el('div', {}, el('p', { class: 'qtext' }, item.q), el('div', { class: 'choices' }, btns), fb);
  }

  // ---------- Diagram ----------
  function diagramBody(item) {
    const ans = run.answers[item.id];
    const ex = l => (DX[item.id] || {})[l] || '';
    const labels = labelOrder[item.id] || (labelOrder[item.id] = Q.shuffle(item.blanks.map(b => b.answer)));
    const draft = drafts[item.id] || (drafts[item.id] = item.blanks.map(() => ''));
    const figure = el('div', { class: 'figure' + (zoom ? ' zoom' : '') + (slideLabels ? ' reveal' : '') }, el('img', { src: item.img, alt: item.title }));
    const rows = [];
    item.blanks.forEach((b, i) => {
      const mark = ans ? (ans.marks[i] ? 'correct' : 'wrong') : '';
      const mask = el('div', { class: 'mask ' + mark, style: `left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%`,
        title: `Blank ${i + 1}`, onclick: () => rows[i].sel.focus() }, el('span', {}, String(i + 1)));
      const sel = el('select', { 'aria-label': `Blank ${i + 1}`, disabled: !!ans,
        onchange: e => { draft[i] = e.target.value; },
        onfocus: () => mask.classList.add('hl'), onblur: () => mask.classList.remove('hl') },
        el('option', { value: '' }, '— choose —'), labels.map(l => el('option', { value: l }, l)));
      sel.value = ans ? ans.picks[i] : draft[i];
      let why = null;
      if (ans) {
        const pick = ans.picks[i];
        why = ans.marks[i]
          ? el('div', { class: 'why muted' }, `${b.answer} — ${ex(b.answer)}`)
          : el('div', { class: 'why bad' },
            el('div', {}, pick ? `You chose ${pick}${ex(pick) ? ': ' + ex(pick) : ''}` : 'Left blank'),
            el('div', {}, `Correct: ${b.answer} — ${ex(b.answer)}`));
      }
      rows.push({ sel, row: el('div', { class: 'blank ' + mark }, el('span', { class: 'num' }, String(i + 1)), sel, why) });
      figure.append(mask);
    });
    const picks = () => rows.map(r => r.sel.value);
    const zoomBtn = el('button', { onclick: () => { zoom = !zoom; figure.classList.toggle('zoom', zoom); zoomBtn.textContent = zoom ? 'Fit' : 'Zoom'; } }, zoom ? 'Fit' : 'Zoom');
    const slideBtn = el('button', { onclick: () => { slideLabels = !slideLabels; figure.classList.toggle('reveal', slideLabels); slideBtn.textContent = slideLabels ? 'Hide slide labels' : 'Show slide labels'; } }, slideLabels ? 'Hide slide labels' : 'Show slide labels');
    const right = ans ? ans.marks.filter(Boolean).length : 0;
    const status = el('div', { class: 'muted' }, ans ? `${right} / ${ans.marks.length} correct` + (ans.revealed ? ' (answers revealed)' : right === ans.marks.length ? '. Nice!' : '') : '');
    return el('div', {}, el('p', { class: 'qtext' }, `Label the diagram: ${item.title}`),
      el('div', { class: 'diagram-layout' },
        el('div', {}, el('div', { class: 'figure-wrap' }, figure), el('div', { class: 'row', style: 'margin-top:8px' }, zoomBtn, slideBtn)),
        el('div', {}, el('div', { class: 'blanks' }, rows.map(r => r.row)), el('div', { style: 'margin-top:12px' }, status),
          ans ? null : el('div', { class: 'actions' },
            el('button', { onclick: () => lock(Q.answerDiagram(run, item, picks(), true)) }, 'Reveal answers'),
            el('button', { onclick: () => {
              if (picks().every(v => !v) && !confirm('Check with every blank empty? This locks the diagram as wrong.')) return;
              lock(Q.answerDiagram(run, item, picks(), false));
            } }, 'Check')))));
  }

  // ---------- Results ----------
  function results() {
    keyHandler = null; setBar(0, 0);
    const st = Q.runStats(run, BY_ID);
    const wrong = run.order.filter(id => run.answers[id] && !run.answers[id].correct);
    const pct = st.answered ? Math.round(100 * st.right / st.answered) : 0;
    const title = id => BY_ID[id].q || `Label the diagram: ${BY_ID[id].title}`;
    app.replaceChildren(
      el('div', { class: 'card' }, el('h1', {}, 'Results'),
        el('div', { class: 'score' }, st.answered ? `${st.right} / ${st.answered} (${pct}%)` : 'No questions answered'),
        el('p', { class: 'muted' }, 'Diagrams count as correct only when every blank is right on the first check.'),
        st.skippedIds.length ? el('p', {}, `Skipped: ${st.skippedIds.length}`) : null,
        st.skippedIds.length ? el('ul', { class: 'missed' }, st.skippedIds.map(id => el('li', {}, title(id), el('span', { class: 'muted' }, ` (slide ${BY_ID[id].slide})`)))) : null,
        el('div', { class: 'row' },
          wrong.length ? el('button', { class: 'primary', onclick: () => start(wrong, el('div')) }, `Retry these ${wrong.length} missed`) : null,
          el('button', { onclick: () => home() }, 'Back to topics'))),
      Object.keys(st.byTopic).length ? el('div', { class: 'card' }, el('h2', {}, 'By topic'), el('div', { class: 'bars' },
        TOPICS.filter(t => st.byTopic[t]).map(t => el('div', { class: 'bar-row' }, el('span', {}, t),
          el('div', { class: 'bar' }, el('div', { style: `width:${100 * st.byTopic[t].right / st.byTopic[t].total}%` })),
          el('span', { class: 'muted' }, `${st.byTopic[t].right}/${st.byTopic[t].total}`))))) : null,
      wrong.length ? el('div', { class: 'card' }, el('h2', {}, 'Review these slides'),
        el('ul', { class: 'missed' }, wrong.map(id => el('li', {}, title(id), el('span', { class: 'muted' }, ` (slide ${BY_ID[id].slide})`))))) : null);
  }

  document.addEventListener('keydown', e => { if (keyHandler && !blocked) keyHandler(e); });
  load();
})();
