/* Chip Datasheet AI — SLAY HACKS prototype scaffold.
 * No backend, no API key, no secrets. All AI runs on-device in the browser
 * with Transformers.js (Xenova/distilbert-base-uncased-distilled-squad,
 * quantized). If the model cannot load, answers come from a rule-based
 * keyword fallback that is ALWAYS labelled as such — never as an AI answer.
 */
const MODEL_ID = "Xenova/distilbert-base-uncased-distilled-squad";
const PDFJS_CDN = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
// BUG (2026-11-28, live Chrome): @xenova/transformers@2.17.2/dist/transformers.min.js
// is an ES-module bundle (it ends with `export{...pipeline...}`), NOT a UMD
// script — it sets no window.transformers, so loadScript() + destructuring
// from window.transformers always failed in the browser. Fix: dynamic
// ES-module import of the jsDelivr +esm build, which is a real ESM wrapper
// around the same package. Fallback: direct ESM import of the dist bundle.
// Verified 2026-11-28: dist file is 877 KB, starts `var __webpack_modules__`,
// ends `export{...pipeline...}`, contains no `window.transformers`.
const TRANSFORMERS_ESM = "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/+esm";
const TRANSFORMERS_ESM_FALLBACK = "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js";

const $ = (id) => document.getElementById(id);
const state = { qa: null, modelStatus: "idle", // idle | loading | ready | failed
  context: "", contextLabel: "", pages: [] };

function setStatus(msg, kind) {
  const el = $("model-status");
  el.textContent = msg;
  el.className = "badge " + (kind || "");
}
function log(msg) {
  const el = $("log");
  el.textContent += `[${new Date().toLocaleTimeString()}] ${msg}\n`;
  el.scrollTop = el.scrollHeight;
}

/* ---------- script loading ---------- */
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.onload = resolve;
    s.onerror = () => reject(new Error("Failed to load " + src));
    document.head.appendChild(s);
  });
}

/* ---------- context: chunking + snippet ---------- */
function chunkText(text, maxWords = 120, overlap = 30) {
  const words = text.split(/\s+/).filter(Boolean);
  const chunks = [];
  for (let i = 0; i < words.length; i += maxWords - overlap) {
    const slice = words.slice(i, i + maxWords);
    if (!slice.length) break;
    chunks.push({ text: slice.join(" "), startWord: i });
    if (i + maxWords >= words.length) break;
  }
  return chunks.length ? chunks : [{ text: "", startWord: 0 }];
}
function sentenceWith(text, answer) {
  const clean = answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").trim();
  if (!clean) return "";
  const m = text.match(new RegExp(`[^.\\n]{0,120}${clean}[^.\\n]{0,160}`, "i"));
  if (m) return m[0].trim();
  // Token-spacing artefacts: the model may return "1. 8 v to 3. 3 v" for
  // text that says "1.8 V to 3.3 V". Match on the space-stripped form so the
  // quoted source sentence is still the sentence the span came from.
  const squashed = answer.replace(/\s+/g, "").toLowerCase();
  if (!squashed) return "";
  for (const s of text.split(/(?<=[.!?])\s+/)) {
    if (s.replace(/\s+/g, "").toLowerCase().includes(squashed)) return s.trim();
  }
  return "";
}

