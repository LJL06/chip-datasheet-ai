/* Chip Datasheet AI — SLAY HACKS prototype scaffold.
 * No backend, no API key, no secrets. All AI runs on-device in the browser
 * with Transformers.js (Xenova/distilbert-base-uncased-distilled-squad,
 * quantized). If the model cannot load, answers come from a rule-based
 * keyword fallback that is ALWAYS labelled as such — never as an AI answer.
 */
const MODEL_ID = "Xenova/distilbert-base-uncased-distilled-squad";
const PDFJS_CDN = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
const TRANSFORMERS_CDN = "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js";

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
  return m ? m[0].trim() : "";
}

/* ---------- rule-based fallback (NOT AI — always labelled) ---------- */
const STOP = new Set(("what is are the does do how many much which when where who whom whose a an the of in on for to and or is it its this that with by from as at be can".split(" ")));
function ruleFallback(question, text) {
  const qwords = question.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.length > 10);
  let best = null, bestScore = 0;
  for (const s of sentences) {
    const low = s.toLowerCase();
    const score = qwords.reduce((n, w) => n + (low.includes(w) ? 1 : 0), 0);
    if (score > bestScore) { bestScore = score; best = s; }
  }
  if (!best || bestScore === 0) return null;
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
    if (typeof window.transformers === "undefined") await loadScript(TRANSFORMERS_CDN);
    const { pipeline, env } = window.transformers;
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

async function askAI(question, text) {
  const qa = await ensureModel();
  if (!qa) return null;
  const chunks = chunkText(text);
  let best = null;
  for (const c of chunks) {
    try {
      const r = await qa(question, c.text);
      if (r && (!best || r.score > best.score)) {
        best = { answer: r.answer, score: r.score, snippet: sentenceWith(c.text, r.answer) || c.text.slice(0, 240), source: "ai" };
      }
    } catch (e) { /* one bad chunk must not kill the run */ }
  }
  return best;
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
