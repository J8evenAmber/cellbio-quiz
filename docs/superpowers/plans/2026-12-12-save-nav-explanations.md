# Save & Resume, Navigation, Explanations: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Disk-backed save/resume (no browser storage), Previous/Next plus a question navigator with locked review, and richer explanations (MC right-answer explanation plus a why-wrong line for the picked option; diagram per-label explanations).

**Architecture:** `server.py` (Python stdlib) serves the static quiz and a `GET/PUT /api/progress` endpoint backed by `saves/progress.json` with an optimistic `rev` check. `quiz-core.js` gains pure run-state functions (tested in Node). `app.js` is rewritten around a single saved "run" object. Content lives in `data/questions.js` (extended rows) and a new `data/diagram_explain.js`.

**Tech Stack:** Vanilla HTML/CSS/JS; Python 3.8+ stdlib (`http.server`, `unittest`); Node 18+ `node --test`; headless Chrome via CDP for the e2e check (dev only).

**Spec:** `docs/specs/2026-12-12-save-nav-explanations-design.md` (read it; it is the authority). Earlier context: `DESIGN.md`, `README.md`.

## Global Constraints
- No `localStorage`, `sessionStorage`, `indexedDB` or `document.cookie` anywhere in shipped JS (enforced by a test in Task 2).
- `server.py`: stdlib only, Python ≥ 3.8 (the dev machine has 3.9.6), binds `127.0.0.1`, port from `argv[1]` (default 8000), serves files from its own directory.
- Save file: `saves/progress.json`; `saves/` is git-ignored. Writes are atomic (temp file + `os.replace`). Bodies > 1 MB or invalid JSON → 400.
- `rev` protocol: a missing file counts as `rev` 0. `PUT` body `{"rev": n, ...}` is written only if `n` == the stored rev, and is then stored with `rev: n+1`, responding `200 {"rev": n+1}`. Otherwise `409 {"rev": stored}` and nothing is written.
- No download/upload of save files. No named slots. No flagging.
- Answered items are locked (review only). Diagrams lock on the first Check or Reveal.
- Skipped (unanswered) items never change the missed list.
- Content must agree with the slides (`slide` field); diagram explanations may use standard intro cell-bio definitions.
- Repo is git: commit each task on branch `feature/save-nav-explanations`. **Never push** (the owner pushes or asks).
- Run all tests: `node --test tests/` and `python3 -m unittest discover -s tests -p 'test_*.py'`.

## Review Focus
1. Server unreachable (page opened via `file://`, or server killed mid-run): a visible banner says progress can't be saved; the quiz still works in memory; no silent "saved". Test in Task 6 (e2e: kill server, answer, banner appears).
2. Stale tab: a second window saves first, then the old tab answers → 409 → blocking "Newer progress was saved in another window. Reload to continue." banner, with no further PUTs. Tests in Task 1 (server 409) and Task 6 (e2e with two pages).
3. Corrupt or foreign `progress.json` (hand-edited, old version, truncated): GET returns it, `parseSave` normalizes it to an empty save while keeping its `rev`, and the home screen loads. Tests in Task 1 (`test_corrupt_file_get_rev0`) and Task 2 (`parseSave tolerates garbage`).
4. Resume after content changed (saved ids no longer exist): `restoreRun` drops unknown ids, clamps the index, and returns null if nothing is left. Test in Task 2.
5. Resuming a run whose MC option order was saved: the same order shows (the pick is stored as the ORIGINAL option index, which is stable because option arrays never change order in data). Test in Task 2 (`newRun` stores `optionOrder`; `answerMC` records pick text).

---

### Task 1: Python save server and start scripts

**Files:**
- Create: `server.py`, `tests/test_server.py`
- Modify: `start.sh`, `start.command` (same content as start.sh), `start.bat`, `.gitignore`

