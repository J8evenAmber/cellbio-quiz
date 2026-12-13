# Save & Resume, Navigation, and Explanations: Design

Builds on the existing quiz (see `DESIGN.md`, `README.md`). Repo: private GitHub `J8evenAmber/cellbio-quiz`.

## Intent and why
The owner studies in different browsers, and sometimes in browsers that wipe storage after every session. Progress must survive that, so **nothing is stored in the browser** (no localStorage, sessionStorage, IndexedDB or cookies). They also want to move freely between questions, and to learn from mistakes through better explanations.

## Goals
1. **Save & exit / resume**
   - Progress lives in a file on disk, `saves/progress.json` inside the quiz folder, written by a local Python server.
   - The quiz **autosaves after every answered question** (MC pick, diagram Check, or diagram Reveal) and on Save & exit.
   - A **Save & exit** button is always visible during a run. It saves, then returns to the home screen.
   - The home screen shows **Resume (question N of M, K answered)** when a save with an unfinished run exists. **Start new** asks for confirmation before replacing an unfinished run.
   - Finishing a run (reaching results) keeps the saved results until a new run starts. The missed list survives across runs (it replaces today's localStorage missed list, so **Retry missed** keeps working).
   - The saved state holds: item order (ids), the current index, each answered item's state (MC: chosen option text and correct?; diagram: picks per blank, correct?, revealed?), and the option order shown for each MC item (so a resumed question looks the same), plus the settings used and the missed ids.
2. **Navigation**
   - **← Previous** and **Next →** buttons on every question. Next works even when the current question is unanswered (skipping is allowed).
   - A **question navigator** strip of numbered squares, one per item in the run. States: current (outlined), unanswered (gray), correct (green), wrong (red). Click to jump. It wraps on narrow screens.
   - Answered questions are **locked (review only)**: going back shows the original pick, the marks and the explanations, and they can't be re-answered. Diagrams lock after the first Check or Reveal. Before that, dropdowns are editable and edits are kept in memory while navigating, but not saved until the diagram is checked.
   - **Results** counts answered items only, and lists unanswered ones separately ("Skipped: 4").
3. **Explanations**
   - **MC:** every question gets a fuller `explain` (2–3 sentences: why the right answer is right, tied to the slide) and a short `whyWrong` reason for each of the 3 wrong options (1 sentence, max ~25 words). After answering, the correct pick shows `explain` only; a wrong pick shows "Why not ‹your pick›: …" followed by the correct answer's `explain`.
   - **Diagrams:** every blank label gets a short `explain` (1–2 sentences on what the structure is or does). After Check, each wrong blank shows "You chose ‹X›: ‹X's explain›" and "Correct: ‹Y›: ‹Y's explain›". Correct blanks show their explain on demand (hover or tap the row), or below; the layout is left to the builder.
   - All content must trace to the slide text (`slide` field). No outside facts beyond the general background needed to phrase an explanation.

## Non-goals and anti-goals
- **No download or upload of save files** (the owner explicitly rejected it).
- No browser storage of any kind; a failing test would catch any `localStorage` use.
- No accounts and no named save slots this round. Flag-for-review is not in scope.
- No changing answers after they're locked.
- Failure mode to avoid: silently losing progress. If the server isn't reachable or a save fails, show a visible banner ("Progress can't be saved: start the quiz with start.sh"), and don't pretend it saved.

## Constraints
- `server.py` uses only the Python 3 standard library (3.8+). It serves static files and exposes:
  - `GET /api/progress` → 200 with JSON, or 200 with `{}` when there's no save.
  - `PUT /api/progress` → checks `rev` (see "Settled" below), writes the JSON body atomically (temp file + rename) to `saves/progress.json`. It rejects bodies over 1 MB or invalid JSON with 400.
  - It binds to 127.0.0.1 only. The port comes from an argument (default 8000).
- Start scripts (`start.sh`, `start.command`, `start.bat`) run `server.py` with Python. **Remove the npx/Node fallback.** If Python is missing, print the install link.
- `saves/` goes in `.gitignore`.
- The existing data format stays row-based in `data/questions.js`, extended with the new fields. Diagram explanations go in `tools/diagram_spec.json` per blank and flow through `build_diagrams.py` into `data/diagrams.js` (or a separate `data/diagram_explain.js` keyed by diagram id and label; the builder chooses).
- Tests stay runnable with `node --test tests/` plus a Python test for the server (`python3 -m unittest`).
- The repo stays private. Push only when the owner asks.

## Approaches considered
1. **Local Python server writing a JSON file (chosen):** works in every browser, standard library only, and fits the existing start scripts.
2. Browser File System Access API: Chrome/Edge only and asks permission each time, so it fails the "different browser" goal.
3. Node server: fewer machines have Node than Python, and it would mean keeping two servers in sync.

## Decided with the owner
- Explanations: the right answer's explanation plus a short reason why the *selected* wrong answer is wrong (not all options).
- Going back means locked, review-only.
- Extras this round: question navigator only.
- Execution: subagent-driven.

- The old localStorage missed list is **not migrated**. It resets, and the new code never reads localStorage at all.

## Settled after the builder check (designer's calls, owner may override)
- **Concurrent tabs or browsers:** the save JSON carries an integer `rev`. `PUT /api/progress` includes the `rev` the client last loaded. The server writes only if it equals the stored `rev` (then stores `rev+1` and returns `{rev}` with 200). Otherwise it returns **409** and writes nothing. On 409 the client shows a blocking banner, "Newer progress was saved in another window. Reload to continue.", and stops saving. A missing save counts as `rev` 0.
- **Diagram label explanations** may use standard introductory cell-biology definitions that agree with the slides. Cite the slide where one exists. No claims that contradict the deck.
- **Finished runs:** the home screen shows **View last results** when the save holds a finished run. **Start new** and **Retry missed** both confirm before replacing an *unfinished* run, and neither confirms if the run is finished.
- **Skipped items** are not added to or removed from the missed list. Results show "Skipped: N" and list them.

## Left to the builder
- Exact JSON schema field names and a `version` field.
- Visual styling of the navigator and explanation blocks.
- How the save-error banner looks.
- Whether the Python server and quiz-core get a pure "state reducer" module (recommended for testability).