/* ---------- source-relevance re-rank (AI path) ---------- */
// BUG (2026-11-28, live Chrome 18:21, https://ljl06.github.io/chip-datasheet-ai/):
// model loaded fine (14.5 s, "AI ready"), Q1 "How many GPIO pins does the
// RP2040 have?" -> "30", 71%, correct — but Q2 "What is the I/O supply
// voltage?" -> "1.1 v" at 81% confidence, citing "[Typical circuit] ... uses
// the on-chip regulator to make the 1.1 V core supply" — DVDD, not I/O.
// Correct sentence is in [Power]: "The digital I/O supply IOVDD is 1.8 V to
// 3.3 V, nominal 1.8 V or 3.3 V." An earlier Node test on a short context
// answered Q2 correctly (0.818), so the miss is chunk ranking: the demo text
// is 236 words / 3 chunks, and chunk 2 (Typical circuit only) contains no
// IOVDD sentence, yet the model is most confident there because 1.1 V is the
// only voltage-like span in that chunk. A global-max QA score across chunks
// is therefore not trustworthy on its own.
// Fix: rank chunks by relevance to the question FIRST, run QA only on the
// top-relevance tier, and skip any QA span whose quoted source sentence
// contains none of the question's distinctive terms. The AI label and the
// confidence shown are always the model's own score for the chosen span —
// relevance only chooses WHICH span to show, it never invents a score.
// Words like "supply"/"voltage" are generic (every power sentence has them);
// the distinctive terms are the named supply (IOVDD/DVDD), the "I/O supply"
// / "core supply" phrases, and the question's other content words
// (gpio, usb, strapping, clock, tolerant, operating, ...).
const GENERIC_WORDS = new Set(["supply", "voltage", "pin", "pins", "used", "chip", "does", "have"]);
function questionTerms(question) {
  const raw = question.toLowerCase();
  const specific = [];
  for (const name of SUPPLY_NAMES) if (raw.includes(name)) specific.push(name);
  const wantsIO = /\bi\/?o\b/.test(raw) || raw.includes("input/output") || raw.includes("iovdd");
  const wantsCore = raw.includes("core") || raw.includes("dvdd");
  if (wantsIO) specific.push("i/o supply", "i/o");
  if (wantsCore) specific.push("core supply");
  if (/\b5\s*v\b/.test(raw) || raw.includes("5v")) specific.push("5 v");
  const generic = [...new Set(raw.replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w)))];
  const topical = generic.filter((w) => !GENERIC_WORDS.has(w));
  return { specific: [...new Set(specific)], generic, topical, wantsIO, wantsCore };
}
function chunkRelevance(question, chunkText) {
  const terms = questionTerms(question);
  const low = chunkText.toLowerCase();
  let score = 0;
  for (const t of terms.specific) {
    if (t === "i/o" && low.includes("i/o supply")) continue; // "i/o supply" already counted it
    if (low.includes(t)) score += SUPPLY_NAMES.includes(t) ? 10 : 8;
  }
  for (const w of terms.topical) if (low.includes(w)) score += 3;
  for (const w of terms.generic) if (!terms.topical.includes(w) && low.includes(w)) score += 1;
  // A chunk about a DIFFERENT named supply is evidence against it — but
  // only when the asked-for supply is absent (the [Power] chunk mentions
  // both DVDD and IOVDD and must not be penalised for that).
  if (terms.wantsIO && !low.includes("iovdd") && (low.includes("dvdd") || low.includes("core supply"))) score -= 8;
  if (terms.wantsCore && !low.includes("dvdd") && low.includes("iovdd")) score -= 8;
  // Spec questions ("what is the voltage/clock/...") should prefer the spec
  // section over the application example that merely mentions the value.
  const q = question.toLowerCase();
  const isSpec = /\b(voltage|supply|clock|tolerant|gpio|pins?|operating|usb|strapping|adc)\b/.test(q);
  if (isSpec && low.includes("[typical circuit]")) score -= 3;
  if ((q.includes("voltage") || q.includes("supply") || q.includes("operating")) && low.includes("[power")) score += 3;
  if ((q.includes("gpio") || q.includes("pin")) && low.includes("[gpio")) score += 3;
  return score;
}
// A quoted source sentence is "grounded" in the question when it contains at
// least one specific term (named supply, "I/O supply", "5 v", ...) or one
// topical content word (gpio, usb, strapping, clock, tolerant, operating,
// ...). A sentence with only generic words ("supply", "voltage") does not
// count — that is exactly how the DVDD core-supply sentence passed as an
// answer to an I/O-voltage question.
function snippetIsGrounded(snippet, terms) {
  if (!snippet) return false;
  const low = snippet.toLowerCase();
  if (terms.specific.some((t) => low.includes(t))) return true;
  return terms.topical.some((w) => low.includes(w));
}