**Interfaces:**
- Produces: HTTP `GET /api/progress` → `200` JSON (the stored object, or `{"rev":0}` if missing or unreadable). `PUT /api/progress` → `200 {"rev":n+1}` | `409 {"rev":stored}` | `400 {"error":...}`. All other paths are static files from the script directory. Python: `make_server(root: str, port: int, save_path: str) -> http.server.ThreadingHTTPServer` (for tests). `main()` reads `sys.argv[1]` port; the save path defaults to `<root>/saves/progress.json` and is overridden by env `CELLBIO_SAVE_PATH` (used by the e2e script).

- [ ] **Step 1: Write failing tests** in `tests/test_server.py` (unittest; start `make_server` on port 0 in a thread with a temp `save_path`; use `urllib.request`):
  - `test_get_missing_returns_rev0`: GET → 200, body `{"rev":0}`.
  - `test_put_then_get`: PUT `{"rev":0,"x":1}` → 200 `{"rev":1}`; GET → `{"rev":1,"x":1}`.
  - `test_stale_put_409_and_unchanged`: after the above, PUT `{"rev":0,"x":2}` → 409 `{"rev":1}`; GET still has `"x":1`.
  - `test_invalid_json_400` and `test_oversize_400` (body 1_048_577 bytes) → 400, file unchanged.
  - `test_corrupt_file_get_rev0`: write `"{bad"` to save_path; GET → `{"rev":0}`; a PUT with rev 0 succeeds.
  - `test_static_index_served`: GET `/index.html` → 200, contains `<title>`.
  - `test_binds_localhost`: `server.server_address[0] == '127.0.0.1'`.
- [ ] **Step 2: Run** `python3 -m unittest tests/test_server.py -v`. Expected: errors (no module `server`).
- [ ] **Step 3: Implement `server.py`**: a `SimpleHTTPRequestHandler` subclass with `directory=root`; `do_GET` special-cases `/api/progress`; `do_PUT` reads `Content-Length` (reject > 1 MB before reading), parses JSON (must be an object with an int `rev`), holds a module `threading.Lock` around read-compare-write, and writes atomically into `os.path.dirname(save_path)` (created if missing). Send `Cache-Control: no-store` on the API and on `.js/.html` so a resumed page never runs stale code. Silence request logging except errors. `main()` prints `Cell Bio quiz: http://localhost:PORT`.
- [ ] **Step 4: Run** the same command. Expected: all 7 tests pass.
- [ ] **Step 5: Update start scripts**: run `python3 server.py "$PORT"` (sh) / `py -3 server.py %PORT%` falling back to `python server.py %PORT%` (bat). Remove the npx branches. Keep the browser-open and missing-Python messages. Add `saves/` to `.gitignore`. Smoke test: `./start.sh 8790 &` then `curl -s localhost:8790/api/progress` prints `{"rev": 0}` (or the existing save); kill it.
- [ ] **Step 6: Commit** `git add server.py tests/test_server.py start.sh start.command start.bat .gitignore && git commit -m "Add stdlib save server with rev check; start scripts use it"`

### Task 2: Run-state logic in quiz-core

**Files:**
- Modify: `quiz-core.js`, `tests/core.test.js`
- Create: `tests/no-browser-storage.test.js`

