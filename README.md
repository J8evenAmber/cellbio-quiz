# Cell Bio Final Review Quiz

A practice quiz for a cell biology final: 83 multiple-choice questions and 13 diagram-labeling questions, each linked to its source slide. It's a plain HTML/JavaScript page that runs on your own computer, with no accounts and no installs beyond Python (which most Macs and Linux machines already have).

## Get it and run it

> **This repository is private.** Ask the owner to invite you (GitHub → repo **Settings → Collaborators**), accept the invite, and sign in. Then use any option below. With the GitHub CLI, `gh repo clone J8evenAmber/cellbio-quiz` handles sign-in for you. For curl on a private repo, use the API with a token (the folder it creates is named `J8evenAmber-cellbio-quiz-<commit>`):
> ```bash
> curl -L -H "Authorization: token $(gh auth token)" https://api.github.com/repos/J8evenAmber/cellbio-quiz/tarball/main | tar xz
> cd J8evenAmber-cellbio-quiz-* && ./start.sh
> ```

**Option A: with git**
```bash
git clone https://github.com/J8evenAmber/cellbio-quiz.git
cd cellbio-quiz
./start.sh
```

**Option B: without git (curl)**
```bash
curl -L https://github.com/J8evenAmber/cellbio-quiz/archive/refs/heads/main.tar.gz | tar xz
cd cellbio-quiz-main
./start.sh
```

**Option C: no terminal**
On the GitHub page, click **Code → Download ZIP** and unzip it. Then:
- **Mac:** double-click `start.command`. The first time, macOS may block it: right-click it, choose **Open**, then **Open** again.
- **Windows:** double-click `start.bat`.
- **Linux:** run `./start.sh` in the folder.

The quiz opens at **http://localhost:8000**. Press `Ctrl+C` (or close the window) to stop it. To use a different port, run `./start.sh 8080` or `start.bat 8080`.

**Requirements:** Python 3 (https://www.python.org/downloads/). The start scripts run `server.py`, which serves the quiz and saves your progress.

## How to use it
- Pick topics and question types, then press **Start**. Keys `1`–`4` answer, `←`/`→` move between questions, and `Enter` goes to the next one after you've answered.
- The numbered squares at the top of a question jump to any question (gray = unanswered, green = correct, red = wrong). **← Previous** and **Next →** step through them.
- Answered questions are locked: you can revisit them to review, but not change them. A multiple-choice answer shows why your pick was wrong, then the correct answer with its explanation and slide.
- Diagrams: choose a label for each numbered box, then press **Check** (or **Reveal answers**). Either one locks the diagram and explains each label. **Show slide labels** shows the original figure.
- **Save & exit** stores your place; **Resume** on the home screen picks up where you left off, even after closing the browser or restarting the quiz. **End & see results** finishes the run and updates your missed list; **Retry missed** practices those again.
- Your place and answers are saved as you go, on your computer in `saves/progress.json` (not in the browser), so you can close the tab and **Resume** later. Python is required, because the saves are written by the small local server that `start.sh` runs. If the page can't reach it, a red banner says progress can't be saved.
- **Reset:** delete `saves/progress.json` to reset everything. Close the quiz tab first, or it may write the file again.
- **Updating:** if you download a new version, copy your `saves/` folder into it to keep your progress.

## Editing content
- **Multiple choice:** `data/questions.js`, one entry per line: `[id, topic, slide, question, [4 options], correctIndex, explanation, whyWrong]`, where `whyWrong` is 4 entries (`null` at the correct one). Options are shuffled when shown. Diagram label explanations are in `data/diagram_explain.js`.
- **Diagrams:** `data/diagrams.js` is generated from `tools/diagram_spec.json` and the source slide PDF (not included) by `python3 tools/build_diagrams.py <slides.pdf> .` (needs `pip install pymupdf`). On macOS, `swift tools/ocr.swift slide.png` prints label positions.
- **Tests:** `node --test tests/` (Node 18+) and `python3 -m unittest discover -s tests -p 'test_*.py'`. An end-to-end browser check (needs Google Chrome): `node tests/e2e/run.mjs`.
