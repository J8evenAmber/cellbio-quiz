# Cell Bio Final Review Quiz: Design

## Intent
A practice test for the B2020 Cell Biology final (Dec 18), built only from `B2020-SummaryB.pdf` (172 review slides), so practice matches what the lecturer covered. Opens on localhost.

## Goals
- About 60 multiple-choice questions (4 options each) covering every topic section of the deck.
- About 12 diagram-labeling questions: the slide image with its labels covered by blank boxes, each with a dropdown of label choices.
- Practice mode: instant feedback with a one-line explanation and the source slide number.
- Topic filter, a choice of MC, diagrams or both, shuffle, a score per topic, "Retry missed", and progress kept in localStorage.

## Non-goals and anti-goals
- No timed exam mode for now.
- No content from outside the slides. A question that isn't backed by a slide is a failure.
- No build tooling: it must run with nothing more than `python3 -m http.server`.

## Approaches
1. **Plain HTML, CSS and JS with a data file, served by the Python http.server (chosen).** Nothing to install, and easy to add questions to.
2. React/Vite app. Rejected: needs Node and npm just to run a quiz, which adds no benefit.
3. A single self-contained HTML file with base64 images. Rejected: huge and hard to edit.

## How it's built
- `index.html`, `styles.css`, `app.js`, `data/questions.js` (sets `window.QUIZ = {mc:[...], diagrams:[...]}`), `img/pNN.png` (slide renders), `README.md`.
- Diagram blanks are positioned in percent of the image width and height, so they scale with the image.
- Each dropdown offers all of that diagram's labels, shuffled.
- "Show slide" reveals the original, unmasked image.
- Slide images are rendered from the PDF with PyMuPDF (a scratch-only tool, not a runtime dependency).

## Diagrams (swap any that aren't labelable)
p10 eukaryotic cell, p57 myosin, p36 ATP production in mitochondria, p38 chloroplast, p48 transporters, p52 filament types, p63 DNA structure, p68 pre-mRNA processing, p75 ribosome sites, p88 Golgi, p112 M phase, p158 GPCR activation.

## Left to the builder
Exact question wording, explanations and visual styling.