**Interfaces:**
- Consumes: the existing `filterItems`, `shuffle`, `gradeDiagram`, `summarize`, `updateMissed` (unchanged signatures).
- Produces (all pure; none mutate their inputs):
  - `newRun(items: Item[], settings: object, rng?) -> Run` where `Run = {order: string[], index: 0, answers: {}, optionOrder: {[mcId]: number[]}, settings, finished: false}`. `optionOrder[id]` is a permutation of `[0,1,2,3]` (displayed position → original option index).
  - `answerMC(run, item, pickedOriginalIndex: number) -> Run`: sets `answers[id] = {kind:'mc', pick: pickedOriginalIndex, correct: pick === item.answer}`. If already answered, returns `run` unchanged (locked).
  - `answerDiagram(run, item, picks: string[], revealed: boolean) -> Run`: `answers[id] = {kind:'diagram', picks, marks: boolean[], correct: !revealed && marks.every(Boolean), revealed}`. Locked if already answered.
  - `goTo(run, i) -> Run`: index clamped to `[0, order.length-1]`.
  - `itemStatus(run, id) -> 'unanswered'|'correct'|'wrong'`.
  - `runStats(run, byId) -> {total, answered, right, skippedIds: string[], byTopic}` (`byTopic` via `summarize` over answered items only).
  - `finishRun(run, missed: string[], byId) -> {run: Run (finished: true), missed: string[]}`: updates missed from answered items only.
  - `restoreRun(run, byId) -> Run|null`: drops ids not in `byId` (from `order`, `answers`, `optionOrder`), clamps the index, and returns null if `order` is empty or the shape is invalid.
  - `parseSave(obj) -> {rev: number, run: Run|null, missed: string[]}`: tolerant of any input. A non-object gives `{rev:0, run:null, missed:[]}`. It keeps an integer `rev` if present and drops a malformed `run` or `missed`.
  - `makeSave(rev, run, missed) -> object`: the shape `PUT` sends, `{version: 1, rev, run, missed}`.
  - Leave `loadProgress` and `shuffleOptions` in place for now (the old app.js still uses them). Task 6 deletes both, and their tests, once app.js no longer calls them.

- [ ] **Step 1: Write failing tests** in `tests/core.test.js`:
  - `newRun stores a permutation per MC item and none for diagrams`.
  - `answerMC records the original index and locks` (a second call with a different pick leaves the answer unchanged).
  - `answerDiagram with reveal is never correct`, and `with all right picks is correct`.
  - `goTo clamps` (−3 → 0, 99 → last).
  - `runStats counts skipped separately`: 3 items, 1 right, 1 wrong, 1 unanswered → `{total:3, answered:2, right:1, skippedIds:[that id]}`.
  - `finishRun ignores skipped`: a skipped id that is already in `missed` stays; a wrong answer is added; a right answer is removed.
  - `restoreRun drops unknown ids and clamps`, plus `returns null when nothing left`.
  - `parseSave tolerates garbage`: `null`, `"x"`, `{rev:"a"}`, `{rev:3, run:{order:"bad"}}` → rev 0/0/0/3 with run null; `{rev:2, missed:[1,"m1"]}` → missed `["m1"]`.
  - `makeSave shape` deepEquals `{version:1, rev:4, run:R, missed:["a"]}`.
- [ ] **Step 2: Write** `tests/no-browser-storage.test.js`: reads `app.js` and `quiz-core.js` and asserts there's no match for `/localStorage|sessionStorage|indexedDB|document\.cookie/`.
- [ ] **Step 3: Run** `node --test tests/`. Expected: the new tests fail (functions undefined); the storage test fails on app.js (this stays red until Task 6. Note it in the ledger).
- [ ] **Step 4: Implement** the functions in `quiz-core.js` and export them.
- [ ] **Step 5: Run** `node --test tests/core.test.js`. Expected: all pass. (The storage test is still red until Task 6.)
- [ ] **Step 6: Commit** `git commit -am "quiz-core: run state, save parsing, locking"` (add the new test file).

### Task 3: MC explanations, part 1 (m01–m42)

**Files:** Modify `data/questions.js`, `tests/data.test.js`

**Interfaces:**
- Produces: each row becomes `[id, topic, slide, q, options, answer, explain, whyWrong]`, mapped to `{..., explain, whyWrong}`. `whyWrong` is an array of 4 entries: `null` at index `answer`, and a string at the other three.

