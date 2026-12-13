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

**Requirements:** Python 3 (https://www.python.org/downloads/) or Node.js. The start script uses whichever it finds. Without either, any static file server pointed at this folder works.

## How to use it
- Pick topics and question types, then press **Start**. Keys `1`–`4` answer and `Enter` moves on.
- Diagrams: choose a label for each numbered box, then press **Check**. Changing a dropdown clears its mark. **Reveal answers** shows the correct labels, and **Show slide labels** shows the original figure.
- Missed questions are saved in your browser. Use **Retry missed** on the home screen to practice them again.

## Editing content
- **Multiple choice:** `data/questions.js`, one entry per line: `[id, topic, slide, question, [4 options], correctIndex, explanation]`. Options are shuffled when shown.
- **Diagrams:** `data/diagrams.js` is generated from `tools/diagram_spec.json` and the source slide PDF (not included) by `python3 tools/build_diagrams.py <slides.pdf> .` (needs `pip install pymupdf`). On macOS, `swift tools/ocr.swift slide.png` prints label positions.
- **Tests:** `node --test tests/` (Node 18+).
