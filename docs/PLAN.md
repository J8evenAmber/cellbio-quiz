# Cell Bio Quiz Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A localhost practice quiz with ~60 MC questions and ~12 dropdown-labeling diagrams from B2020-SummaryB.pdf.
**Architecture:** Static site. `data/questions.js` holds the content. `quiz-core.js` holds pure logic (filtering, shuffling, scoring, persistence shape) that Node can test. `app.js` is the DOM UI.
**Tech Stack:** HTML/CSS/vanilla JS; Node's built-in test runner for tests; PyMuPDF and macOS Vision OCR (build-time only) to render slides and find label boxes.
**Spec:** `cellbio-quiz/DESIGN.md`

## Global Constraints
- Runs with `python3 -m http.server` from `cellbio-quiz/`. No runtime dependencies and no CDN.
- All content must trace to a slide. Each item carries `slide` (1–172).
- Not a git repo: no commit steps.

## Review Focus
1. A topic filter that matches zero questions: show a message and don't start an empty quiz.
2. Changing a dropdown after "Check": the result resets until it's checked again.
3. Stale or corrupt localStorage: ignore it and start fresh.
4. Mask boxes stay aligned when the window is resized (use percent positioning).
5. Duplicate label text in one diagram makes dropdowns ambiguous: the validator rejects duplicates.

---

### Task 1: Slide images and label boxes
**Files:** `tools/render.py`, `tools/ocr.swift` (scratch, build-time), output `img/pNN.png`, `tools/boxes.json`
- [ ] Render the 12 diagram pages at 150 dpi to `img/pNN.png`.
- [ ] Get label word boxes: PDF text words (`page.get_text("words")`) plus Vision OCR on the rendered PNG for text baked into images. Write `{page: [{text, x, y, w, h}]}` in percent.
- [ ] Verify: visually inspect each diagram and its boxes in an overlay PNG.

### Task 2: Pure quiz logic
**Files:** `quiz-core.js`, `tests/core.test.js`
**Produces:** `QuizCore.filterItems(quiz, {topics:string[], kinds:('mc'|'diagram')[]}) -> item[]`, `shuffle(arr, rng?) -> arr`, `gradeMC(item, choiceIdx) -> boolean`, `gradeDiagram(item, picks:string[]) -> boolean[]`, `summarize(results) -> {topic:{right,total}}`, `loadProgress(storageString) -> {missed:string[]}` (returns empty on bad JSON).
- [ ] Tests: filtering by topic and kind; an empty filter gives `[]`; grading; summarize totals; `loadProgress('garbage')` gives `{missed:[]}`.
- [ ] Run `node --test tests/` and see it fail, then implement, then see it pass.

### Task 3: Question data and validator
**Files:** `data/questions.js`, `tests/data.test.js`
- [ ] Test: every MC item has a unique `id`, `topic` in the TOPICS list, exactly 4 `options`, `answer` in 0..3, `slide` in 1..172, and an `explain`. Every diagram has an existing `img`, blanks with x,y,w,h in 0..100, and unique `answer`s. Counts: MC ≥ 55, diagrams ≥ 10, and every topic has ≥ 1 MC.
- [ ] Write the content from the slide text and the boxes from Task 1. Run the tests until they pass.

### Task 4: UI
**Files:** `index.html`, `styles.css`, `app.js`, `README.md`
- [ ] Home screen (topics, kinds, shuffle, start), MC card with feedback, diagram card with dropdown masks, Check, Show slide, results by topic, Retry missed.
- [ ] Verify: serve on localhost, load in a headless browser or with curl, check there are no console errors, and walk one MC and one diagram.