- [ ] **Step 1: Add failing test** `MC explanations are complete` to `tests/data.test.js`: for every item whose id ≤ `m42`, `explain` has ≥ 2 sentences (≥ 2 of `. `/`.` terminators, ≥ 80 chars). `whyWrong.length === 4`, `whyWrong[answer] === null`, and each other entry is a non-empty string of ≤ 25 words. (Task 4 widens the range to all items.)
- [ ] **Step 2: Run** `node --test tests/data.test.js`. Expected: FAIL.
- [ ] **Step 3: Write content** for m01–m42 from the slide text: extract it with `python3 -c "import fitz..."`, or read the slide via the PDF at `../B2020-SummaryB.pdf` (the PyMuPDF venv lives at the scratchpad path in the ledger; if it's unavailable, use the explanations and question text already in the file plus the slide topic). The explanation says why the correct answer is right, in 2–3 sentences. Each whyWrong is one sentence saying why that specific option is wrong (e.g. "Hydrolysis breaks bonds by *adding* water; condensation releases it."). Update the `.map` to include `whyWrong`; rows m43–m83 get a temporary `null` whyWrong, and the map turns that into `[null,null,null,null]`.
- [ ] **Step 4: Run** `node --test tests/`. Expected: data tests pass (the storage test is still red).
- [ ] **Step 5: Commit** `git commit -am "MC explanations and why-wrong: m01–m42"`

### Task 4: MC explanations, part 2 (m43–m83)
**Files:** Modify `data/questions.js`, `tests/data.test.js`
- [ ] **Step 1:** Widen the test from Task 3 to all MC items, and remove the temporary-null allowance. **Run**: FAIL for m43–m83.
- [ ] **Step 2:** Write the content for m43–m83 under the same rules.
- [ ] **Step 3: Run** `node --test tests/data.test.js`. Expected: PASS.
- [ ] **Step 4: Commit** `git commit -am "MC explanations and why-wrong: m43–m83"`

### Task 5: Diagram label explanations
**Files:** Create `data/diagram_explain.js`. Modify `tests/data.test.js`, `index.html` (add the script tag after `data/diagrams.js`).

**Interfaces:**
- Produces: `window.QUIZ_DIAGRAM_EXPLAIN = { [diagramId]: { [label]: string } }`, with one entry for every blank answer in `data/diagrams.js` (13 diagrams, 82 labels; count them, don't trust this number).

- [ ] **Step 1: Failing test** `every diagram label has an explanation`: load `data/diagram_explain.js` into the vm context, and for each diagram blank, the text exists, is 1–2 sentences, and is ≤ 45 words. No extra keys for labels that don't exist. **Run**: FAIL.
- [ ] **Step 2: Write** the explanations (what the structure is or does; cite the slide fact where the deck has one; standard intro definitions otherwise).
- [ ] **Step 3: Run** `node --test tests/data.test.js`. Expected: PASS.
- [ ] **Step 4: Commit** `git commit -am "Diagram label explanations"`

### Task 6: UI: save/resume, navigation, locked review, explanations

**Files:** Modify `app.js`, `styles.css`, `index.html`, `README.md`. Create `tests/e2e/run.mjs` (dev-only headless Chrome check, not part of `node --test`; put it under `tests/e2e/` and make sure `node --test tests/` doesn't pick it up. Name it without `.test.`).

**Interfaces:**
- Consumes: Task 1's HTTP API, Task 2's quiz-core functions, `item.explain`/`item.whyWrong` (Tasks 3–4), `QUIZ_DIAGRAM_EXPLAIN` (Task 5).

Behavior (from the spec; exact copy where quoted):
- **Startup:** `GET /api/progress` → `parseSave`. On a network error, show the banner "Progress can't be saved — start the quiz with start.sh (or start.command / start.bat)." Keep working in memory with saving disabled.
- **Home screen:**
  - Shows **Resume (question N of M, K answered)** when the saved run is unfinished and `restoreRun` succeeds.
  - Shows **View last results** when the saved run is finished.
  - **Start**, and **Retry missed (n)** when the missed list is non-empty, both `confirm()` "Replace your unfinished run?" if an unfinished run exists.
  - **Clear missed list** saves an empty list.
  - No localStorage anywhere.
- **Quiz screen:**
  - A navigator strip of numbered squares (current outlined; gray/green/red for unanswered/correct/wrong). Click to jump.
  - **← Previous**, **Next →** (Next on the last item goes to results), **Save & exit** (saves, then goes home), and **End & see results** (calls `finishRun`, saves, shows results).
  - Keys: `1`–`4` pick, `←`/`→` navigate. `Enter` = next.
- **MC:** displayed in `optionOrder` order. After a pick (or when revisiting an answered item): correct/wrong styling. If wrong, "Why not ‹picked text›: ‹whyWrong›". Then "‹Correct answer text› — ‹explain›" and "(slide N)".
- **Diagram:**
  - Before locking, dropdown values are kept in an in-memory map keyed by id while navigating (not saved).
  - **Check** → `answerDiagram(..., revealed=false)`. **Reveal answers** → `answerDiagram(current picks, revealed=true)`. Both lock (selects disabled).
  - Locked view: each wrong blank shows "You chose ‹X›: ‹explain X›" (or "Left blank" if empty) and "Correct: ‹Y› — ‹explain Y›". Correct blanks show "‹Y› — ‹explain›" in muted text.
  - Zoom / Show slide labels keep working.
- **Saving:** after every lock, Save & exit, and End: `PUT makeSave(rev, run, missed)`. On 200, store the new rev. On 409, show the blocking banner "Newer progress was saved in another window. Reload to continue." with a Reload button, and disable further saves. On a network error, show the can't-save banner. Calls are serialized so two PUTs are never in flight.
- **Results:** score over answered items, "Skipped: N" plus the list, a by-topic table, the missed list with slides, **Retry these missed**, and **Back to topics**.
- **README:** update "How to use it" (Save & exit, resume, navigator, locked review, where saves live: `saves/progress.json`, delete it to reset). Remove mentions of browser storage. Note that Python is required.

- [ ] **Step 1: Write the e2e script** `tests/e2e/run.mjs`. It launches `server.py` on a free port with a temp copy of the save path (pass env `CELLBIO_SAVE_PATH`, from Task 1), drives headless Chrome over CDP (pattern: `/private/tmp/claude-501/s/857662403350/scratchpad/e2e.mjs`), and asserts, printing `PASS`/`FAIL` per check:
  1. Answer 2 MC questions (one wrong): the why-wrong text and the explanation are visible; the navigator shows green and red.
  2. Previous → the first question shows locked review (buttons disabled, explanation visible).
  3. Click navigator square 5 → that question shows.
  4. Save & exit → home shows "Resume (question 5 of …, 2 answered)".
  5. Reload the page (fresh browser context with a new user-data-dir) → Resume still shown (proves disk, not browser).
  6. Resume → question 5. Answer a diagram with one wrong pick → "You chose" text shown.
  7. Open a second page, answer one item there (it saves), then answer in the first page → the 409 banner appears.
  8. Kill the server, answer → the can't-save banner appears.
  9. Zero console errors apart from the expected failed requests in checks 7 and 8.
- [ ] **Step 2: Run** `node tests/e2e/run.mjs`. Expected: FAILs (old UI).
- [ ] **Step 3: Implement** app.js, styles.css, index.html, and README per the behavior above. Remove all browser-storage code, and delete `loadProgress`/`shuffleOptions` and their tests from quiz-core.
- [ ] **Step 4: Run** `node --test tests/ && python3 -m unittest discover -s tests -p 'test_*.py' && node tests/e2e/run.mjs`. Expected: everything passes, including the no-browser-storage test.
- [ ] **Step 5: Commit** `git add -A && git commit -m "Save/resume via server, navigator, locked review, explanations UI"`
