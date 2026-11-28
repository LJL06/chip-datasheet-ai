# Chip Datasheet AI — Devpost submission draft (SLAY HACKS 2026)
Status: DRAFT — not submitted. Deadline: Dec 7, 2026 17:00 ET (Dec 8, 06:00 Beijing).
Target: Best Beginner Hack ($500, first-time hackathon participants).

## Project name (working)
Chip Datasheet AI — Ask a datasheet, get the answer with its source.

## Overview (for Devpost)
Upload or paste a chip datasheet (PDF or text), ask a question in plain language
— pinout, power, timing, typical circuit — and get a short answer with the exact
source sentence it came from. Built for hardware / embedded engineers and
students who otherwise dig through 100+ page PDFs by hand.

## Problem and solution
Problem: A single chip datasheet is often 100+ pages. Finding one number —
how many GPIO, what I/O voltage, which pins are USB, which pins strap the
boot mode — means searching, skimming tables, and re-checking. Beginners
misread a voltage or a pin and damage a board.
Solution: Paste or upload the datasheet, ask the question, see the answer
plus the quoted source sentence and page. If the answer is not in the text,
the app says so instead of inventing a number. Demo chips included:
RP2040 and ESP32-S3, with verified excerpts.
Who it helps: electronic-information / IC students and embedded engineers.

## AI implementation (honest, as tested 2026-11-28)
- On-device extractive question answering: Transformers.js
  (`@xenova/transformers@2.17.2`), model
  `Xenova/distilbert-base-uncased-distilled-squad` (quantized), loaded in the
  browser from jsDelivr / Hugging Face. No server, no API key, no user data
  leaves the browser. First load downloads ~65 MB.
- Text is chunked into ~120-word windows; the highest-score answer span is
  shown with its source sentence and score.
- Node test on this VM: model loaded in 9.3 s. "How many GPIO pins does the
  RP2040 have?" → "30", score 0.86, 36 ms. "What is the I/O supply voltage?"
  → "1.8 to 3.3 V", score 0.77.
- PDF text extraction: pdf.js (cdnjs 3.11.174), first 30 pages, page numbers
  kept for citations.
- Rule-based fallback: keyword matching over the same text, tested 4/4 on
  demo questions, always labelled "规则匹配（非 AI）" — never presented as AI.
- Pollinations text API was tested and NOT used: it returned 503, then
  "Free limit reached: 100 replies/day per IP".
- Limits to state in the submission: extractive only, cannot reason, cannot
  reliably read tables, can be confidently wrong — the UI always shows the
  source sentence so the reader can check.

## Working demo
- Static site, no build step, no backend: `index.html` + `app.js` + `demo-data.js`
- Run locally: `python3 -m http.server` in this folder, open `index.html`.
- Demo flow (2 minutes): pick RP2040 demo → Load AI model → ask
  "How many GPIO pins?" → ask "What is the I/O supply voltage?" → upload a
  real RP2040 PDF and ask one question from it.
- STILL TO TEST before filming: end-to-end run in the user's own Chrome
  (model load → first QA → PDF upload). Do not submit the "AI" claim until
  that click-through passes.

## Screenshots (to capture during the Chrome test)
1. Demo picker + question box with RP2040 loaded
2. Answer card: "30" + quoted source sentence + score 0.86
3. PDF upload + a question answered from the uploaded PDF
4. Fallback label visible on a rule-based answer

## Demo video script (2–4 min, recommended by Devpost)
0:00–0:20 Who I am: first-time hacker, IC / electronic-information student,
  built the tool I wish I had for datasheets.
0:20–1:00 The problem: show a real 100+ page datasheet PDF, searching for one voltage.
1:00–2:30 The demo: upload the PDF, ask 2 questions, point at the quoted
  source each time. Mention the model runs on-device, no key, no upload.
2:30–3:00 What it cannot do yet, and what is next (third chip, pinout diagram).

## Source code
GitHub repo: TO BE CREATED under the user's own GitHub account once he
provides his username. Include README with setup instructions (above) and
this BUILD_NOTES.md. No secrets in the repo.

## What the user still must do
1. Finish Devpost registration + join SLAY HACKS, provide Devpost + GitHub usernames.
2. Click through the prototype in his own Chrome and confirm the model loads.
3. Record the demo video, capture the 4 screenshots.
4. Submit on Devpost before Dec 7, 17:00 ET.
