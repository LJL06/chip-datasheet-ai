# Chip Datasheet AI

Ask a chip datasheet, get the answer with its source sentence.

SLAY HACKS 2026 — Devpost. Deadline: Dec 7, 2026 17:00 ET (Dec 8, 06:00 Beijing).
Target: Best Beginner Hack ($500, first-time hackathon participants).

## What it does
Upload or paste a chip datasheet (PDF or text), ask a question in plain
language — pinout, power, timing, typical circuit — and get a short answer
with the exact source sentence it came from. If the answer is not in the
text, it says so instead of inventing a number.

Demo chips included: RP2040 and ESP32-S3, with verified excerpts.
RP2040 verified against the official datasheet: 30 GPIO pins,
IOVDD nominal 1.8 V to 3.3 V, DVDD nominal 1.1 V.

## How to run
No build step, no backend, no API key, no user data leaves the browser.

```bash
python3 -m http.server
# open http://localhost:8000/index.html
```

Opening via `file://` also works for the demos, but the model download needs
network; use a local server for the demo video.

## AI implementation
- On-device extractive question answering: Transformers.js
  (`@xenova/transformers@2.17.2`), model
  `Xenova/distilbert-base-uncased-distilled-squad` (quantized), loaded in the
  browser from jsDelivr / Hugging Face. First load downloads ~65 MB.
- Text is chunked into ~120-word windows; the highest-score answer span is
  shown with its source sentence and score.
- Node test 2026-11-28: model loaded in 9.3 s. "How many GPIO pins does the
  RP2040 have?" → "30", score 0.86, 36 ms. "What is the I/O supply voltage?"
  → "1.8 to 3.3 V", score 0.77.
- PDF text extraction: pdf.js (cdnjs 3.11.174), first 30 pages, page numbers
  kept for citations.
- Rule-based fallback: keyword matching over the same text, tested 4/4 on
  demo questions, always labelled "规则匹配（非 AI）" — never presented as AI.
- Pollinations text API was tested and NOT used: it returned 503, then
  "Free limit reached: 100 replies/day per IP".

## Limits (stated honestly in the submission)
Extractive only, cannot reason, cannot reliably read tables, can be
confidently wrong — the UI always shows the source sentence so the reader
can check.

## Files
- `index.html` — demo picker, paste box, PDF upload, question box, answer card
- `app.js` — QA + PDF extraction + fallback logic
- `demo-data.js` — verified RP2040 + ESP32-S3 excerpts
- `BUILD_NOTES.md` — full test log and what is still untested
- `SUBMISSION_DRAFT.md` — Devpost submission draft (not submitted)

## Still to test before filming
End-to-end run in a real Chrome browser: model load → first QA → PDF upload.