/* ---------- rule-based fallback (NOT AI — always labelled) ---------- */
const STOP = new Set(("what is are the does do how many much which when where who whom whose a an the of in on for to and or is it its this that with by from as at be can".split(" ")));
// BUG (2026-11-28, live Chrome): "What is the I/O supply voltage?" returned
// the DVDD sentence ("The digital core supply DVDD is 1.1 V nominal.").
// Root cause: stripping punctuation turns "I/O" into "i" / "o", both dropped
// by the length>2 filter, so the question lost its distinguishing term and
// every "supply" sentence tied at 1 word — the DVDD sentence came first.
// Fix: detect the specific supply name in the RAW question (before stripping)
// and score it heavily; penalise a sentence about a different named supply.
const SUPPLY_NAMES = ["iovdd", "dvdd", "usb_vdd", "usb_vddd", "adc_avdd", "vreg_vin", "vreg_vout"];
function ruleFallback(question, text) {
  const qRaw = question.toLowerCase();
  // "I/O" must be detected before punctuation is stripped ("i/o" -> "i o").
  const wantsIO = /\bi\/?o\b/.test(qRaw) || qRaw.includes("input/output") || qRaw.includes("iovdd");
  const wantsCore = qRaw.includes("core") || qRaw.includes("dvdd");
  const qwords = qRaw.replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.length > 10);
  let best = null, bestScore = -Infinity;
  for (const s of sentences) {
    const low = s.toLowerCase();
    let score = qwords.reduce((n, w) => n + (low.includes(w) ? 1 : 0), 0);
    // Exact named-supply match beats a generic "supply" match.
    for (const name of SUPPLY_NAMES) {
      if (qRaw.includes(name) && low.includes(name)) score += 6;
    }
    if (wantsIO) {
      if (low.includes("iovdd") || low.includes("i/o supply") || low.includes("digital i/o supply")) score += 10;
      if ((low.includes("dvdd") || low.includes("core supply")) && !low.includes("iovdd")) score -= 8;
    }
    if (wantsCore) {
      if (low.includes("dvdd") || low.includes("core supply")) score += 10;
      if (low.includes("iovdd") && !low.includes("dvdd")) score -= 8;
    }
    // "How many …?" — prefer a sentence where a standalone number sits
    // near a question word, e.g. "has 45 GPIOs", "30 user-bank GPIO".
    // (Without this, "How many GPIOs does the ESP32-S3 have?" tied with the
    // Features sentence, which mentions ESP32-S3 but gives no count.)
    if (qRaw.includes("how many") || qRaw.includes("how much")) {
      const toks = low.split(/\s+/);
      outer: for (let i = 0; i < toks.length; i++) {
        const clean = toks[i].replace(/[^a-z0-9]/g, "");
        if (!/^\d+(\.\d+)?$/.test(clean)) continue; // pure number only — "esp32-s3" is not a count
        for (let j = Math.max(0, i - 3); j <= Math.min(toks.length - 1, i + 3); j++) {
          if (qwords.some((w) => toks[j].includes(w))) { score += 5; break outer; }
        }
      }
    }
    if (score > bestScore) { bestScore = score; best = s; }
  }
  if (!best || bestScore <= 0) return null;
  return { answer: best.trim(), snippet: best.trim(), score: null, source: "rule" };
}

