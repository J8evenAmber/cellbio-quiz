// DOM UI. Logic lives in quiz-core.js; content in data/*.js.
(function () {
  const Q = window.QuizCore;
  const QUIZ = { mc: window.QUIZ_MC, diagrams: window.QUIZ_DIAGRAMS };
  const TOPICS = window.QUIZ_TOPICS;
  const STORE = 'cellbio-quiz-v1';
  const app = document.getElementById('app');
  const $progressFill = document.getElementById('progress-fill');
  const $progressLabel = document.getElementById('progress-label');

  let settings = { topics: TOPICS.slice(), kinds: ['mc', 'diagram'], shuffle: true };
  let run = null; // { items, i, results, answered }

  function progress() {
    let raw = null;
    try { raw = localStorage.getItem(STORE); } catch (e) { /* storage blocked */ }
    return Q.loadProgress(raw);
  }
  function saveProgress(p) {
    try { localStorage.setItem(STORE, JSON.stringify(p)); } catch (e) { /* ignore */ }
  }

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : document.createTextNode(k));
    return n;
  }

  function setBar(done, total) {
    $progressFill.style.width = total ? (100 * done / total) + '%' : '0';
    $progressLabel.textContent = total ? `${Math.min(done + 1, total)} / ${total}` : '';
  }

  // ---------- Home ----------
  function home(msg) {
    run = null; keyHandler = null; setBar(0, 0);
    const missed = progress().missed;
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

    app.replaceChildren(el('div', { class: 'card' },
      el('h1', {}, 'Cell Biology Final: Practice Quiz'),
      el('p', { class: 'muted' }, `${QUIZ.mc.length} multiple-choice questions and ${QUIZ.diagrams.length} labeling diagrams from the B2020 summary slides. Every answer shows its source slide.`),
      el('div', { class: 'row spread' }, el('h2', {}, 'Topics'),
        el('div', {}, el('button', { class: 'link', onclick: () => setAll(true) }, 'All'), el('button', { class: 'link', onclick: () => setAll(false) }, 'None'))),
      el('div', { class: 'topics' }, topicBoxes),
      el('h2', {}, 'Question types'),
      el('div', { class: 'opts' }, kindBox('mc', 'Multiple choice'), kindBox('diagram', 'Label the diagram'),
        el('label', {}, el('input', { type: 'checkbox', checked: settings.shuffle, onchange: e => { settings.shuffle = e.target.checked; } }), 'Shuffle order')),
      warn,
      el('div', { class: 'row' },
        el('button', { class: 'primary', onclick: () => start(null, warn) }, 'Start'),
        missed.length ? el('button', { onclick: () => start(missed, warn) }, `Retry missed (${missed.length})`) : null,
        missed.length ? el('button', { class: 'link', onclick: () => { saveProgress({ missed: [] }); home(); } }, 'Clear missed list') : null),
      el('p', { class: 'muted' }, 'Keyboard: ', el('kbd', {}, '1'), '–', el('kbd', {}, '4'), ' answer, ', el('kbd', {}, 'Enter'), ' next.')));
  }

  function start(onlyIds, warn) {
    const opts = onlyIds ? { topics: TOPICS, kinds: ['mc', 'diagram'], onlyIds } : settings;
    let items = Q.filterItems(QUIZ, opts);
    if (!items.length) { warn.textContent = 'No questions match. Pick at least one topic and one question type.'; return; }
    if (settings.shuffle) items = Q.shuffle(items);
    run = { items, i: 0, results: [] };
    show();
  }

  // ---------- Question ----------
  function show() {
    if (run.i >= run.items.length) return results();
    setBar(run.i, run.items.length);
    const item = run.items[run.i];
    const meta = el('div', { class: 'meta' }, el('span', { class: 'chip' }, item.topic),
      el('span', { class: 'muted' }, `Slide ${item.slide}`),
      el('span', { style: 'flex:1' }), el('button', { class: 'link', onclick: results }, 'End & see results'));
    app.replaceChildren(item.kind === 'mc' ? mcCard(item, meta) : diagramCard(item, meta));
  }

  function record(item, correct) {
    run.results.push({ id: item.id, topic: item.topic, correct, title: item.q || item.title, slide: item.slide });
    const p = progress();
    saveProgress({ missed: Q.updateMissed(p.missed, [{ id: item.id, correct }]) });
  }

  function next() { run.i++; show(); }

  function mcCard(item, meta) {
    const { options, answer } = Q.shuffleOptions(item);
    let done = false;
    const fb = el('div');
    const nextBtn = el('button', { class: 'primary', disabled: true, onclick: next }, 'Next →');
    const btns = options.map((o, i) => el('button', { class: 'choice', onclick: () => pick(i) }, el('span', { class: 'key' }, String(i + 1)), el('span', {}, o)));
    function pick(i) {
      if (done) return; done = true;
      const ok = i === answer;
      btns.forEach((b, j) => { b.disabled = true; if (j === answer) b.classList.add('correct'); else if (j === i) b.classList.add('wrong'); });
      fb.replaceWith(el('div', { class: 'feedback ' + (ok ? 'good' : 'bad') },
        el('strong', {}, ok ? 'Correct. ' : 'Not quite. '), item.explain, el('span', { class: 'muted' }, ` (slide ${item.slide})`)));
      nextBtn.disabled = false; nextBtn.focus();
      record(item, ok);
    }
    keyHandler = e => {
      if (!done && e.key >= '1' && e.key <= '4') pick(+e.key - 1);
      else if (done && e.key === 'Enter') { e.preventDefault(); next(); }
    };
    return el('div', { class: 'card' }, meta, el('p', { class: 'qtext' }, item.q), el('div', { class: 'choices' }, btns), fb,
      el('div', { class: 'actions' }, nextBtn));
  }

  function diagramCard(item, meta) {
    const labels = Q.shuffle(item.blanks.map(b => b.answer));
    let checked = false, recorded = false;
    const figure = el('div', { class: 'figure' }, el('img', { src: item.img, alt: item.title }));
    const rows = [], masks = [];
    item.blanks.forEach((b, i) => {
      const mask = el('div', { class: 'mask', style: `left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%`,
        title: `Blank ${i + 1}`, onclick: () => rows[i].sel.focus() }, el('span', {}, String(i + 1)));
      const sel = el('select', { 'aria-label': `Blank ${i + 1}`, onchange: () => clearMark(i),
        onfocus: () => mask.classList.add('hl'), onblur: () => mask.classList.remove('hl') },
        el('option', { value: '' }, '— choose —'), labels.map(l => el('option', { value: l }, l)));
      const fix = el('div', { class: 'fix' });
      const row = el('div', { class: 'blank' }, el('span', { class: 'num' }, String(i + 1)), sel, fix);
      rows.push({ row, sel, fix }); masks.push(mask); figure.append(mask);
    });
    function clearMark(i) {
      rows[i].row.classList.remove('correct', 'wrong'); masks[i].classList.remove('correct', 'wrong'); rows[i].fix.textContent = '';
      status.textContent = '';
    }
    const status = el('div', { class: 'muted' });
    const nextBtn = el('button', { class: 'primary', disabled: true, onclick: next }, 'Next →');
    function check() {
      const marks = Q.gradeDiagram(item, rows.map(r => r.sel.value));
      marks.forEach((ok, i) => {
        rows[i].row.classList.toggle('correct', ok); rows[i].row.classList.toggle('wrong', !ok);
        masks[i].classList.toggle('correct', ok); masks[i].classList.toggle('wrong', !ok);
      });
      const right = marks.filter(Boolean).length;
      status.textContent = `${right} / ${marks.length} correct` + (right === marks.length ? '. Nice!' : '. Fix the red ones or reveal the answers.');
      if (!checked) { checked = true; record(item, right === marks.length); recorded = true; }
      nextBtn.disabled = false;
    }
    function revealAnswers() {
      rows.forEach((r, i) => { if (r.sel.value !== item.blanks[i].answer) r.fix.textContent = '→ ' + item.blanks[i].answer; });
      if (!recorded) { recorded = checked = true; record(item, false); }
      nextBtn.disabled = false;
    }
    const zoomBtn = el('button', { onclick: () => { figure.classList.toggle('zoom'); zoomBtn.textContent = figure.classList.contains('zoom') ? 'Fit' : 'Zoom'; } }, 'Zoom');
    const slideBtn = el('button', { onclick: () => { figure.classList.toggle('reveal'); slideBtn.textContent = figure.classList.contains('reveal') ? 'Hide slide labels' : 'Show slide labels'; } }, 'Show slide labels');
    keyHandler = e => { if (checked && e.key === 'Enter' && e.target.tagName !== 'SELECT') { e.preventDefault(); next(); } };
    return el('div', { class: 'card' }, meta,
      el('p', { class: 'qtext' }, `Label the diagram: ${item.title}`),
      el('div', { class: 'diagram-layout' },
        el('div', {}, el('div', { class: 'figure-wrap' }, figure), el('div', { class: 'row', style: 'margin-top:8px' }, zoomBtn, slideBtn)),
        el('div', {}, el('div', { class: 'blanks' }, rows.map(r => r.row)), el('div', { style: 'margin-top:12px' }, status),
          el('div', { class: 'actions' }, el('button', { onclick: revealAnswers }, 'Reveal answers'), el('button', { onclick: check }, 'Check'), nextBtn))));
  }

  // ---------- Results ----------
  function results() {
    const res = run ? run.results : [];
    setBar(0, 0);
    keyHandler = null;
    const right = res.filter(r => r.correct).length;
    const sum = Q.summarize(res);
    const missed = res.filter(r => !r.correct);
    const pct = res.length ? Math.round(100 * right / res.length) : 0;
    app.replaceChildren(
      el('div', { class: 'card' }, el('h1', {}, 'Results'),
        el('div', { class: 'score' }, res.length ? `${right} / ${res.length} (${pct}%)` : 'No questions answered'),
        el('p', { class: 'muted' }, 'Diagrams count as correct only when every blank is right on the first check.'),
        el('div', { class: 'row' }, missed.length ? el('button', { class: 'primary', onclick: () => start(missed.map(m => m.id), el('div')) }, `Retry these ${missed.length} missed`) : null,
          el('button', { onclick: () => home() }, 'Back to topics'))),
      Object.keys(sum).length ? el('div', { class: 'card' }, el('h2', {}, 'By topic'), el('div', { class: 'bars' },
        TOPICS.filter(t => sum[t]).map(t => el('div', { class: 'bar-row' }, el('span', {}, t),
          el('div', { class: 'bar' }, el('div', { style: `width:${100 * sum[t].right / sum[t].total}%` })),
          el('span', { class: 'muted' }, `${sum[t].right}/${sum[t].total}`))))) : null,
      missed.length ? el('div', { class: 'card' }, el('h2', {}, 'Review these slides'),
        el('ul', { class: 'missed' }, missed.map(m => el('li', {}, m.title, el('span', { class: 'muted' }, ` (slide ${m.slide})`))))) : null);
  }

  let keyHandler = null;
  document.addEventListener('keydown', e => { if (keyHandler) keyHandler(e); });
  home();
})();
