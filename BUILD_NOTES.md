# Chip Datasheet AI — BUILD NOTES (SLAY HACKS prototype scaffold)

**Event:** SLAY HACKS 2026, Devpost — deadline **Dec 7, 2026, 17:00 ET** (Dec 8, 06:00 Beijing).
**Target prize:** Best Beginner Hack, $500 (first-time hackathon participants).
**Project:** Upload/paste a chip datasheet (PDF/text), ask questions about pinout,
power, timing, typical circuit — get an answer with the quoted source sentence.

## Files (all in this folder, no build step, no backend, no secrets)
- `index.html` — single-page UI (demo picker, paste box, PDF upload, question box, answer card)
- `app.js` — QA + PDF extraction + fallback logic
- `demo-data.js` — 2 verified demo datasheet excerpts (RP2040, ESP32-S3)

Run it: `python3 -m http.server` in this folder, open `index.html`.
(Opening via `file://` also works for the demos, but the model download needs
network; use a local server for the demo video.)

## AI approach — what was tested, 2026-11-28, from this VM
| Path | Result |
|---|---|
| **Transformers.js, on-device QA — CHOSEN** | `Xenova/distilbert-base-uncased-distilled-squad` (quantized), loaded via `@xenova/transformers@2.17.2` from jsDelivr (HTTP 200). **Node test: model loaded in 9.3 s, QA "How many GPIO pins does the RP2040 have?" → "30", score 0.86, in 36 ms; "What is the I/O supply voltage?" → "1.8 to 3.3 V", score 0.77.** App chunks text into ~120-word windows and keeps the highest-score span. |
| Pollinations text API | **Do NOT rely on it.** Returned 503 at the limit earlier today; retested 2026-11-28 ~17:46 CST it answered once (200, 0.65 s), then returned "Free limit reached: 100 replies a day per IP. It resets at 00:00 UTC, in 15 hours." It is already exhausted from this IP today. The app does **not** call Pollinations at all. |
| pdf.js | CDN `cdnjs …/pdf.js/3.11.174/pdf.min.js` + worker both HTTP 200. PDF text extraction is implemented in `app.js` (first 30 pages, page numbers kept for citations). |
| Hugging Face model files | `huggingface.co/Xenova/distilbert-base-uncased-distilled-squad` config.json downloads fine (200). |

### Test quirks found (honest)
- `npm install @xenova/transformers` in Node **fails on `sharp`** (its install script
  downloads libvips and timed out at 60 s). Workaround: `--ignore-scripts`,
  then install `sharp` separately with scripts allowed (took ~10 s). The
  **browser bundle does not need sharp at all** — this is a Node-only issue.
- Node test hit `ENOSPC` writing one cache file: `/tmp` on this VM is a 512 MB
  tmpfs and my test cache filled it. I deleted the test cache afterwards
  (`/tmp` back to 1% used). In a real browser the model goes to browser cache,
  not `/tmp` — but warn the user: first model load downloads ~65 MB.
- QA answer text has token-spacing artefacts ("1. 8 to 3. 3 v"). The app shows
  the quoted source sentence alongside, so the user can read the clean number.

## What works (verified)
- Static site serves: `index.html` / `app.js` / `demo-data.js` all HTTP 200 from
  a local server; `node --check` passes on both JS files.
- On-device QA in Node (above) — real model, real answers, real scores.
- Rule-based fallback: tested in a VM harness against the real demo text —
  4/4 demo questions return the correct sentence (GPIO count, USB pins,
  5 V tolerance, operating voltage). It is **always labelled
  "规则匹配（非 AI）"** and never presented as an AI answer.
- Demo data: RP2040 (dual Cortex-M0+, 133 MHz, 30 GPIO GP0–GP29, IOVDD
  1.8–3.3 V, DVDD 1.1 V, 264 kB SRAM, not 5 V tolerant, QFN-56) and ESP32-S3
  (dual Xtensa LX7, 240 MHz, 45 GPIO GPIO0–21 + GPIO26–48, 3.0–3.6 V,
  USB on GPIO19/20, strapping pins GPIO0/3/45/46, ADC1 GPIO1–10, ADC2
  GPIO11–20) — verified 2026-11-28 against Raspberry Pi / Espressif
  datasheet summaries. No pin numbers or voltages were invented.

## What is still broken / untested
- **End-to-end browser run NOT yet tested** — no live browser was available to
  this agent. The model-load path in a real browser (jsDelivr → Transformers.js
  → HF model download → first QA) must be clicked through once in Chrome
  before the demo video is recorded. If it fails there, the fallback still
  works, but the "AI" claim in the submission must be downgraded honestly.
- PDF upload path is code-complete but **not end-to-end tested** (no real PDF
  was run through it here). Test with a real RP2040/ESP32-S3 PDF before filming.
- QA is extractive only: it cannot reason, cannot reliably read tables in
  PDFs, and can be confidently wrong. The UI says this and always shows the
  source sentence.
- No demo video, no Devpost project page, nothing submitted (deliberately).

## What the user still needs to decide / provide
1. **Register on Devpost** (email + GitHub link) and join SLAY HACKS — do not
   share any password with the agent.
2. **Test the page in their own Chrome** (Load AI model → ask a demo question)
   and confirm the model loads there; report back if it doesn't.
3. **Record a <3 min demo video** (Devpost recommends it): show a real PDF
   upload, ask 2 questions, point at the quoted source each time.
4. Decide the submission story: "first-time builder, IC student, built the
   tool I wish I had for datasheets" — that is the Best Beginner angle.
   Optional stretch (only if time remains before Dec 7): add a third demo chip
   or a pinout diagram view.
5. No API key, wallet, or payment info is needed for this project at all.