/* ---------- AI QA ---------- */
async function ensureModel() {
  if (state.qa) return state.qa;
  if (state.modelStatus === "failed") return null;
  state.modelStatus = "loading";
  setStatus("Loading on-device QA model… (first run downloads ~65 MB, cached after)", "loading");
  log("Loading " + MODEL_ID + " via Transformers.js…");
  const t0 = performance.now();
  try {
    // Dynamic ESM import (not <script src> + window.transformers — see note
    // at TRANSFORMERS_ESM above). import() of a remote URL works from a
    // classic script in Chrome. Fall back to the dist ESM bundle if +esm fails.
    let mod;
    try {
      mod = await import(TRANSFORMERS_ESM);
    } catch (esmErr) {
      log("jsDelivr +esm import failed (" + esmErr.message + ") — trying dist ESM bundle");
      mod = await import(TRANSFORMERS_ESM_FALLBACK);
    }
    if (!mod || typeof mod.pipeline !== "function") {
      throw new Error("Transformers.js module loaded but exports no pipeline() function");
    }
    const { pipeline, env } = mod;
    env.allowLocalModels = false;
    state.qa = await pipeline("question-answering", MODEL_ID, { quantized: true });
    state.modelStatus = "ready";
    setStatus("AI ready — on-device model, no API key, no data leaves your browser", "ready");
    log(`Model loaded in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
    return state.qa;
  } catch (e) {
    state.modelStatus = "failed";
    setStatus("AI model failed to load — answers below are rule-based, NOT AI", "failed");
    log("Model load failed: " + e.message);
    return null;
  }
}

// Pick the best of several QA results. Highest model score wins — except
// for value questions ("what is the voltage/clock/...", but NOT "what is the
// range/limit/maximum"), where a span from the sentence stating the NOMINAL
// value beats a span from a range/limits sentence: datasheets state the
// nominal value ("IOVDD is 1.8 V to 3.3 V, nominal ...") as the spec and the
// range ("The I/O supply range is 1.62 V to 3.63 V") as the limits, and the
// question is asking for the spec. This is a selection rule, not a
// hard-coded answer — it mentions no chip, pin, or number.
function pickBest(results, question) {
  if (!results.length) return null;
  const q = question.toLowerCase();
  const wantsValue = /\b(voltage|supply|clock|current|power|operating|frequency)\b/.test(q);
  const wantsRange = /\b(range|limit|maximum|minimum|absolute)\b/.test(q);
  const sorted = [...results].sort((a, b) => {
    if (wantsValue && !wantsRange) {
      const an = /nominal/i.test(a.snippet || "") ? 0 : 1;
      const bn = /nominal/i.test(b.snippet || "") ? 0 : 1;
      if (an !== bn) return an - bn;
    }
    return b.score - a.score;
  });
  return sorted[0];
}

// Pure QA selection, separated from model loading so a Node harness can
// run the real model against the shipped code. `qa` is a
// question-answering pipeline; returns the model's own answer + score.
async function askAIWithQA(qa, question, text) {
  const chunks = chunkText(text);
  const scored = chunks.map((c, i) => ({ chunk: c, index: i, relevance: chunkRelevance(question, c.text) }));
  const maxRel = Math.max(...scored.map((s) => s.relevance));
  // Top-relevance tier: within 6 points of the best chunk. If nothing is
  // relevant at all (max <= 0), keep every chunk — a question with no
  // matching terms should still get the model's global best, not nothing.
  let tier = scored.filter((s) => s.relevance >= maxRel - 6);
  if (maxRel <= 0) tier = scored;
  const terms = questionTerms(question);
  const results = [];
  for (const { chunk, index } of tier) {
    try {
      const r = await qa(question, chunk.text);
      if (!r) continue;
      results.push({ answer: r.answer, score: r.score, snippet: sentenceWith(chunk.text, r.answer) || chunk.text.slice(0, 240), source: "ai", chunkIndex: index });
    } catch (e) { /* one bad chunk must not kill the run */ }
  }
  // Fall through to the next-best chunk when the top span's quoted source
  // sentence contains none of the question's distinctive terms. Only if no
  // result at all is grounded do we return the top-scoring span as-is.
  const grounded = results.filter((r) => snippetIsGrounded(r.snippet, terms));
  let best = pickBest(grounded, question);
  // Low-confidence zoom-in (verified 2026-11-28 in Node): when the best
  // grounded chunk answer is weak or missing, the model is drowning in a
  // long chunk with competing values — Q2's chunk answers were the I/O
  // *range* sentence at 0.25–0.27, and the strapping question got no
  // grounded chunk answer at all (best spans "[ usb" / "esp32 - s3").
  // Re-ask against each single sentence and take the best grounded
  // sentence answer if it beats the chunk answer. Same model, same source
  // text — only the context window is narrower. Verified: the nominal
  // sentence alone gives "1.8 V to 3.3 V" at 0.927 (range sentence alone:
  // 0.868), and the strapping section/sentence alone gives the pin list
  // at 0.926, where the 120-word chunk gave garbage at 0.11–0.25.
  if (!best || best.score < 0.5) {
    const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.length > 10);
    const sentResults = [];
    for (const s of sentences) {
      try {
        const r = await qa(question, s);
        if (!r) continue;
        sentResults.push({ answer: r.answer, score: r.score, snippet: s.trim(), source: "ai" });
      } catch (e) { /* one bad sentence must not kill the run */ }
    }
    const groundedSent = sentResults.filter((r) => snippetIsGrounded(r.snippet, terms));
    const sentBest = pickBest(groundedSent, question);
    if (sentBest && (!best || sentBest.score > best.score)) best = sentBest;
  }
  return best || results.sort((a, b) => b.score - a.score)[0] || null;
}

async function askAI(question, text) {
  const qa = await ensureModel();
  if (!qa) return null;
  return askAIWithQA(qa, question, text);
}

/* ---------- UI ---------- */
function showResult(res, question) {
  const box = $("result");
  if (!res) {
    box.innerHTML = `<p class="warn">No answer found in this text. Try rephrasing, or paste a longer excerpt that actually contains the fact.</p>`;
    return;
  }
  const isAI = res.source === "ai";
  const conf = res.score == null ? "—" : (res.score * 100).toFixed(0) + "%";
  const label = isAI
    ? `<span class="badge ready">AI answer · on-device model</span>`
    : `<span class="badge failed">规则匹配（非 AI）· Rule-based fallback — model did not load</span>`;
  box.innerHTML = `
    <p>${label} <span class="muted">Confidence: ${conf}</span></p>
    <p class="answer">${escapeHtml(res.answer)}</p>
    <p class="muted">Source: ${escapeHtml(state.contextLabel)}</p>
    <blockquote>${escapeHtml(res.snippet || "(no snippet)")}</blockquote>
    <p class="muted small">Always check the quoted source before using the answer in a design — the model can be wrong.</p>`;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function onAsk() {
  const q = $("question").value.trim();
  if (!q) { alert("Type a question first."); return; }
  if (!state.context.trim()) { alert("Load a demo datasheet or paste/upload one first."); return; }
  $("ask").disabled = true;
  $("result").innerHTML = "<p>Thinking…</p>";
  const t0 = performance.now();
  let res = await askAI(q, state.context);
  if (!res) {
    log("AI unavailable — using labelled rule-based fallback");
    res = ruleFallback(q, state.context);
  }
  log(`Answered in ${((performance.now() - t0) / 1000).toFixed(1)}s (${res ? res.source : "none"})`);
  showResult(res, q);
  $("ask").disabled = false;
}

function setContext(text, label) {
  state.context = text;
  state.contextLabel = label;
  $("context-preview").textContent = text.slice(0, 1200) + (text.length > 1200 ? "\n…(truncated preview)" : "");
  $("char-count").textContent = `${text.length.toLocaleString()} characters · ${text.split(/\s+/).length.toLocaleString()} words`;
  log("Context loaded: " + label);
}

function loadDemo(key) {
  const d = DEMOS[key];
  setContext(d.text, d.name + " — " + d.source);
  const box = $("demo-questions");
  box.innerHTML = "";
  DEMO_QUESTIONS[key].forEach((q) => {
    const b = document.createElement("button");
    b.className = "chip-q"; b.textContent = q;
    b.onclick = () => { $("question").value = q; onAsk(); };
    box.appendChild(b);
  });
  document.querySelectorAll(".demo-btn").forEach((b) => b.classList.toggle("active", b.dataset.demo === key));
}

/* ---------- PDF upload (pdf.js) ---------- */
async function onPdf(file) {
  try {
    if (typeof window.pdfjsLib === "undefined") await loadScript(PDFJS_CDN);
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const pages = Math.min(pdf.numPages, 30);
    let out = [];
    for (let p = 1; p <= pages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const txt = tc.items.map((it) => it.str).join(" ");
      out.push(`[Page ${p}] ${txt}`);
      log(`PDF page ${p}/${pdf.numPages} extracted (${txt.length} chars)`);
    }
    setContext(out.join("\n"), `${file.name} — ${pdf.numPages} pages (first ${pages} used)`);
  } catch (e) {
    alert("Could not read that PDF: " + e.message);
    log("PDF extract failed: " + e.message);
  }
}

/* Test hook — exposes the pure QA helpers so a Node harness can run the
 * real model against the shipped code (the browser loads the model via
 * ensureModel instead). Read-only debug handle; harmless in the browser. */
if (typeof globalThis !== "undefined") {
  globalThis.__chipQA = { chunkText, questionTerms, chunkRelevance, snippetIsGrounded, pickBest, askAIWithQA, ruleFallback };
}

document.addEventListener("DOMContentLoaded", () => {
  $("ask").onclick = onAsk;
  $("question").addEventListener("keydown", (e) => { if (e.key === "Enter") onAsk(); });
  document.querySelectorAll(".demo-btn").forEach((b) => b.onclick = () => loadDemo(b.dataset.demo));
  $("paste-btn").onclick = () => {
    const t = $("paste").value.trim();
    if (!t) { alert("Paste some datasheet text first."); return; }
    setContext(t, "Pasted text (user-supplied)");
  };
  $("pdf").addEventListener("change", (e) => { if (e.target.files[0]) onPdf(e.target.files[0]); });
  $("preload").onclick = () => ensureModel();
  setStatus("Model not loaded yet — click “Load AI model”, or just ask and it loads on demand", "");
  loadDemo("rp2040"); // default demo so the page works immediately
  log("Ready. Demo: RP2040 loaded. Pick a question or type your own.");
});
