# ledger — plan: cellbio-quiz/docs/PLAN.md
Ruling: no git repo, so no worktree or commits; this ledger is the record — cost if wrong: none
Pre-flight: Task3 consumes Task1 boxes and Task2 has no interface with the data beyond the item shape {id,topic,slide}; consistent
Task 1: complete (13 diagrams incl. DNA split into base-pairing + helix; previews checked visually)
Task 1: Ruling: diagram data lives in generated data/diagrams.js, MC in data/questions.js — keeps generated and hand-written content apart — cost if wrong: one extra script tag
Task 1: Ruling: masks show numbers; dropdowns sit in a numbered list beside the image — boxes are too small to hold a readable select — cost if wrong: one extra glance per blank
Task 2: complete (node --test tests/core.test.js -> 10/10 pass)
Task 3: complete (83 MC across 17 topics + 13 diagrams; node --test tests/ -> 14/14)
Task 3: Ruling: correct answers skewed to option B (48/83), so options are shuffled at display time via QuizCore.shuffleOptions — cost if wrong: none, the answer follows its text
Task 3: Ruling: wrote 83 MC (more than ~60) so every topic gets 2+ — cost if wrong: a longer full run, but topics can be filtered
Task 4: complete (node --test tests/ -> 14/14; headless Chrome e2e: empty-filter guard, MC feedback, diagram check 4/5, mark clears on change, results+localStorage, corrupt storage OK, 0 console errors)
Task 4: Ruling: a diagram counts as correct only if every blank is right on the first Check — keeps the score honest — cost if wrong: scores look a bit harsh
Final review: self-review (no subagent spawned, per session guidance against spawning unasked); no Critical/Important findings
Final: minor (deferred): blank number badges can look like the numbered amino-acid circles on the ribosome slide
