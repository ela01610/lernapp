'use strict';
(() => {
/* =========================================================
   Lernapp – Web-App für iPad (GitHub Pages)
   Alle Daten bleiben lokal auf dem Gerät (IndexedDB).
   ========================================================= */

// ---------- Hilfsfunktionen ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const todayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return todayStr(d); };
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
const fmtDate = s => parseDate(s).toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtLong = s => parseDate(s).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const toMin = t => { const [h, m] = String(t || '09:00').split(':').map(Number); return h * 60 + (m || 0); };
const fromMin = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const fmtNum = n => Number(n).toLocaleString('de-AT', { maximumFractionDigits: 1 });
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WD_ORDER = [1, 2, 3, 4, 5, 6, 0];
const INTERVALS = [0, 1, 3, 7, 14, 30];
const OLD_COLORS = ['#2563eb', '#e11d48', '#0d9488', '#d97706', '#7c3aed', '#059669', '#db2777', '#475569', '#0891b2', '#65a30d'];
const COLORS = ['#2c5d84', '#2a8c80', '#a87b4f', '#7f7a6c', '#c0392b', '#5b7f3a', '#8a5a9e', '#3d3128', '#4f8fb8', '#c2883a'];
const MODELS = [
  ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (empfohlen)'],
  ['claude-opus-5-5', 'Claude Opus 5.5 (beste Qualität, teurer)'],
  ['claude-haiku-5-5', 'Claude Haiku 5.5 (schnell, günstig)']
];
const LIBS = {
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  zip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  mammoth: 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js'
};
const AMOUNTS = { wenig: { fc: 15, mc: 8, op: 4 }, normal: { fc: 28, mc: 15, op: 8 }, viel: { fc: 45, mc: 25, op: 12 } };

// ---------- Speicher (IndexedDB mit Fallback) ----------
const Store = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      try {
        const r = indexedDB.open('lernapp', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => { this.db = r.result; res(); };
        r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    });
  },
  get(k) {
    if (!this.db) { try { return Promise.resolve(JSON.parse(localStorage.getItem('lernapp-' + k))); } catch (e) { return Promise.resolve(null); } }
    return new Promise((res, rej) => { const t = this.db.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); });
  },
  set(k, v) {
    if (!this.db) { try { localStorage.setItem('lernapp-' + k, JSON.stringify(v)); } catch (e) { } return Promise.resolve(); }
    return new Promise((res, rej) => { const tx = this.db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
  }
};

function defaultState() {
  return {
    v: 1,
    subjects: [
      { id: 'bwl', name: 'BWL', color: COLORS[0], examDate: '', workload: 25 },
      { id: 'vwl', name: 'VWL', color: COLORS[1], examDate: '', workload: 25 },
      { id: 'mkt', name: 'Marketing', color: COLORS[2], examDate: '', workload: 20 }
    ],
    docs: [], cards: [], mcs: [], opens: [], exams: [], currentExam: null,
    plan: { sessions: [], settings: { start: todayStr(), days: [1, 2, 3, 4, 5], hours: 4, startTime: '09:00', sessionMin: 90, breakMin: 15, reviewDays: 2 }, publishedAt: null },
    settings: { apiKey: '', model: MODELS[0][0], amount: 'normal', swapSwipe: false, ghToken: '', ghOwner: '', ghRepo: '', ghPath: 'lernplan.ics', autoPublish: true }
  };
}
let S = defaultState();
let saveTimer = null;
function save(now) {
  clearTimeout(saveTimer);
  const run = () => Store.set('state', S).catch(e => toast('Speichern fehlgeschlagen: ' + e.message));
  if (now) return run();
  saveTimer = setTimeout(run, 300);
  return Promise.resolve();
}

// ---------- UI-Helfer ----------
let toastTimer;
function toast(msg, ms = 3200) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
let busyCtrl = null, wakeLock = null;
function busy(text) {
  busyCtrl = new AbortController();
  $('#busyText').textContent = text; $('#busySub').textContent = ''; $('#busy').hidden = false;
  try { navigator.wakeLock?.request('screen').then(w => { wakeLock = w; }).catch(() => { }); } catch (e) { }
  return busyCtrl;
}
const busyText = (t, sub = '') => { $('#busyText').textContent = t; $('#busySub').textContent = sub; };
const busySub = sub => { $('#busySub').textContent = sub; };
function unbusy() { $('#busy').hidden = true; busyCtrl = null; try { wakeLock?.release(); } catch (e) { } wakeLock = null; }
$('#busyCancel').onclick = () => { busyCtrl?.abort(); unbusy(); toast('Abgebrochen.'); };
function showError(e) {
  if (e && e.name === 'AbortError') return;
  console.error(e);
  toast('Fehler: ' + (e?.message || e), 7000);
}
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Kopiert.'); }
  catch (e) { toast('Kopieren nicht möglich – bitte manuell markieren.'); }
}
const loaded = {};
function loadScript(src) {
  if (!loaded[src]) loaded[src] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.onload = res;
    s.onerror = () => { delete loaded[src]; rej(new Error('Bibliothek konnte nicht geladen werden (Internet?)')); };
    document.head.appendChild(s);
  });
  return loaded[src];
}
function md(text) {
  try {
    if (window.marked && window.DOMPurify) return DOMPurify.sanitize(marked.parse(String(text || '')), { FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'], FORBID_ATTR: ['style'] });
  } catch (e) { console.warn(e); }
  return `<pre style="white-space:pre-wrap">${esc(text)}</pre>`;
}
const subj = id => S.subjects.find(s => s.id === id) || { id, name: 'Unbekannt', color: '#888' };
const docById = id => S.docs.find(d => d.id === id);
const subjOptions = (sel, withAll) => (withAll ? `<option value="">Alle Fächer</option>` : '') + S.subjects.map(s => `<option value="${esc(s.id)}"${s.id === sel ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
const docOptions = (subjectId, sel) => `<option value="">Alle Lerneinheiten</option>` + S.docs.filter(d => !subjectId || d.subjectId === subjectId).map(d => `<option value="${esc(d.id)}"${d.id === sel ? ' selected' : ''}>${esc(d.name)}</option>`).join('');
function gradeOf(p) {
  if (p >= 87.5) return '1 – Sehr gut';
  if (p >= 75) return '2 – Gut';
  if (p >= 62.5) return '3 – Befriedigend';
  if (p >= 50) return '4 – Genügend';
  return '5 – Nicht genügend';
}

// ---------- Claude API ----------
const SYS = 'Du bist ein erfahrener Tutor und Prüfer an einer Wirtschaftsuniversität (BWL, VWL, Marketing, Rechnungswesen, Finanzierung usw.). Du schreibst auf Deutsch (österreichische Hochschule), präzise, fachlich korrekt und prüfungsorientiert. Du hältst dich eng an die bereitgestellten Unterlagen und erfindest keine Inhalte.';

async function claude(content, { system = SYS, max_tokens = 8000, signal, onText } = {}) {
  const key = (S.settings.apiKey || '').trim();
  if (!key) throw new Error('Kein API-Schlüssel hinterlegt (Einstellungen).');
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', signal,
    headers: {
      'content-type': 'application/json', 'x-api-key': key,
      'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({ model: S.settings.model, max_tokens, system, stream: true, messages: [{ role: 'user', content }] })
  });
  if (!r.ok) {
    const data = await r.json().catch(() => ({}));
    const m = data?.error?.message || `HTTP ${r.status}`;
    if (r.status === 401) throw new Error('API-Schlüssel ungültig. Bitte in den Einstellungen prüfen.');
    if (r.status === 429) throw new Error('Zu viele Anfragen (Rate-Limit). Bitte kurz warten und erneut versuchen.');
    if (r.status === 529 || r.status === 503) throw new Error('Der KI-Dienst ist gerade überlastet. Bitte später erneut versuchen.');
    if (/credit|balance|billing/i.test(m)) throw new Error('Kein Guthaben im Anthropic-Konto. Bitte unter console.anthropic.com aufladen.');
    if (/too large|exceeds|too long|maximum/i.test(m)) throw new Error('Die Unterlagen sind zu groß für eine Anfrage. Bitte in kleinere Teile aufteilen. (' + m + ')');
    throw new Error(m);
  }
  const reader = r.body.getReader(); const dec = new TextDecoder();
  let buf = '', text = '', stop = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const ev = buf.slice(0, i); buf = buf.slice(i + 2);
      const line = ev.split('\n').find(l => l.startsWith('data:'));
      if (!line) continue;
      let d; try { d = JSON.parse(line.slice(5)); } catch (e) { continue; }
      if (d.type === 'content_block_delta' && d.delta?.type === 'text_delta') { text += d.delta.text; onText && onText(text); }
      else if (d.type === 'message_delta') stop = d.delta?.stop_reason || stop;
      else if (d.type === 'error') throw new Error(d.error?.message || 'Fehler im KI-Stream');
    }
  }
  return { text, truncated: stop === 'max_tokens' };
}

function closeJSON(s) {
  // schneidet abgebrochenes JSON hinter dem letzten vollständigen Objekt ab und schließt Klammern
  let lastEnd = -1, inStr = false, escp = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '}' || c === ']') lastEnd = i;
  }
  if (lastEnd < 0) return s;
  const cut = s.slice(0, lastEnd + 1);
  const stack = []; inStr = false; escp = false;
  for (const c of cut) {
    if (inStr) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '{' || c === '[') stack.push(c); else if (c === '}' || c === ']') stack.pop();
  }
  return cut + stack.reverse().map(c => (c === '{' ? '}' : ']')).join('');
}
function parseJSON(text) {
  let t = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = t.indexOf('{'); if (a > 0) t = t.slice(a);
  try { return JSON.parse(t); } catch (e) { }
  const b = t.lastIndexOf('}'); if (b > 0) { try { return JSON.parse(t.slice(0, b + 1)); } catch (e) { } }
  try { return JSON.parse(closeJSON(t)); } catch (e) { }
  throw new Error('Die Antwort der KI konnte nicht gelesen werden. Bitte erneut versuchen.');
}

// ---------- Dateien lesen ----------
function blobToB64(blob) {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });
}
async function imageBlock(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Bild konnte nicht gelesen werden')); i.src = url; });
    const max = 1568; let w = img.naturalWidth, h = img.naturalHeight;
    const sc = Math.min(1, max / Math.max(w, h)); w = Math.max(1, Math.round(w * sc)); h = Math.max(1, Math.round(h * sc));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
    return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] } };
  } finally { URL.revokeObjectURL(url); }
}
async function loadPdf() {
  await loadScript(LIBS.pdf);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker;
  return window.pdfjsLib;
}
async function pdfText(pdf, name) {
  const out = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    busySub(`${name}: Seite ${p} von ${pdf.numPages}`);
    const tc = await (await pdf.getPage(p)).getTextContent();
    out.push(`--- Seite ${p} ---\n` + tc.items.map(i => i.str + (i.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').trim());
  }
  return out.join('\n\n');
}
function xmlParagraphs(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  return [...doc.getElementsByTagName('a:p')].map(p => [...p.getElementsByTagName('a:t')].map(t => t.textContent).join('')).filter(s => s.trim()).join('\n');
}
async function readPptx(file, maxImages) {
  await loadScript(LIBS.zip);
  const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
  const num = n => +(n.match(/(\d+)\.xml$/) || [0, 0])[1];
  const slides = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b));
  const out = [];
  for (const n of slides) {
    const i = num(n);
    busySub(`${file.name}: Folie ${i} von ${slides.length}`);
    let txt = xmlParagraphs(await zip.file(n).async('string'));
    const rel = zip.file(`ppt/slides/_rels/slide${i}.xml.rels`);
    if (rel) {
      const m = (await rel.async('string')).match(/Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/);
      const nf = m && zip.file('ppt/notesSlides/' + m[1]);
      if (nf) { const notes = xmlParagraphs(await nf.async('string')).replace(/^\d+$/m, '').trim(); if (notes) txt += `\n[Notizen] ${notes}`; }
    }
    out.push(`--- Folie ${i} ---\n${txt || '(nur Grafik)'}`);
  }
  const images = [];
  if (maxImages > 0) {
    const media = Object.keys(zip.files).filter(n => /^ppt\/media\/.+\.(png|jpe?g)$/i.test(n));
    const withSize = [];
    for (const n of media) { const b = await zip.file(n).async('blob'); if (b.size > 25000) withSize.push(b); }
    withSize.sort((a, b) => b.size - a.size);
    for (const b of withSize.slice(0, Math.min(12, maxImages))) {
      try { images.push(await imageBlock(new Blob([b], { type: /png/i.test(b.type) ? 'image/png' : 'image/jpeg' }))); } catch (e) { }
    }
  }
  return { text: out.join('\n\n'), images };
}
async function buildSource(files) {
  const blocks = [], texts = []; let imgCount = 0, bytes = 0;
  for (const f of files) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    busyText(`Lese ${f.name} …`);
    if (ext === 'pdf') {
      const buf = await f.arrayBuffer();
      let pages = 0, text = '';
      try {
        const lib = await loadPdf();
        const pdf = await lib.getDocument({ data: buf.slice(0) }).promise;
        pages = pdf.numPages;
        if (f.size > 18e6 || pages > 90) text = await pdfText(pdf, f.name);
      } catch (e) { console.warn('pdf.js', e); }
      if (text) texts.push(`=== Datei: ${f.name} (Text aus ${pages} Seiten) ===\n${text}`);
      else { const data = await blobToB64(new Blob([buf])); bytes += data.length; blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data }, title: f.name }); }
    } else if (ext === 'pptx') {
      const r = await readPptx(f, 40 - imgCount);
      texts.push(`=== Datei: ${f.name} (PowerPoint) ===\n${r.text}`);
      if (r.images.length) { blocks.push({ type: 'text', text: `Abbildungen aus ${f.name}:` }); r.images.forEach(b => { bytes += b.source.data.length; blocks.push(b); imgCount++; }); }
    } else if (ext === 'docx') {
      await loadScript(LIBS.mammoth);
      const r = await window.mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() });
      texts.push(`=== Datei: ${f.name} (Word) ===\n${r.value}`);
    } else if (['txt', 'md', 'csv'].includes(ext)) {
      texts.push(`=== Datei: ${f.name} ===\n${await f.text()}`);
    } else if ((f.type || '').startsWith('image/') || ['png', 'jpg', 'jpeg', 'heic', 'heif', 'webp', 'gif'].includes(ext)) {
      if (imgCount >= 40) { toast('Maximal 40 Bilder pro Lerneinheit – Rest übersprungen.'); continue; }
      const b = await imageBlock(f); bytes += b.source.data.length;
      blocks.push({ type: 'text', text: `Bild: ${f.name}` }); blocks.push(b); imgCount++;
    } else if (['ppt', 'doc'].includes(ext)) {
      throw new Error(`${f.name}: Das alte Format .${ext} wird nicht unterstützt. Bitte als .${ext}x oder PDF speichern.`);
    } else throw new Error(`${f.name}: Dateityp wird nicht unterstützt.`);
  }
  if (texts.length) {
    let t = texts.join('\n\n');
    if (t.length > 450000) { t = t.slice(0, 450000) + '\n[… gekürzt, Unterlagen zu lang]'; toast('Sehr lange Unterlagen – der Text wurde gekürzt. Tipp: in Kapitel aufteilen.', 6000); }
    blocks.push({ type: 'text', text: t });
  }
  if (!blocks.length) throw new Error('In den Dateien wurde kein Inhalt gefunden.');
  if (bytes > 28e6) throw new Error('Die Dateien sind zusammen zu groß (max. ca. 20 MB). Bitte in mehrere Lerneinheiten aufteilen.');
  blocks[blocks.length - 1].cache_control = { type: 'ephemeral' };
  return blocks;
}

// ---------- Prompts ----------
function summaryPrompt(subject, name) {
  return `Erstelle aus den obigen Unterlagen (Fach: ${subject}, Lerneinheit: „${name}“) eine GENAUE, vollständige Lernzusammenfassung auf Deutsch.

Anforderungen:
- Beginne mit „# ${name}“ und einem kurzen Absatz „Worum geht es?“.
- Gliedere mit ## und ### entlang der Themen der Unterlagen (Reihenfolge der Folien/Kapitel beibehalten).
- Alle Definitionen, Fachbegriffe (**fett**), Modelle, Formeln (als Klartext, z. B. „Deckungsbeitrag = Erlös − variable Kosten“), Rechenwege und Beispiele übernehmen.
- Diagramme, Grafiken und Tabellen der Folien in Worten erklären (Achsen, Aussage, Zusammenhang); Tabellen gern als Markdown-Tabelle.
- Zusammenhänge und Unterschiede zwischen Konzepten herausarbeiten (z. B. Vergleichstabellen).
- Nach jedem Hauptabschnitt ein Zitatblock „> **Merke:** …“ mit den Kernaussagen.
- Am Ende: „## Prüfungsrelevante Punkte“ (Aufzählung) und „## Begriffe kompakt“ (Begriff – Kurzdefinition).
- Nichts erfinden. Kurze Ergänzungen zum Verständnis kennzeichnen mit „(Ergänzung)“.
Gib nur die Markdown-Zusammenfassung aus.`;
}
function questionPrompt(subject, amount, avoid) {
  const a = AMOUNTS[amount] || AMOUNTS.normal;
  return `Erstelle aus den obigen Unterlagen (Fach: ${subject}) Lernmaterial auf Deutsch:
- ${a.fc} Karteikarten (Frage → kurze, präzise Antwort in 1–3 Sätzen; Definitionen, Formeln, Unterschiede, Beispiele, Zusammenhänge)
- ${a.mc} Multiple-Choice-Fragen auf Prüfungsniveau mit genau 4 Antwortoptionen, genau EINE richtig, plausible Distraktoren, richtige Position variieren, kurze Erklärung warum richtig/falsch
- ${a.op} offene Prüfungsfragen („Erklären Sie …“, „Vergleichen Sie …“, „Berechnen Sie …“, „Beurteilen Sie …“) mit vollständiger Musterlösung und Punktzahl (2–10)
Jede Frage bekommt ein kurzes Thema (topic, 1–4 Wörter), passend zu den Kapiteln. Decke alle Kapitel ab.${avoid ? `\nVermeide diese bereits vorhandenen Fragen:\n${avoid}` : ''}

Antworte AUSSCHLIESSLICH mit gültigem JSON (kein Text davor oder danach, kein Codeblock) in dieser Form:
{"topics":["…"],"flashcards":[{"q":"…","a":"…","topic":"…"}],"mc":[{"q":"…","options":["…","…","…","…"],"correct":0,"explanation":"…","topic":"…"}],"open":[{"q":"…","answer":"…","points":6,"topic":"…"}]}`;
}
function addQuestions(doc, q) {
  const t = todayStr(); let n = 0;
  (q.flashcards || []).forEach(c => { if (c && c.q && c.a) { S.cards.push({ id: uid(), docId: doc.id, subjectId: doc.subjectId, q: String(c.q), a: String(c.a), topic: String(c.topic || ''), box: 0, due: t, right: 0, wrong: 0 }); n++; } });
  (q.mc || []).forEach(m => {
    if (!m || !m.q || !Array.isArray(m.options) || m.options.length < 2) return;
    const correct = Math.max(0, Math.min(m.options.length - 1, parseInt(m.correct, 10) || 0));
    S.mcs.push({ id: uid(), docId: doc.id, subjectId: doc.subjectId, q: String(m.q), options: m.options.map(String), correct, explanation: String(m.explanation || ''), topic: String(m.topic || ''), right: 0, wrong: 0 }); n++;
  });
  (q.open || []).forEach(o => { if (o && o.q) { S.opens.push({ id: uid(), docId: doc.id, subjectId: doc.subjectId, q: String(o.q), answer: String(o.answer || ''), points: Math.max(1, parseFloat(o.points) || 4), topic: String(o.topic || '') }); n++; } });
  if (Array.isArray(q.topics)) doc.topics = [...new Set([...(doc.topics || []), ...q.topics.map(String)])];
  return n;
}

// ---------- Navigation ----------
const IC = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  faecher: '<svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>',
  lernen: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M8 7h7M8 11h7"/></svg>',
  karten: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/></svg>',
  ueben: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/></svg>',
  pruefung: '<svg viewBox="0 0 24 24"><path d="M9 4h6v3H9z"/><path d="M9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3"/><path d="M9 13l2 2 4-4"/></svg>',
  plan: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h3M7 17h6"/></svg>',
  einstellungen: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
};
const NAV = [['home', 'Übersicht'], ['faecher', 'Upload & Fächer'], ['lernen', 'Zusammen&shy;fassungen'], ['karten', 'Karteikarten'], ['ueben', 'Fragen üben'], ['pruefung', 'Testprüfung'], ['plan', 'Lernplan'], ['einstellungen', 'Einstellungen']];
const main = $('#main');
let view = 'home';
function renderNav() {
  const due = S.cards.filter(c => c.due <= todayStr()).length;
  $('#nav').innerHTML = `<div class="brand">Lern<span>app</span></div>` + NAV.map(([id, label]) =>
    `<a href="#${id}" class="${id === view ? 'on' : ''}">${IC[id]}<span>${label}</span>${id === 'karten' && due ? `<em class="badge">${due}</em>` : ''}</a>`).join('');
}
function route() {
  const v = (location.hash.slice(1) || 'home');
  view = VIEWS[v] ? v : 'home';
  if (view !== 'karten') cs = null;
  if (view !== 'ueben') ps = null;
  if (S.currentExam && view === 'pruefung') examView = null;
  clearInterval(examTimer);
  renderNav();
  VIEWS[view]();
  window.scrollTo(0, 0);
}
function rerender() { renderNav(); VIEWS[view](); }
const go = v => { if (location.hash === '#' + v) route(); else location.hash = v; };

// Event-Delegation
const ACT = {};
main.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b || !main.contains(b)) return;
  const fn = ACT[b.dataset.act];
  if (fn) { e.preventDefault(); Promise.resolve(fn(b, e)).catch(showError); }
});
main.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.subj && el.dataset.field) {
    const s = S.subjects.find(x => x.id === el.dataset.subj); if (!s) return;
    s[el.dataset.field] = el.type === 'number' ? Math.max(1, +el.value || 1) : el.value;
    save(); toast('Gespeichert.', 1400);
  }
  const fn = el.dataset.change && CHG[el.dataset.change];
  if (fn) Promise.resolve(fn(el, e)).catch(showError);
});
const CHG = {};
ACT.go = b => go(b.dataset.to);

const VIEWS = {};

// =========================================================
// ÜBERSICHT
// =========================================================
VIEWS.home = () => {
  const t = todayStr();
  const h = new Date().getHours();
  const hello = h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend';
  const todays = S.plan.sessions.filter(s => s.date === t).sort((a, b) => (a.allDay ? -1 : 0) || String(a.start).localeCompare(String(b.start)));
  const due = S.cards.filter(c => c.due <= t).length;
  const upcoming = S.subjects.filter(s => s.examDate && s.examDate >= t).sort((a, b) => a.examDate.localeCompare(b.examDate));
  const last = S.exams[S.exams.length - 1];
  const next = upcoming[0];
  main.innerHTML = `
  ${!S.docs.length ? `<div class="notice">So startest du: Folien im Claude-Chat in ein Lernpaket umwandeln lassen und unter <a href="#faecher">Upload &amp; Fächer</a> importieren.</div>` : ''}
  <header class="hero">
    <div><p class="kicker">${esc(fmtLong(t))}</p><h1>${hello}!</h1>
    <p class="lead">${todays.filter(s => !s.allDay).length ? `Heute stehen ${todays.filter(s => !s.allDay).length} Lerneinheiten auf dem Plan.` : 'Heute ist nichts eingeplant.'} ${due ? `${due} Karteikarten sind fällig.` : ''}</p></div>
    <div class="hero-actions">
      <button class="btn primary" data-act="startDue"${due ? '' : ' disabled'}>Fällige Karten lernen</button>
      <button class="btn" data-act="go" data-to="faecher">Unterlagen hochladen</button>
    </div>
  </header>
  <section class="tiles">
    <div class="tile"><b>${due}</b><span>Karten fällig</span></div>
    <div class="tile"><b>${S.docs.length}</b><span>Lerneinheiten</span></div>
    <div class="tile"><b>${next ? daysBetween(t, next.examDate) : '–'}</b><span>${next ? `Tage bis ${esc(next.name)}` : 'Keine Prüfung eingetragen'}</span></div>
    <div class="tile"><b>${last ? Math.round(last.pct) + ' %' : '–'}</b><span>${last ? 'Letzte Testprüfung' : 'Noch keine Testprüfung'}</span></div>
  </section>
  <section class="grid2">
    <div class="panel"><h2>Heute</h2>
      ${todays.length ? `<ul class="list">${todays.map(sessRow).join('')}</ul>` : `<p class="muted">Kein Eintrag. <a href="#plan">Lernplan erstellen</a></p>`}
    </div>
    <div class="panel"><h2>Prüfungen</h2>
      ${upcoming.length ? `<ul class="list">${upcoming.map(s => {
        const days = daysBetween(t, s.examDate);
        const cards = S.cards.filter(c => c.subjectId === s.id);
        const known = cards.length ? Math.round(cards.filter(c => c.box >= 2).length / cards.length * 100) : 0;
        return `<li style="--c:${esc(s.color)}"><i class="dot"></i><div class="grow"><div class="spread"><strong>${esc(s.name)}</strong><span class="time">${days === 0 ? 'Heute!' : `in ${days} Tag${days === 1 ? '' : 'en'}`}</span></div>
          <div class="bar" style="margin-top:6px"><i style="width:${known}%"></i></div><span class="muted small">${known} % der Karten sicher · ${esc(fmtDate(s.examDate))}</span></div></li>`;
      }).join('')}</ul>` : `<p class="muted">Trage Prüfungstermine unter <a href="#faecher">Upload &amp; Fächer</a> ein.</p>`}
    </div>
  </section>
  ${last && last.weaknesses?.length ? `<section class="weak"><h2>Zuletzt offen geblieben (${esc(subj(last.subjectId).name)})</h2><ol>${last.weaknesses.slice(0, 4).map(w => `<li><b>${esc(w.thema)}</b>${esc(w.was)}</li>`).join('')}</ol></section>` : ''}`;
};
function sessRow(s) {
  const sb = subj(s.subjectId);
  return `<li style="--c:${esc(sb.color)}"><input type="checkbox" data-change="toggleSession" data-id="${esc(s.id)}"${s.done ? ' checked' : ''} aria-label="Erledigt">
    <div class="grow${s.done ? ' done-text' : ''}"><strong>${esc(s.title)}</strong><br><span class="muted small">${esc(sb.name)}</span></div>
    <span class="time">${s.allDay ? 'ganztägig' : `${esc(s.start)}–${esc(s.end)}`}</span></li>`;
}
CHG.toggleSession = el => { const s = S.plan.sessions.find(x => x.id === el.dataset.id); if (s) { s.done = el.checked; save(); el.closest('li,.sess')?.querySelector('.grow')?.classList.toggle('done-text', el.checked); } };
ACT.startDue = () => { cardFilter = { subjectId: '', docId: '', mode: 'due', topics: null }; go('karten'); setTimeout(() => ACT.startCards(), 0); };

// =========================================================
// FÄCHER & UPLOAD
// =========================================================
let pendingFiles = [];
VIEWS.faecher = () => {
  main.innerHTML = `
  <h1>Upload &amp; Fächer</h1>
  <section class="panel" style="border:2px solid var(--ink)">
    <h2>Lernpaket aus dem Claude-Chat importieren</h2>
    <ol class="steps" style="margin-top:-4px">
      <li>Fach und Namen wählen, dann <b>„Auftrag für Claude kopieren“</b> antippen.</li>
      <li>In der Claude-App einen neuen Chat öffnen, deine Folien/PDFs/Fotos anhängen, den Auftrag einfügen und absenden.</li>
      <li>Die Datei <b>Lernpaket.json</b> in „Dateien“ sichern und hier auswählen – oder den JSON-Text kopieren und unten einfügen.</li>
    </ol>
    <div class="form-row">
      <label>Fach<select id="impSubj">${subjOptions(S.lastSubject || S.subjects[0]?.id)}</select></label>
      <label>Name der Lerneinheit<input id="impName" type="text" placeholder="z. B. Kapitel 3 – Kostenrechnung"></label>
      <button class="btn accent" data-act="copyPrompt">Auftrag für Claude kopieren</button>
    </div>
    <label class="drop" style="min-height:96px"><input type="file" id="impFile" multiple><span>Lernpaket-Datei (.json) auswählen</span></label>
    <details style="margin-top:10px"><summary>Stattdessen Text einfügen</summary>
      <textarea id="impText" placeholder='{"lernapp":"paket", …}' spellcheck="false" autocapitalize="off"></textarea>
      <div class="row" style="margin-top:10px"><button class="btn primary" data-act="importText">Importieren</button></div>
    </details>
  </section>
  <${S.settings.apiKey ? 'section' : 'details'} class="panel">
    ${S.settings.apiKey ? '<h2>Unterlagen direkt analysieren</h2>' : '<summary>Unterlagen direkt in der App analysieren (nur mit KI-Schlüssel)</summary>'}
    <p class="muted" style="margin-top:-6px">PDF, PowerPoint (.pptx), Word (.docx) oder Fotos/Bilder (PNG, JPG, HEIC). Mehrere Dateien werden zu <b>einer</b> Lerneinheit zusammengefasst.</p>
    <div class="form-row">
      <label>Fach<select id="upSubj">${subjOptions(S.lastSubject || S.subjects[0]?.id)}</select></label>
      <label>Name der Lerneinheit<input id="upName" type="text" placeholder="z. B. Kapitel 3 – Kostenrechnung"></label>
    </div>
    <label class="drop" id="drop"><input type="file" id="upFiles" multiple accept=".pdf,.pptx,.docx,.txt,.md,image/*"><span id="dropText">Dateien auswählen oder hierher ziehen</span></label>
    <ul class="filelist" id="fileList"></ul>
    <div class="form-row">
      <label>Menge an Fragen<select id="upAmount">${Object.keys(AMOUNTS).map(k => `<option value="${k}"${k === S.settings.amount ? ' selected' : ''}>${k[0].toUpperCase() + k.slice(1)} (${AMOUNTS[k].fc} Karten, ${AMOUNTS[k].mc} MC, ${AMOUNTS[k].op} offen)</option>`).join('')}</select></label>
      <button class="btn primary" data-act="analyze" style="flex:1 1 260px">Analysieren &amp; Lernmaterial erstellen</button>
    </div>
  </${S.settings.apiKey ? 'section' : 'details'}>
  ${S.subjects.map(subjectPanel).join('')}
  <section class="panel"><h2>Neues Fach</h2>
    <div class="form-row"><label>Name<input id="newSubj" type="text" placeholder="z. B. Rechnungswesen, Statistik, Recht"></label><button class="btn" data-act="addSubject">Fach hinzufügen</button></div>
  </section>`;
  pendingFiles = [];
  $('#impFile').addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = '';
    for (const f of files) { try { await importPackages(await f.text(), f.name); } catch (err) { showError(err); } }
  });
  const inp = $('#upFiles'), drop = $('#drop');
  inp.addEventListener('change', () => { pendingFiles = [...inp.files]; showFiles(); });
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); pendingFiles = [...e.dataTransfer.files]; showFiles(); });
};
function showFiles() {
  $('#dropText').textContent = pendingFiles.length ? `${pendingFiles.length} Datei(en) gewählt – tippen zum Ändern` : 'Dateien auswählen oder hierher ziehen';
  $('#fileList').innerHTML = pendingFiles.map(f => `<li>📄 ${esc(f.name)} <span class="muted">(${fmtNum(f.size / 1048576)} MB)</span></li>`).join('');
  if (pendingFiles.length && !$('#upName').value) $('#upName').value = pendingFiles[0].name.replace(/\.[^.]+$/, '');
}
function subjectPanel(s) {
  const docs = S.docs.filter(d => d.subjectId === s.id);
  return `<section class="panel subj" style="--c:${esc(s.color)}">
    <div class="subj-head"><h2><i class="dot"></i>${esc(s.name)}</h2>
      <div class="subj-fields">
        <label>Prüfungstermin<input type="date" value="${esc(s.examDate || '')}" data-subj="${esc(s.id)}" data-field="examDate"></label>
        <label>Lernaufwand (Std.)<input type="number" min="1" max="500" value="${esc(s.workload)}" data-subj="${esc(s.id)}" data-field="workload"></label>
        <button class="btn ghost small" data-act="renameSubject" data-id="${esc(s.id)}">Umbenennen</button>
        <button class="btn ghost small danger" data-act="delSubject" data-id="${esc(s.id)}">Löschen</button>
      </div></div>
    ${docs.length ? `<ul class="docs">${docs.map(d => {
      const nc = S.cards.filter(c => c.docId === d.id).length, nm = S.mcs.filter(c => c.docId === d.id).length, no = S.opens.filter(c => c.docId === d.id).length;
      return `<li><div><strong>${esc(d.name)}</strong><span class="muted small">${nc} Karten · ${nm} MC · ${no} offen · ${esc(fmtDate(d.created.slice(0, 10)))}</span></div>
        <div class="row-actions">
          <button class="btn small" data-act="openDoc" data-id="${esc(d.id)}">Lesen</button>
          <button class="btn small" data-act="cardsDoc" data-id="${esc(d.id)}">Karten</button>
          <button class="btn small" data-act="moreQ" data-id="${esc(d.id)}">+ Fragen</button>
          <button class="btn small ghost" data-act="renameDoc" data-id="${esc(d.id)}">Umbenennen</button>
          <button class="btn small ghost danger" data-act="delDoc" data-id="${esc(d.id)}">Löschen</button>
        </div></li>`;
    }).join('')}</ul>` : `<p class="muted" style="margin:0">Noch keine Unterlagen in diesem Fach.</p>`}
  </section>`;
}
function chatPrompt(subject, name) {
  const a = AMOUNTS[S.settings.amount] || AMOUNTS.normal;
  return `Erstelle aus den angehängten Unterlagen ein Lernpaket für meine Lernapp.
Fach: ${subject}
Lerneinheit: ${name || '(passenden Namen aus den Unterlagen wählen)'}

Gib das Ergebnis als Datei „Lernpaket.json“ aus. Falls du keine Datei erstellen kannst, gib es als EINEN JSON-Codeblock aus, ohne weiteren Text darin.

Format (genau diese Schlüssel):
{"lernapp":"paket","version":1,"fach":"${subject}","name":"…","quellen":["Dateinamen"],"topics":["Thema 1","…"],
"summary":"Zusammenfassung als Markdown",
"flashcards":[{"q":"Frage","a":"Antwort","topic":"Thema"}],
"mc":[{"q":"Frage","options":["A","B","C","D"],"correct":0,"explanation":"Warum","topic":"Thema"}],
"open":[{"q":"Frage","answer":"Musterlösung","points":6,"topic":"Thema"}]}

Anforderungen:
1. summary: GENAUE, vollständige Lernzusammenfassung auf Deutsch (Uni-Niveau, Wirtschaftsstudium). Beginnt mit „# Name“ und einem kurzen Absatz „Worum geht es?“. Gliederung mit ## und ### entlang der Folien/Kapitel. Alle Definitionen, Fachbegriffe (**fett**), Modelle, Formeln (Klartext, z. B. „Deckungsbeitrag = Erlös − variable Kosten“), Rechenwege und Beispiele. Diagramme und Grafiken in Worten erklären, Tabellen als Markdown-Tabelle. Nach jedem Hauptabschnitt „> **Merke:** …“. Am Ende „## Prüfungsrelevante Punkte“ und „## Begriffe kompakt“. Nichts erfinden; Ergänzungen mit „(Ergänzung)“ markieren.
2. flashcards: ca. ${a.fc} Karten, Antworten 1–3 Sätze.
3. mc: ca. ${a.mc} Fragen auf Prüfungsniveau, genau 4 Optionen, genau eine richtig („correct“ = Index 0–3, Position variieren), plausible Distraktoren, kurze Erklärung.
4. open: ca. ${a.op} offene Prüfungsfragen („Erklären Sie …“, „Vergleichen Sie …“, „Berechnen Sie …“) mit vollständiger Musterlösung und Punkten (2–10).
5. Jede Frage hat ein kurzes Thema (topic, 1–4 Wörter); alle Kapitel abdecken.
6. Gültiges JSON: Anführungszeichen in Texten mit \\" maskieren, Zeilenumbrüche als \\n.`;
}
ACT.copyPrompt = () => {
  const sid = $('#impSubj').value; S.lastSubject = sid; save();
  copy(chatPrompt(subj(sid).name, $('#impName').value.trim()));
};
function readPackageText(text) {
  let t = String(text || '').trim().replace(/^\uFEFF/, '');
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i); if (fence) t = fence[1].trim();
  try { return JSON.parse(t); } catch (e) { }
  const a = t.search(/[\[{]/); if (a > 0) t = t.slice(a);
  try { return JSON.parse(t); } catch (e) { }
  return parseJSON(t);
}
async function importPackages(text, label) {
  const data = readPackageText(text);
  if (data && Array.isArray(data.subjects) && Array.isArray(data.docs)) throw new Error('Das ist eine App-Sicherung, kein Lernpaket. Bitte unter Einstellungen → Sicherung importieren.');
  const list = Array.isArray(data) ? data : Array.isArray(data?.pakete) ? data.pakete : [data];
  let docs = 0, items = 0, last = null;
  for (const p of list) {
    if (!p || typeof p !== 'object' || !(p.summary || p.flashcards || p.mc || p.open)) continue;
    const fachName = String(p.fach || '').trim() || subj($('#impSubj')?.value).name || 'Allgemein';
    let s = S.subjects.find(x => x.name.toLowerCase() === fachName.toLowerCase());
    if (!s) { s = { id: uid(), name: fachName, color: COLORS[S.subjects.length % COLORS.length], examDate: '', workload: 20 }; S.subjects.push(s); }
    const name = String(p.name || '').trim() || (label ? label.replace(/\.[^.]+$/, '') : 'Importierte Lerneinheit');
    const old = S.docs.find(d => d.subjectId === s.id && d.name.toLowerCase() === name.toLowerCase());
    if (old) {
      if (confirm(`„${name}“ gibt es in ${s.name} schon. Ersetzen? (Abbrechen = als zusätzliche Lerneinheit behalten)`)) {
        S.docs = S.docs.filter(d => d.id !== old.id);
        ['cards', 'mcs', 'opens'].forEach(k => { S[k] = S[k].filter(x => x.docId !== old.id); });
      }
    }
    const doc = { id: uid(), subjectId: s.id, name, files: Array.isArray(p.quellen) ? p.quellen.map(String) : [], created: new Date().toISOString(), summary: String(p.summary || ''), topics: Array.isArray(p.topics) ? p.topics.map(String) : [], imported: true };
    S.docs.push(doc); items += addQuestions(doc, { flashcards: p.flashcards, mc: p.mc, open: p.open }); docs++; last = doc;
  }
  if (!docs) throw new Error('In der Datei wurde kein Lernpaket gefunden. Bitte die Datei „Lernpaket.json“ aus dem Claude-Chat verwenden.');
  await save(true);
  toast(`Importiert: ${docs} Lerneinheit${docs === 1 ? '' : 'en'} mit ${items} Karten/Fragen.`, 5000);
  curDoc = last.id; go('lernen');
}
ACT.importText = async () => { const t = $('#impText').value; if (!t.trim()) return toast('Bitte zuerst den JSON-Text einfügen.'); await importPackages(t); };
ACT.addSubject = () => {
  const n = $('#newSubj').value.trim(); if (!n) return toast('Bitte einen Namen eingeben.');
  S.subjects.push({ id: uid(), name: n, color: COLORS[S.subjects.length % COLORS.length], examDate: '', workload: 20 });
  save(); rerender(); toast(`Fach „${n}“ angelegt.`);
};
ACT.renameSubject = b => { const s = subj(b.dataset.id); const n = prompt('Neuer Name des Fachs:', s.name); if (n && n.trim()) { s.name = n.trim(); save(); rerender(); } };
ACT.delSubject = b => {
  const s = subj(b.dataset.id);
  if (!confirm(`Fach „${s.name}“ mit allen Unterlagen, Karten und Fragen löschen?`)) return;
  const id = s.id;
  S.subjects = S.subjects.filter(x => x.id !== id);
  ['docs', 'cards', 'mcs', 'opens'].forEach(k => { S[k] = S[k].filter(x => x.subjectId !== id); });
  S.plan.sessions = S.plan.sessions.filter(x => x.subjectId !== id);
  save(); rerender();
};
ACT.renameDoc = b => { const d = docById(b.dataset.id); const n = prompt('Neuer Name der Lerneinheit:', d.name); if (n && n.trim()) { d.name = n.trim(); save(); rerender(); } };
ACT.delDoc = b => {
  const d = docById(b.dataset.id);
  if (!confirm(`„${d.name}“ mit Zusammenfassung, Karten und Fragen löschen?`)) return;
  S.docs = S.docs.filter(x => x.id !== d.id);
  ['cards', 'mcs', 'opens'].forEach(k => { S[k] = S[k].filter(x => x.docId !== d.id); });
  save(); rerender();
};
ACT.openDoc = b => { curDoc = b.dataset.id; go('lernen'); };
ACT.cardsDoc = b => { const d = docById(b.dataset.id); cardFilter = { subjectId: d.subjectId, docId: d.id, mode: 'all', topics: null }; go('karten'); };

ACT.analyze = async () => {
  if (!S.settings.apiKey) { toast('Bitte zuerst den KI-Schlüssel in den Einstellungen eintragen.'); return go('einstellungen'); }
  if (!pendingFiles.length) return toast('Bitte zuerst Dateien auswählen.');
  const subjectId = $('#upSubj').value, amount = $('#upAmount').value;
  const name = $('#upName').value.trim() || pendingFiles[0].name.replace(/\.[^.]+$/, '');
  S.lastSubject = subjectId; S.settings.amount = amount;
  const files = pendingFiles.slice();
  const ctrl = busy('Dateien werden gelesen …');
  try {
    const src = await buildSource(files);
    const sname = subj(subjectId).name;
    busyText('Zusammenfassung wird erstellt …', 'Das kann 1–3 Minuten dauern. Bitte die App geöffnet lassen.');
    const sum = await claude([...src, { type: 'text', text: summaryPrompt(sname, name) }], { max_tokens: 16000, signal: ctrl.signal, onText: t => busySub(`${fmtNum(t.length)} Zeichen geschrieben …`) });
    if (!sum.text.trim()) throw new Error('Die KI hat keine Zusammenfassung geliefert.');
    busyText('Karteikarten & Prüfungsfragen werden erstellt …', '');
    const qs = await claude([...src, { type: 'text', text: questionPrompt(sname, amount) }], { max_tokens: 20000, signal: ctrl.signal, onText: t => busySub(`${(t.match(/"q"\s*:/g) || []).length} Fragen erstellt …`) });
    const q = parseJSON(qs.text);
    const doc = { id: uid(), subjectId, name, files: files.map(f => f.name), created: new Date().toISOString(), summary: sum.text.trim() + (sum.truncated ? '\n\n_(Zusammenfassung wegen Länge gekürzt – Tipp: Unterlagen in kleinere Teile aufteilen.)_' : ''), topics: [] };
    S.docs.push(doc);
    const n = addQuestions(doc, q);
    await save(true);
    unbusy();
    toast(`Fertig! Zusammenfassung und ${n} Fragen/Karten erstellt.`, 5000);
    curDoc = doc.id; go('lernen');
  } catch (e) { unbusy(); showError(e); }
};
ACT.moreQ = async b => {
  const d = docById(b.dataset.id);
  if (!S.settings.apiKey) return toast('Bitte zuerst den KI-Schlüssel in den Einstellungen eintragen.');
  const ctrl = busy('Weitere Fragen werden erstellt …');
  try {
    const existing = [...S.cards, ...S.mcs, ...S.opens].filter(x => x.docId === d.id).map(x => '- ' + x.q.slice(0, 90)).slice(0, 150).join('\n');
    const r = await claude([{ type: 'text', text: `Unterlagen (Zusammenfassung):\n\n${d.summary}` }, { type: 'text', text: questionPrompt(subj(d.subjectId).name, S.settings.amount || 'normal', existing) }],
      { max_tokens: 20000, signal: ctrl.signal, onText: t => busySub(`${(t.match(/"q"\s*:/g) || []).length} Fragen erstellt …`) });
    const n = addQuestions(d, parseJSON(r.text));
    await save(true); unbusy(); rerender(); toast(`${n} neue Fragen/Karten hinzugefügt.`);
  } catch (e) { unbusy(); showError(e); }
};

// =========================================================
// ZUSAMMENFASSUNGEN
// =========================================================
let curDoc = null;
let fontSize = +(localStorage.getItem('lernapp-fs') || 17);
VIEWS.lernen = () => {
  const d = curDoc && docById(curDoc);
  if (!d) {
    curDoc = null;
    if (!S.docs.length) { main.innerHTML = emptyState('Noch keine Zusammenfassungen', 'Lade Folien, PDFs oder Fotos hoch – die App erstellt daraus eine Zusammenfassung.', 'faecher', 'Unterlagen hochladen'); return; }
    main.innerHTML = `<h1>Zusammenfassungen</h1>` + S.subjects.filter(s => S.docs.some(x => x.subjectId === s.id)).map(s => `
      <section class="panel subj" style="--c:${esc(s.color)}"><h2 style="display:flex;align-items:center"><i class="dot"></i>${esc(s.name)}</h2>
      <ul class="docs">${S.docs.filter(x => x.subjectId === s.id).map(x => `<li><div><strong>${esc(x.name)}</strong><span>${(x.topics || []).slice(0, 6).map(t => `<span class="chip">${esc(t)}</span>`).join('')}</span></div>
        <div class="row-actions"><button class="btn small primary" data-act="openDoc" data-id="${esc(x.id)}">Lesen</button></div></li>`).join('')}</ul></section>`).join('');
    return;
  }
  const s = subj(d.subjectId);
  main.innerHTML = `
    <div class="spread" style="margin-bottom:14px">
      <button class="btn ghost small" data-act="closeDoc">← Alle Zusammenfassungen</button>
      <div class="row">
        <button class="btn small" data-act="fs" data-d="-1" aria-label="Schrift kleiner">A−</button>
        <button class="btn small" data-act="fs" data-d="1" aria-label="Schrift größer">A+</button>
        <button class="btn small" data-act="copySummary">Kopieren</button>
        <button class="btn small" data-act="cardsDoc" data-id="${esc(d.id)}">Karteikarten</button>
        <button class="btn small accent" data-act="practiceDoc" data-id="${esc(d.id)}">Fragen üben</button>
      </div>
    </div>
    <p class="muted small" style="margin:0 0 8px"><i class="dot" style="--c:${esc(s.color)}"></i>${esc(s.name)} · ${esc((d.files || []).join(', '))}</p>
    <div class="reader"><nav class="toc" id="toc" aria-label="Inhalt"></nav><article class="md" id="article" style="--fs:${fontSize}px">${md(d.summary)}</article></div>`;
  const heads = $$('#article h2, #article h3');
  heads.forEach((h, i) => { h.id = 'h' + i; });
  $('#toc').innerHTML = `<strong style="display:block;margin-bottom:6px">Inhalt</strong>` + heads.map((h, i) => `<button class="${h.tagName === 'H3' ? 'sub' : ''}" data-act="toc" data-i="${i}">${esc(h.textContent)}</button>`).join('');
};
ACT.closeDoc = () => { curDoc = null; rerender(); };
ACT.toc = b => { document.getElementById('h' + b.dataset.i)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
ACT.fs = b => { fontSize = Math.max(14, Math.min(24, fontSize + +b.dataset.d)); localStorage.setItem('lernapp-fs', fontSize); $('#article').style.setProperty('--fs', fontSize + 'px'); };
ACT.copySummary = () => { const d = docById(curDoc); if (d) copy(d.summary); };
ACT.practiceDoc = b => { const d = docById(b.dataset.id); practiceFilter = { subjectId: d.subjectId, docId: d.id, type: 'mc' }; go('ueben'); };
function emptyState(title, text, to, label) {
  return `<div class="panel empty"><h2>${esc(title)}</h2><p class="muted">${esc(text)}</p><button class="btn primary" data-act="go" data-to="${to}">${esc(label)}</button></div>`;
}

// =========================================================
// KARTEIKARTEN
// =========================================================
let cardFilter = { subjectId: '', docId: '', mode: 'due', topics: null };
let cs = null; // laufende Sitzung
function filteredCards(f = cardFilter) {
  const t = todayStr();
  let list = S.cards.filter(c => (!f.subjectId || c.subjectId === f.subjectId) && (!f.docId || c.docId === f.docId));
  if (f.topics && f.topics.length) {
    const tl = f.topics.map(x => x.toLowerCase());
    const hit = list.filter(c => tl.some(x => (c.topic || '').toLowerCase().includes(x) || x.includes((c.topic || '').toLowerCase()) && c.topic));
    list = hit.length ? hit : list.filter(c => c.box <= 1);
  } else if (f.mode === 'due') list = list.filter(c => c.due <= t);
  else if (f.mode === 'hard') list = list.filter(c => c.wrong > 0 && (c.box <= 2 || c.wrong >= c.right));
  return list;
}
VIEWS.karten = () => {
  if (cs) return renderCard();
  if (!S.cards.length) { main.innerHTML = emptyState('Noch keine Karteikarten', 'Karteikarten entstehen automatisch, wenn du Unterlagen hochlädst. Du kannst auch eigene Karten anlegen.', 'faecher', 'Unterlagen hochladen') + addCardForm(); return; }
  const f = cardFilter;
  const all = S.cards.filter(c => (!f.subjectId || c.subjectId === f.subjectId) && (!f.docId || c.docId === f.docId));
  const boxes = [0, 1, 2, 3, 4, 5].map(b => all.filter(c => c.box === b).length);
  const mx = Math.max(1, ...boxes);
  const n = filteredCards().length;
  main.innerHTML = `
  <h1>Karteikarten</h1>
  <section class="panel">
    <div class="form-row">
      <label>Fach<select data-change="cf" data-k="subjectId">${subjOptions(f.subjectId, true)}</select></label>
      <label>Lerneinheit<select data-change="cf" data-k="docId">${docOptions(f.subjectId, f.docId)}</select></label>
      <label>Auswahl<select data-change="cf" data-k="mode">
        <option value="due"${f.mode === 'due' ? ' selected' : ''}>Fällige Karten (Wiederholungsplan)</option>
        <option value="all"${f.mode === 'all' ? ' selected' : ''}>Alle Karten</option>
        <option value="hard"${f.mode === 'hard' ? ' selected' : ''}>Nur schwierige Karten</option></select></label>
    </div>
    ${f.topics ? `<p class="small"><b>Gefiltert nach Schwachstellen:</b> ${f.topics.map(t => `<span class="chip">${esc(t)}</span>`).join('')} <button class="btn small ghost" data-act="clearTopics">Filter entfernen</button></p>` : ''}
    <div class="spread"><span class="muted">${n} Karte${n === 1 ? '' : 'n'} ausgewählt</span><button class="btn primary" data-act="startCards"${n ? '' : ' disabled'} style="min-width:220px">Lernen starten</button></div>
  </section>
  <section class="grid2">
    <div class="panel"><h2>Lernstand</h2>
      <div class="boxes">${boxes.map(b => `<div style="height:${Math.max(3, b / mx * 100)}%"><span>${b}</span></div>`).join('')}</div>
      <div class="boxlabels"><span>Neu/ falsch</span><span>1 Tag</span><span>3 Tage</span><span>1 Woche</span><span>2 Wochen</span><span>1 Monat</span></div>
      <p class="muted small">Richtig gewusste Karten wandern ein Fach weiter und kommen später wieder. Falsche Karten gehen zurück an den Anfang und werden in derselben Runde so lange wiederholt, bis du sie weißt.</p>
    </div>
    <div class="panel"><h2>So funktioniert's</h2>
      <ol class="steps"><li>Karte antippen → Antwort erscheint.</li>
      <li>${S.settings.swapSwipe ? 'Nach <b>links</b> wischen = gewusst, nach <b>rechts</b> = nicht gewusst.' : 'Nach <b>rechts</b> wischen = gewusst, nach <b>links</b> = nicht gewusst.'}</li>
      <li>Nicht gewusste Karten kommen am Ende der Runde nochmal.</li></ol>
      <p class="muted small">Richtung tauschen: Einstellungen → Karteikarten.</p></div>
  </section>
  <details class="panel"><summary>Karten verwalten (${all.length})</summary>
    <ul class="list cardlist">${all.slice(0, 400).map(c => `<li><div class="grow"><div class="q">${esc(c.q)}</div><div class="a">${esc(c.a)}</div><span class="muted small">${esc(c.topic)} · Fach ${c.box} · ✓${c.right} ✗${c.wrong}</span></div>
      <button class="btn small ghost" data-act="editCard" data-id="${esc(c.id)}">Bearbeiten</button><button class="btn small ghost danger" data-act="delCard" data-id="${esc(c.id)}">Löschen</button></li>`).join('')}</ul>
  </details>
  ${addCardForm()}`;
};
function addCardForm() {
  return `<details class="panel"><summary>Eigene Karte anlegen</summary>
    <div class="form-row"><label>Fach<select id="ncSubj">${subjOptions(cardFilter.subjectId || S.subjects[0]?.id)}</select></label><label>Thema<input id="ncTopic" type="text" placeholder="optional"></label></div>
    <label>Frage<textarea id="ncQ" style="min-height:80px"></textarea></label>
    <label style="margin-top:10px">Antwort<textarea id="ncA" style="min-height:80px"></textarea></label>
    <div class="form-row"><button class="btn primary" data-act="addCard">Karte speichern</button></div></details>`;
}
CHG.cf = el => { cardFilter[el.dataset.k] = el.value; if (el.dataset.k === 'subjectId') cardFilter.docId = ''; cardFilter.topics = null; rerender(); };
ACT.clearTopics = () => { cardFilter.topics = null; rerender(); };
ACT.addCard = () => {
  const q = $('#ncQ').value.trim(), a = $('#ncA').value.trim();
  if (!q || !a) return toast('Bitte Frage und Antwort eingeben.');
  S.cards.push({ id: uid(), docId: '', subjectId: $('#ncSubj').value, q, a, topic: $('#ncTopic').value.trim(), box: 0, due: todayStr(), right: 0, wrong: 0 });
  save(); rerender(); toast('Karte gespeichert.');
};
ACT.delCard = b => { S.cards = S.cards.filter(c => c.id !== b.dataset.id); save(); b.closest('li').remove(); };
ACT.editCard = b => {
  const c = S.cards.find(x => x.id === b.dataset.id); if (!c) return;
  const q = prompt('Frage:', c.q); if (q === null) return;
  const a = prompt('Antwort:', c.a); if (a === null) return;
  c.q = q.trim() || c.q; c.a = a.trim() || c.a; save(); rerender();
};
ACT.startCards = () => {
  let list = filteredCards();
  if (!list.length) return toast('Keine Karten in dieser Auswahl.');
  list = shuffle(list).sort((a, b) => a.box - b.box);
  if (list.length > 200) list = list.slice(0, 200);
  cs = { queue: list.map(c => c.id), total: list.length, right: 0, wrong: 0, missed: new Set(), flipped: false, finished: false };
  if (view !== 'karten') go('karten'); else renderCard();
};
function renderCard() {
  if (!cs.queue.length) {
    const firstTry = cs.total - cs.missed.size;
    main.innerHTML = `<div class="session"><div class="panel empty" style="background:var(--sand);color:#2b2620">
      <h1>Geschafft! 🎉</h1><p style="font-size:18px">${cs.total} Karten gelernt – <b>${firstTry}</b> auf Anhieb gewusst, <b>${cs.missed.size}</b> wiederholt.</p>
      <div class="row" style="justify-content:center"><button class="btn primary" data-act="cardsAgain">Neue Runde</button><button class="btn" data-act="cardsEnd">Zurück</button></div></div></div>`;
    renderNav();
    return;
  }
  const c = S.cards.find(x => x.id === cs.queue[0]);
  if (!c) { cs.queue.shift(); return renderCard(); }
  const sb = subj(c.subjectId);
  const L = S.settings.swapSwipe ? 'Gewusst' : 'Nicht gewusst', R = S.settings.swapSwipe ? 'Nicht gewusst' : 'Gewusst';
  cs.flipped = false;
  main.innerHTML = `<div class="session">
    <div class="sess-top"><button class="btn small ghost" data-act="cardsEnd">✕ Beenden</button>
      <div class="counter"><span>${cs.total - cs.queue.length}/${cs.total} fertig</span><span class="r">✓ ${cs.right}</span><span class="w">✗ ${cs.wrong}</span><span class="muted">${cs.queue.length} übrig</span></div></div>
    <div class="bar" style="margin-bottom:16px"><i style="width:${(cs.total - cs.queue.length) / cs.total * 100}%;background:var(--ok)"></i></div>
    <div class="stage" id="stage">
      <div class="flash" id="flash">
        <div class="inner">
          <div class="face front"><span class="tag" style="color:${esc(sb.color)}">${esc(sb.name)}${c.topic ? ' · ' + esc(c.topic) : ''}${cs.missed.has(c.id) ? ' · Wiederholung' : ''}</span><p>${inline(c.q)}</p><span class="hint">Tippen zum Umdrehen</span></div>
          <div class="face back"><span class="tag">Antwort</span><p>${inline(c.a)}</p><span class="hint">Jetzt wischen: ← ${esc(L)} · ${esc(R)} →</span></div>
        </div>
        <div class="stamp ok">GEWUSST</div><div class="stamp no">NOCHMAL</div>
      </div>
    </div>
    <div class="swipe-hint"><span>← ${esc(L)}</span><span>${esc(R)} →</span></div>
    <div class="sess-btns">
      <button class="btn no" data-act="rate" data-ok="0">✗ Nicht gewusst</button>
      <button class="btn" data-act="flip">Umdrehen</button>
      <button class="btn ok" data-act="rate" data-ok="1">✓ Gewusst</button>
    </div></div>`;
  bindSwipe();
}
function bindSwipe() {
  const el = $('#flash'); if (!el) return;
  const okStamp = $('.stamp.ok', el), noStamp = $('.stamp.no', el);
  let x0 = null, y0 = 0, dx = 0, id = null, moved = false;
  el.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; dx = 0; moved = false; id = e.pointerId; el.setPointerCapture(id); el.style.transition = 'none'; });
  el.addEventListener('pointermove', e => {
    if (x0 === null || e.pointerId !== id) return;
    dx = e.clientX - x0; const dy = e.clientY - y0;
    if (Math.abs(dx) > 6) moved = true;
    el.style.transform = `translate(${dx}px,${dy * 0.15}px) rotate(${dx / 22}deg)`;
    const good = S.settings.swapSwipe ? dx < 0 : dx > 0;
    const k = Math.min(1, Math.abs(dx) / 110);
    okStamp.style.opacity = good ? k : 0; noStamp.style.opacity = good ? 0 : k;
  });
  const end = e => {
    if (x0 === null || e.pointerId !== id) return;
    x0 = null; el.style.transition = 'transform .25s ease';
    if (Math.abs(dx) > 100) {
      const good = S.settings.swapSwipe ? dx < 0 : dx > 0;
      el.style.transform = `translate(${dx > 0 ? '' : '-'}120vw,0) rotate(${dx > 0 ? 25 : -25}deg)`;
      setTimeout(() => rate(good), 220);
    } else {
      el.style.transform = ''; okStamp.style.opacity = 0; noStamp.style.opacity = 0;
      if (!moved && e.type === 'pointerup') flip();
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
function flip() { const f = $('#flash'); if (!f) return; cs.flipped = !cs.flipped; f.classList.toggle('flipped', cs.flipped); }
ACT.flip = flip;
ACT.rate = b => {
  const good = b.dataset.ok === '1';
  const f = $('#flash');
  if (f) { f.style.transition = 'transform .25s ease'; f.style.transform = `translate(${good ? '' : '-'}120vw,0) rotate(${good ? 25 : -25}deg)`; }
  setTimeout(() => rate(good), 200);
};
function rate(good) {
  if (!cs || !cs.queue.length) return;
  const c = S.cards.find(x => x.id === cs.queue[0]); const t = todayStr();
  if (good) {
    c.box = cs.missed.has(c.id) ? 1 : Math.min(5, c.box + 1);
    c.due = addDays(t, INTERVALS[c.box]); c.right++; cs.right++;
    cs.queue.shift();
  } else {
    c.box = 0; c.due = t; c.wrong++; cs.wrong++; cs.missed.add(c.id);
    cs.queue.push(cs.queue.shift());
    if (cs.queue.length > 1 && cs.queue[0] === c.id) cs.queue.push(cs.queue.shift());
  }
  save(); renderCard();
}
ACT.cardsAgain = () => { cs = null; ACT.startCards(); };
ACT.cardsEnd = () => { cs = null; rerender(); };
document.addEventListener('keydown', e => {
  if (view !== 'karten' || !cs || !cs.queue.length || /input|textarea|select/i.test(e.target.tagName)) return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
  if (e.key === 'ArrowRight') rate(!S.settings.swapSwipe);
  if (e.key === 'ArrowLeft') rate(!!S.settings.swapSwipe);
});

// =========================================================
// FRAGEN ÜBEN (MC + offen)
// =========================================================
let practiceFilter = { subjectId: '', docId: '', type: 'mc' };
let ps = null;
VIEWS.ueben = () => {
  if (ps) return renderPractice();
  const f = practiceFilter;
  const pool = (f.type === 'mc' ? S.mcs : S.opens).filter(q => (!f.subjectId || q.subjectId === f.subjectId) && (!f.docId || q.docId === f.docId));
  if (!S.mcs.length && !S.opens.length) { main.innerHTML = emptyState('Noch keine Fragen', 'Fragen entstehen automatisch, wenn du Unterlagen hochlädst.', 'faecher', 'Unterlagen hochladen'); return; }
  main.innerHTML = `<h1>Fragen üben</h1>
  <section class="panel">
    <div class="form-row">
      <label>Fach<select data-change="pf" data-k="subjectId">${subjOptions(f.subjectId, true)}</select></label>
      <label>Lerneinheit<select data-change="pf" data-k="docId">${docOptions(f.subjectId, f.docId)}</select></label>
      <label>Fragetyp<select data-change="pf" data-k="type"><option value="mc"${f.type === 'mc' ? ' selected' : ''}>Multiple Choice</option><option value="open"${f.type === 'open' ? ' selected' : ''}>Offene Fragen</option></select></label>
    </div>
    <div class="spread"><span class="muted">${pool.length} Fragen verfügbar</span><button class="btn primary" data-act="startPractice"${pool.length ? '' : ' disabled'} style="min-width:220px">Üben starten</button></div>
  </section>
  <section class="panel"><h2>Tipp</h2><p class="muted" style="margin:0">Bei offenen Fragen schreibst du deine Antwort und lässt sie von der KI bewerten – mit Punkten und konkretem Feedback, was fehlt. Für eine echte Prüfungssituation mit Zeitlimit nutze die <a href="#pruefung">Testprüfung</a>.</p></section>`;
};
CHG.pf = el => { practiceFilter[el.dataset.k] = el.value; if (el.dataset.k === 'subjectId') practiceFilter.docId = ''; rerender(); };
ACT.startPractice = () => {
  const f = practiceFilter;
  const pool = (f.type === 'mc' ? S.mcs : S.opens).filter(q => (!f.subjectId || q.subjectId === f.subjectId) && (!f.docId || q.docId === f.docId));
  // MC: zuerst Fragen, die oft falsch waren oder neu sind
  const sorted = f.type === 'mc' ? shuffle(pool).sort((a, b) => (b.wrong - b.right) - (a.wrong - a.right)) : shuffle(pool);
  ps = { type: f.type, ids: sorted.slice(0, 20).map(q => q.id), i: 0, right: 0, answered: false, order: null, eval: null };
  renderPractice();
};
function renderPractice() {
  if (ps.i >= ps.ids.length) {
    main.innerHTML = `<div class="panel empty" style="background:var(--sand);color:#2b2620"><h1>Runde beendet</h1>
      <p style="font-size:18px">${ps.type === 'mc' ? `${ps.right} von ${ps.ids.length} richtig.` : `${ps.ids.length} offene Fragen bearbeitet.`}</p>
      <div class="row" style="justify-content:center"><button class="btn primary" data-act="startPractice">Neue Runde</button><button class="btn" data-act="endPractice">Zurück</button></div></div>`;
    return;
  }
  const top = `<div class="sess-top"><button class="btn small ghost" data-act="endPractice">✕ Beenden</button><div class="counter"><span>Frage ${ps.i + 1}/${ps.ids.length}</span>${ps.type === 'mc' ? `<span class="r">✓ ${ps.right}</span>` : ''}</div></div>`;
  if (ps.type === 'mc') {
    const q = S.mcs.find(x => x.id === ps.ids[ps.i]);
    if (!ps.order) ps.order = shuffle(q.options.map((_, i) => i));
    main.innerHTML = `<div class="session">${top}<div class="q-card"><div class="qn"><span>${esc(subj(q.subjectId).name)} · ${esc(q.topic)}</span></div><p class="qt">${inline(q.q)}</p>
      ${ps.order.map((oi, k) => {
        let cls = '';
        if (ps.answered) { if (oi === q.correct) cls = 'right'; else if (oi === ps.chosen) cls = 'wrong'; }
        return `<button class="opt ${cls}" data-act="mcPick" data-o="${oi}"${ps.answered ? ' disabled' : ''}><span class="l">${'ABCDEF'[k]}</span><span>${inline(q.options[oi])}</span></button>`;
      }).join('')}
      ${ps.answered ? `<div class="expl"><b>${ps.chosen === q.correct ? '✓ Richtig!' : '✗ Leider falsch.'}</b>${inline(q.explanation)}</div><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn primary" data-act="nextPractice">Weiter →</button></div>` : ''}
    </div></div>`;
  } else {
    const q = S.opens.find(x => x.id === ps.ids[ps.i]);
    const ev = ps.eval;
    main.innerHTML = `<div class="session">${top}<div class="q-card"><div class="qn"><span>${esc(subj(q.subjectId).name)} · ${esc(q.topic)}</span><span>${fmtNum(q.points)} Punkte</span></div><p class="qt">${inline(q.q)}</p>
      <textarea id="openAns" placeholder="Deine Antwort …"${ps.answered ? ' readonly' : ''}>${esc(ps.draft || '')}</textarea>
      ${!ps.answered ? `<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-act="showModel">Musterlösung zeigen</button>${S.settings.apiKey ? '<button class="btn primary" data-act="evalOpen">KI-Bewertung</button>' : ''}</div>` : ''}
      ${ev ? `<div class="expl"><b>${fmtNum(ev.points)} von ${fmtNum(q.points)} Punkten</b>${esc(ev.feedback)}${ev.missing?.length ? `\n\nEs fehlt:\n${ev.missing.map(m => '• ' + esc(m)).join('\n')}` : ''}</div>` : ''}
      ${ps.answered ? `<div class="expl"><b>Musterlösung</b>${inline(q.answer)}</div><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn primary" data-act="nextPractice">Weiter →</button></div>` : ''}
    </div></div>`;
    $('#openAns')?.addEventListener('input', e => { ps.draft = e.target.value; });
  }
}
ACT.mcPick = b => {
  if (ps.answered) return;
  const q = S.mcs.find(x => x.id === ps.ids[ps.i]);
  ps.chosen = +b.dataset.o; ps.answered = true;
  if (ps.chosen === q.correct) { ps.right++; q.right++; } else q.wrong++;
  save(); renderPractice();
};
ACT.nextPractice = () => { ps.i++; ps.answered = false; ps.order = null; ps.eval = null; ps.draft = ''; ps.chosen = null; renderPractice(); window.scrollTo(0, 0); };
ACT.endPractice = () => { ps = null; rerender(); };
ACT.showModel = () => { ps.answered = true; renderPractice(); };
ACT.evalOpen = async () => {
  const q = S.opens.find(x => x.id === ps.ids[ps.i]);
  const ans = ($('#openAns').value || '').trim();
  if (!ans) return toast('Bitte zuerst eine Antwort schreiben.');
  ps.draft = ans;
  const ctrl = busy('Antwort wird bewertet …');
  try {
    const r = await claude([{ type: 'text', text: `Bewerte die Antwort eines Studierenden auf eine offene Prüfungsfrage. Sei fair, aber streng wie in einer echten Uni-Prüfung. Teilpunkte in 0,5er-Schritten.

Frage: ${q.q}
Maximale Punkte: ${q.points}
Musterlösung: ${q.answer}

Antwort des Studierenden:
"""${ans}"""

Antworte NUR mit JSON: {"points": Zahl, "feedback": "2–4 Sätze: was gut ist, was falsch oder ungenau ist", "missing": ["fehlender Punkt 1", "…"]}` }], { max_tokens: 1500, signal: ctrl.signal });
    const ev = parseJSON(r.text);
    ps.eval = { points: Math.max(0, Math.min(q.points, +ev.points || 0)), feedback: String(ev.feedback || ''), missing: Array.isArray(ev.missing) ? ev.missing.map(String) : [] };
    ps.answered = true; unbusy(); renderPractice();
  } catch (e) { unbusy(); showError(e); }
};

// =========================================================
// TESTPRÜFUNG
// =========================================================
let examView = null, examTimer = null;
let examSetup = { subjectId: '', docIds: null, nMc: 10, nOpen: 3, minutes: 45, fresh: false };
VIEWS.pruefung = () => {
  if (S.currentExam) return renderExam();
  if (examView) return renderExamResult(S.exams.find(x => x.id === examView));
  if (!S.docs.length) { main.innerHTML = emptyState('Noch keine Unterlagen', 'Für eine Testprüfung brauchst du zuerst hochgeladene Unterlagen.', 'faecher', 'Unterlagen hochladen'); return; }
  const es = examSetup;
  if (!es.subjectId || !S.subjects.some(s => s.id === es.subjectId)) es.subjectId = (S.docs[0] || {}).subjectId || S.subjects[0]?.id;
  const docs = S.docs.filter(d => d.subjectId === es.subjectId);
  const sel = es.docIds ? es.docIds.filter(id => docs.some(d => d.id === id)) : docs.map(d => d.id);
  const poolMc = S.mcs.filter(q => sel.includes(q.docId)).length, poolOp = S.opens.filter(q => sel.includes(q.docId)).length;
  main.innerHTML = `<h1>Testprüfung</h1>
  <section class="panel">
    <div class="form-row"><label>Fach<select data-change="es" data-k="subjectId">${subjOptions(es.subjectId)}</select></label></div>
    <p style="margin:6px 0;font-weight:600;font-size:14px">Lerneinheiten</p>
    ${docs.length ? docs.map(d => `<label class="check"><input type="checkbox" data-change="esDoc" value="${esc(d.id)}"${sel.includes(d.id) ? ' checked' : ''}>${esc(d.name)}</label>`).join('') : '<p class="muted">Keine Unterlagen in diesem Fach.</p>'}
    <div class="form-row">
      <label>Multiple-Choice-Fragen<input type="number" min="0" max="60" value="${es.nMc}" data-change="es" data-k="nMc"></label>
      <label>Offene Fragen<input type="number" min="0" max="20" value="${es.nOpen}" data-change="es" data-k="nOpen"></label>
      <label>Zeitlimit (Minuten, 0 = ohne)<input type="number" min="0" max="300" value="${es.minutes}" data-change="es" data-k="minutes"></label>
    </div>
    <label class="check"><input type="checkbox" data-change="esFresh"${es.fresh ? ' checked' : ''}${S.settings.apiKey ? '' : ' disabled'}>Neue, unbekannte Prüfungsfragen von der KI erstellen lassen (realistischer)</label>
    <p class="muted small">Fragenpool: ${poolMc} MC, ${poolOp} offen.${!S.settings.apiKey ? ' MC-Fragen werden automatisch ausgewertet, offene Fragen bewertest du nach der Abgabe selbst anhand der Musterlösung. Danach siehst du, welche Themen du noch genauer lernen musst.' : ' Offene Antworten werden von der KI korrigiert; danach bekommst du ein Feedback, was du noch genauer lernen musst.'}</p>
    <div class="row" style="justify-content:flex-end"><button class="btn primary" data-act="startExam"${sel.length ? '' : ' disabled'} style="min-width:240px">Prüfung starten</button></div>
  </section>
  ${S.exams.length ? `<section class="panel"><h2>Bisherige Testprüfungen</h2><ul class="list">${S.exams.slice().reverse().map(x => `<li style="--c:${esc(subj(x.subjectId).color)}"><i class="dot"></i><div class="grow"><strong>${esc(subj(x.subjectId).name)}</strong> · ${esc(fmtDate(x.date.slice(0, 10)))}<div class="bar" style="margin-top:6px"><i style="width:${x.pct}%"></i></div></div><span class="time">${Math.round(x.pct)} %</span><button class="btn small" data-act="openExam" data-id="${esc(x.id)}">Ansehen</button></li>`).join('')}</ul></section>` : ''}`;
};
CHG.es = el => { examSetup[el.dataset.k] = el.type === 'number' ? Math.max(0, +el.value || 0) : el.value; if (el.dataset.k === 'subjectId') { examSetup.docIds = null; rerender(); } };
CHG.esDoc = () => { examSetup.docIds = $$('[data-change=esDoc]').filter(x => x.checked).map(x => x.value); rerender(); };
CHG.esFresh = el => { examSetup.fresh = el.checked; };
ACT.openExam = b => { examView = b.dataset.id; rerender(); };
ACT.startExam = async () => {
  const es = examSetup;
  const docs = S.docs.filter(d => d.subjectId === es.subjectId);
  const sel = es.docIds ? es.docIds.filter(id => docs.some(d => d.id === id)) : docs.map(d => d.id);
  if (!sel.length) return toast('Bitte mindestens eine Lerneinheit wählen.');
  if (!es.nMc && !es.nOpen) return toast('Bitte mindestens eine Frage einstellen.');
  let mcs, opens;
  if (es.fresh && S.settings.apiKey) {
    const ctrl = busy('Neue Prüfungsfragen werden erstellt …');
    try {
      const text = sel.map(id => docById(id)).map(d => `### ${d.name}\n${d.summary}`).join('\n\n');
      const r = await claude([{ type: 'text', text: `Lernunterlagen (Zusammenfassungen):\n\n${text}` }, { type: 'text', text: `Erstelle eine realistische Universitätsprüfung (Fach: ${subj(es.subjectId).name}) mit genau ${es.nMc} Multiple-Choice-Fragen (4 Optionen, genau eine richtig, Prüfungsniveau, auch Anwendungs- und Rechenfragen) und genau ${es.nOpen} offenen Fragen mit Musterlösung und Punkten (2–10). Verteile die Fragen über alle Themen. Jede Frage hat ein kurzes Thema (topic).
Antworte NUR mit JSON: {"mc":[{"q":"…","options":["…","…","…","…"],"correct":0,"explanation":"…","topic":"…"}],"open":[{"q":"…","answer":"…","points":6,"topic":"…"}]}` }],
        { max_tokens: 16000, signal: ctrl.signal, onText: t => busySub(`${(t.match(/"q"\s*:/g) || []).length} Fragen erstellt …`) });
      const q = parseJSON(r.text);
      mcs = (q.mc || []).filter(m => m.q && Array.isArray(m.options) && m.options.length > 1).map(m => ({ id: null, q: String(m.q), options: m.options.map(String), correct: Math.max(0, Math.min(m.options.length - 1, parseInt(m.correct, 10) || 0)), explanation: String(m.explanation || ''), topic: String(m.topic || '') }));
      opens = (q.open || []).filter(o => o.q).map(o => ({ id: null, q: String(o.q), answer: String(o.answer || ''), points: Math.max(1, parseFloat(o.points) || 4), topic: String(o.topic || '') }));
      unbusy();
    } catch (e) { unbusy(); return showError(e); }
  } else {
    mcs = shuffle(S.mcs.filter(q => sel.includes(q.docId))).slice(0, es.nMc);
    opens = shuffle(S.opens.filter(q => sel.includes(q.docId))).slice(0, es.nOpen);
    if (!mcs.length && !opens.length) return toast('Keine Fragen im Pool – erstelle zuerst Fragen oder aktiviere „Neue Fragen“.');
  }
  const items = [
    ...mcs.map(m => ({ kind: 'mc', ref: m.id, q: m.q, options: m.options, correct: m.correct, explanation: m.explanation, topic: m.topic, order: shuffle(m.options.map((_, i) => i)), points: 1, answer: null })),
    ...opens.map(o => ({ kind: 'open', ref: o.id, q: o.q, model: o.answer, topic: o.topic, points: o.points, answer: '' }))
  ];
  S.currentExam = { id: uid(), subjectId: es.subjectId, docIds: sel, items, started: Date.now(), minutes: +es.minutes || 0 };
  save(true); rerender();
};
function renderExam() {
  const ex = S.currentExam;
  const max = ex.items.reduce((a, b) => a + b.points, 0);
  main.innerHTML = `
  <div class="timerbar"><div><strong>Testprüfung ${esc(subj(ex.subjectId).name)}</strong><br><span class="muted small">${ex.items.length} Fragen · ${fmtNum(max)} Punkte</span></div>
    <div class="row"><span class="timer" id="timer"></span><button class="btn primary" data-act="submitExam">Abgeben</button></div></div>
  ${ex.items.map((it, n) => `<div class="q-card"><div class="qn"><span>Frage ${n + 1} · ${it.kind === 'mc' ? 'Multiple Choice' : 'Offene Frage'}</span><span>${fmtNum(it.points)} P.</span></div>
    <p class="qt">${inline(it.q)}</p>
    ${it.kind === 'mc' ? it.order.map((oi, k) => `<button class="opt${it.answer === oi ? ' sel' : ''}" data-act="exPick" data-n="${n}" data-o="${oi}"><span class="l">${'ABCDEF'[k]}</span><span>${inline(it.options[oi])}</span></button>`).join('')
      : `<textarea data-n="${n}" class="exOpen" placeholder="Deine Antwort …">${esc(it.answer)}</textarea>`}
  </div>`).join('')}
  <div class="row" style="justify-content:space-between"><button class="btn ghost danger" data-act="abortExam">Prüfung verwerfen</button><button class="btn primary" data-act="submitExam" style="min-width:220px">Prüfung abgeben</button></div>`;
  $$('.exOpen').forEach(t => t.addEventListener('input', () => { ex.items[+t.dataset.n].answer = t.value; save(); }));
  const tick = () => {
    const el = $('#timer'); if (!el || !S.currentExam) { clearInterval(examTimer); return; }
    const sec = Math.floor((Date.now() - ex.started) / 1000);
    if (ex.minutes) {
      const left = ex.minutes * 60 - sec;
      if (left <= 0) { clearInterval(examTimer); toast('Zeit abgelaufen – Prüfung wird abgegeben.'); ACT.submitExam(null, true); return; }
      el.textContent = `${pad(Math.floor(left / 60))}:${pad(left % 60)}`; el.classList.toggle('low', left < 300);
    } else el.textContent = `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
  };
  clearInterval(examTimer); tick(); examTimer = setInterval(tick, 1000);
}
ACT.exPick = b => {
  const it = S.currentExam.items[+b.dataset.n]; it.answer = +b.dataset.o; save();
  $$(`[data-act=exPick][data-n="${b.dataset.n}"]`).forEach(x => x.classList.toggle('sel', x === b));
};
ACT.abortExam = () => { if (confirm('Prüfung wirklich verwerfen? Die Antworten gehen verloren.')) { S.currentExam = null; clearInterval(examTimer); save(); rerender(); } };
ACT.submitExam = async (b, forced) => {
  const ex = S.currentExam; if (!ex) return;
  $$('.exOpen').forEach(t => { ex.items[+t.dataset.n].answer = t.value; });
  const unanswered = ex.items.filter(it => it.kind === 'mc' ? it.answer === null : !String(it.answer).trim()).length;
  if (!forced && unanswered && !confirm(`${unanswered} Frage(n) unbeantwortet. Trotzdem abgeben?`)) return;
  clearInterval(examTimer);
  ex.items.forEach(it => {
    if (it.kind === 'mc') {
      it.got = it.answer === it.correct ? 1 : 0;
      const ref = it.ref && S.mcs.find(m => m.id === it.ref); if (ref) { if (it.got) ref.right++; else ref.wrong++; }
    }
  });
  let analysis = null;
  if (S.settings.apiKey) {
    const ctrl = busy('Prüfung wird ausgewertet …', '');
    try {
      const payload = ex.items.map((it, i) => it.kind === 'mc'
        ? { nr: i + 1, typ: 'MC', thema: it.topic, frage: it.q, gewaehlt: it.answer === null ? '(keine Antwort)' : it.options[it.answer], richtig: it.options[it.correct], korrekt: !!it.got }
        : { nr: i + 1, typ: 'offen', thema: it.topic, frage: it.q, maxPunkte: it.points, musterloesung: it.model, antwort: String(it.answer || '').trim() || '(keine Antwort)' });
      const r = await claude([{ type: 'text', text: `Du korrigierst eine Testprüfung im Fach ${subj(ex.subjectId).name}. Hier sind alle Fragen mit den Antworten des Studierenden (JSON):

${JSON.stringify(payload, null, 1)}

Aufgaben:
1. Bewerte jede OFFENE Frage streng, aber fair wie in einer echten Uni-Prüfung (Teilpunkte in 0,5er-Schritten, höchstens maxPunkte) mit kurzem Feedback (was richtig, was fehlt/falsch).
2. Analysiere ALLE Fehler (MC und offen) und leite daraus ab, was der Studierende noch genauer lernen muss – konkret, mit Fachbegriffen, nach Themen gruppiert, wichtigste zuerst.
3. Nenne Stärken.

Antworte NUR mit JSON:
{"offen":[{"nr":1,"punkte":0,"feedback":"…"}],"schwaechen":[{"thema":"…","was":"Was genau nachzulernen ist (1–2 Sätze)","tipp":"konkreter Lerntipp"}],"staerken":["…"],"fazit":"2–3 Sätze Gesamteinschätzung"}` }],
        { max_tokens: 8000, signal: ctrl.signal, onText: t => busySub(`${fmtNum(t.length)} Zeichen Feedback …`) });
      analysis = parseJSON(r.text);
    } catch (e) { showError(e); toast('KI-Auswertung fehlgeschlagen – offene Fragen bleiben unbewertet.', 6000); }
    unbusy();
  }
  ex.items.forEach((it, i) => {
    if (it.kind !== 'open') return;
    const o = analysis?.offen?.find(x => +x.nr === i + 1);
    if (o) { it.got = Math.max(0, Math.min(it.points, +o.punkte || 0)); it.feedback = String(o.feedback || ''); }
    else { it.got = 0; it.feedback = ''; it.unrated = true; }
  });
  const max = ex.items.reduce((a, b) => a + b.points, 0);
  const score = ex.items.reduce((a, b) => a + (b.got || 0), 0);
  let weaknesses = Array.isArray(analysis?.schwaechen) ? analysis.schwaechen.map(w => ({ thema: String(w.thema || ''), was: String(w.was || ''), tipp: String(w.tipp || '') })) : [];
  if (!weaknesses.length) {
    const wrongTopics = {};
    ex.items.filter(it => !it.unrated && (it.got || 0) < it.points).forEach(it => { const k = it.topic || 'Allgemein'; wrongTopics[k] = (wrongTopics[k] || 0) + 1; });
    weaknesses = Object.entries(wrongTopics).sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ thema: t, was: `${n} Frage(n) zu diesem Thema falsch oder unvollständig beantwortet.`, tipp: 'Zusammenfassung zu diesem Thema nochmal lesen und die Karteikarten dazu wiederholen.' }));
  }
  const result = {
    id: ex.id, date: new Date().toISOString(), subjectId: ex.subjectId, docIds: ex.docIds, items: ex.items, score, max, pct: max ? score / max * 100 : 0,
    minutesUsed: Math.round((Date.now() - ex.started) / 60000), weaknesses, strengths: Array.isArray(analysis?.staerken) ? analysis.staerken.map(String) : [], fazit: String(analysis?.fazit || '')
  };
  S.exams.push(result); S.currentExam = null; examView = result.id;
  await save(true); rerender(); window.scrollTo(0, 0);
};
function renderExamResult(r) {
  if (!r) { examView = null; return VIEWS.pruefung(); }
  main.innerHTML = `
  <div class="spread" style="margin-bottom:14px"><button class="btn ghost small" data-act="closeExam">← Testprüfungen</button><span class="muted small">${esc(fmtDate(r.date.slice(0, 10)))} · ${r.minutesUsed} Min.</span></div>
  <section class="score"><div class="big">${Math.round(r.pct)} %</div>
    <div><h2 style="margin:0">${esc(subj(r.subjectId).name)}: ${fmtNum(r.score)} von ${fmtNum(r.max)} Punkten</h2><p style="margin:4px 0 0;opacity:.8">Note (Richtwert): <b>${gradeOf(r.pct)}</b></p><div class="bar"><i style="width:${r.pct}%"></i></div></div></section>
  ${r.items.some(it => it.unrated && !it.selfRated) ? `<div class="notice">Die offenen Fragen bewertest du selbst: Vergleiche unten deine Antwort mit der Musterlösung und trag deine Punkte ein – das Ergebnis wird sofort neu berechnet.</div>` : ''}
  ${r.fazit ? `<section class="panel"><h2>Fazit</h2><p style="margin:0">${esc(r.fazit)}</p></section>` : ''}
  ${r.weaknesses.length ? `<section class="weak"><h2>Das musst du noch genauer lernen</h2><ol>${r.weaknesses.map(w => `<li><b>${esc(w.thema)}</b>${esc(w.was)}${w.tipp ? `<br><i>Tipp: ${esc(w.tipp)}</i>` : ''}</li>`).join('')}</ol>
    <div class="row" style="margin-top:14px"><button class="btn primary" data-act="weakCards" data-id="${esc(r.id)}">Diese Themen mit Karteikarten üben</button><button class="btn" style="background:#fbf8f2;color:#2b2620;border-color:#fbf8f2" data-act="weakPlan" data-id="${esc(r.id)}">Wiederholung im Lernplan einplanen</button></div></section>` : r.items.some(it => it.unrated && !it.selfRated) ? '' : `<section class="panel"><h2>Stark! Keine Schwachstellen gefunden.</h2></section>`}
  ${r.strengths.length ? `<section class="panel"><h2>Stärken</h2><ul>${r.strengths.map(s => `<li>${esc(s)}</li>`).join('')}</ul></section>` : ''}
  <h2 style="margin-top:26px">Alle Fragen im Detail</h2>
  ${r.items.map((it, n) => {
    const full = (it.got || 0) >= it.points, zero = !(it.got > 0);
    return `<div class="q-card"><div class="qn"><span>Frage ${n + 1} · ${esc(it.topic)}</span><span class="mark ${it.unrated ? 'p' : full ? 'r' : zero ? 'w' : 'p'}">${fmtNum(it.got || 0)}/${fmtNum(it.points)} P.</span></div>
    <p class="qt">${inline(it.q)}</p>
    ${it.kind === 'mc' ? it.order.map((oi, k) => `<div class="opt ${oi === it.correct ? 'right' : oi === it.answer ? 'wrong' : ''}"><span class="l">${'ABCDEF'[k]}</span><span>${inline(it.options[oi])}${oi === it.answer ? ' <b>(deine Wahl)</b>' : ''}</span></div>`).join('') + (it.explanation ? `<div class="expl"><b>Erklärung</b>${inline(it.explanation)}</div>` : '')
      : `<div class="expl"><b>Deine Antwort</b>${esc(it.answer || '(keine Antwort)')}</div>${it.feedback ? `<div class="expl"><b>Feedback</b>${esc(it.feedback)}</div>` : ''}<div class="expl"><b>Musterlösung</b>${inline(it.model)}</div>
      ${it.unrated ? `<div class="row" style="margin-top:12px"><label style="flex-direction:row;align-items:center;gap:10px">Selbstbewertung: <input type="number" style="width:96px" min="0" max="${it.points}" step="0.5" value="${it.selfRated ? it.got : ''}" placeholder="0–${fmtNum(it.points)}" data-change="selfGrade" data-exam="${esc(r.id)}" data-n="${n}"> von ${fmtNum(it.points)} Punkten</label></div>` : ''}`}
    </div>`;
  }).join('')}
  <div class="row"><button class="btn ghost danger" data-act="delExam" data-id="${esc(r.id)}">Ergebnis löschen</button></div>`;
}
ACT.closeExam = () => { examView = null; rerender(); };
CHG.selfGrade = el => {
  const r = S.exams.find(x => x.id === el.dataset.exam); if (!r) return;
  const it = r.items[+el.dataset.n];
  if (el.value === '') { it.got = 0; it.selfRated = false; }
  else { it.got = Math.max(0, Math.min(it.points, Math.round((+el.value || 0) * 2) / 2)); it.selfRated = true; }
  r.score = r.items.reduce((a, b) => a + (b.got || 0), 0); r.pct = r.max ? r.score / r.max * 100 : 0;
  if (!S.settings.apiKey) {
    const wrongTopics = {};
    r.items.filter(x => x.kind === 'mc' ? !x.got : (x.selfRated ? x.got < x.points * 0.75 : false)).forEach(x => { const k = x.topic || 'Allgemein'; wrongTopics[k] = (wrongTopics[k] || 0) + 1; });
    r.weaknesses = Object.entries(wrongTopics).sort((a, b) => b[1] - a[1]).map(([t, c]) => ({ thema: t, was: `${c} Frage(n) zu diesem Thema falsch oder unvollständig beantwortet.`, tipp: 'Zusammenfassung zu diesem Thema nochmal lesen und die Karteikarten dazu wiederholen.' }));
  }
  save(); const y = window.scrollY; rerender(); window.scrollTo(0, y);
};
ACT.delExam = b => { if (!confirm('Ergebnis löschen?')) return; S.exams = S.exams.filter(x => x.id !== b.dataset.id); examView = null; save(); rerender(); };
ACT.weakCards = b => {
  const r = S.exams.find(x => x.id === b.dataset.id);
  cardFilter = { subjectId: r.subjectId, docId: '', mode: 'all', topics: r.weaknesses.map(w => w.thema) };
  go('karten');
};
ACT.weakPlan = async b => {
  const r = S.exams.find(x => x.id === b.dataset.id);
  const st = S.plan.settings; const s = subj(r.subjectId);
  let d = addDays(todayStr(), 1); let added = 0; let guard = 0;
  const ws = r.weaknesses.slice(0, 4);
  while (added < ws.length && guard++ < 60) {
    if (st.days.includes(parseDate(d).getDay()) && (!s.examDate || d < s.examDate)) {
      const sameDay = S.plan.sessions.filter(x => x.date === d && !x.allDay).sort((a, b) => a.end.localeCompare(b.end));
      const startM = sameDay.length ? toMin(sameDay[sameDay.length - 1].end) + (+st.breakMin || 0) : toMin(st.startTime);
      const len = Math.min(60, +st.sessionMin || 60);
      if (startM + len <= 22 * 60) {
        S.plan.sessions.push({ id: uid(), date: d, start: fromMin(startM), end: fromMin(startM + len), subjectId: r.subjectId, title: `Schwachstelle: ${ws[added].thema}`, done: false });
        added++;
      }
    }
    d = addDays(d, 1);
  }
  await save(true);
  toast(added ? `${added} Wiederholungseinheit(en) eingeplant.` : 'Kein freier Lerntag vor der Prüfung gefunden.');
  autoPublish();
};

// =========================================================
// LERNPLAN
// =========================================================
let showPast = false;
VIEWS.plan = () => {
  const st = S.plan.settings; const t = todayStr();
  const gh = ghReady();
  const sessions = S.plan.sessions.filter(s => showPast || s.date >= t).sort((a, b) => a.date.localeCompare(b.date) || (a.allDay ? -1 : b.allDay ? 1 : a.start.localeCompare(b.start)));
  const byDay = {}; sessions.forEach(s => { (byDay[s.date] = byDay[s.date] || []).push(s); });
  const subUrl = gh ? subscribeUrl() : '';
  main.innerHTML = `<h1>Lernplan</h1>
  <section class="grid2">
    <div class="panel"><h2>Wann willst du lernen?</h2>
      <div class="form-row"><label>Start ab<input type="date" value="${esc(st.start)}" data-change="ps" data-k="start"></label><label>Beginn täglich<input type="time" value="${esc(st.startTime)}" data-change="ps" data-k="startTime"></label></div>
      <p style="margin:6px 0;font-weight:600;font-size:14px">Lerntage</p>
      <div class="days">${WD_ORDER.map(d => `<label><input type="checkbox" data-change="psDay" value="${d}"${st.days.includes(d) ? ' checked' : ''}><span>${WD[d]}</span></label>`).join('')}</div>
      <div class="form-row">
        <label>Stunden pro Tag<input type="number" min="0.5" max="14" step="0.5" value="${esc(st.hours)}" data-change="ps" data-k="hours"></label>
        <label>Einheit (Min.)<input type="number" min="20" max="240" step="5" value="${esc(st.sessionMin)}" data-change="ps" data-k="sessionMin"></label>
        <label>Pause (Min.)<input type="number" min="0" max="120" step="5" value="${esc(st.breakMin)}" data-change="ps" data-k="breakMin"></label>
        <label>Wiederholungstage vor Prüfung<input type="number" min="0" max="10" value="${esc(st.reviewDays)}" data-change="ps" data-k="reviewDays"></label>
      </div></div>
    <div class="panel"><h2>Prüfungen &amp; Aufwand</h2>
      <ul class="list plan-subj">${S.subjects.map(s => `<li style="--c:${esc(s.color)}"><i class="dot"></i><strong class="grow">${esc(s.name)}</strong>
        <input type="date" style="width:160px" value="${esc(s.examDate || '')}" data-subj="${esc(s.id)}" data-field="examDate" aria-label="Prüfungstermin ${esc(s.name)}">
        <input type="number" style="width:84px" min="1" max="500" value="${esc(s.workload)}" data-subj="${esc(s.id)}" data-field="workload" aria-label="Lernaufwand Stunden ${esc(s.name)}"><span class="muted small">Std.</span></li>`).join('')}</ul>
      <p class="muted small">Der Lernaufwand ist die Gesamtzeit, die du für das Fach bis zur Prüfung einplanen willst. Die App verteilt sie gleichmäßig auf deine Lerntage; die letzten Tage vor jeder Prüfung sind für Wiederholung und Testprüfungen reserviert.</p>
      <button class="btn primary" data-act="genPlan" style="width:100%">Lernplan erstellen</button></div>
  </section>
  <section class="panel"><h2>Im Kalender abonnieren</h2>
    ${gh ? `<p style="margin-top:-4px">Abonniere diesen Link einmal in deiner Kalender-App. Jede Änderung am Lernplan wird ${S.settings.autoPublish ? 'automatisch' : 'per Knopfdruck'} übertragen.</p>
      <div class="linkbox"><code>${esc(subUrl.replace(/^https:/, 'webcal:'))}</code><button class="btn small" data-act="copySub">Kopieren</button></div>
      <div class="row"><a class="btn accent" href="${esc(subUrl.replace(/^https:/, 'webcal:'))}">In Kalender abonnieren</a><button class="btn" data-act="publish">Jetzt aktualisieren</button><button class="btn ghost" data-act="dlIcs">.ics herunterladen</button></div>
      <p class="muted small">${S.plan.publishedAt ? `Zuletzt veröffentlicht: ${esc(new Date(S.plan.publishedAt).toLocaleString('de-AT'))}` : 'Noch nicht veröffentlicht – tippe auf „Jetzt aktualisieren“.'}</p>
      <details><summary>Anleitung für iPad/iPhone, Google &amp; Outlook</summary><ol class="steps">
        <li><b>Apple Kalender:</b> „In Kalender abonnieren“ antippen → Abonnieren. Oder: Einstellungen → Apps → Kalender → Accounts → Account hinzufügen → Andere → Kalenderabo hinzufügen → Link einfügen.</li>
        <li><b>Google Kalender</b> (am Computer): Weitere Kalender → + → Per URL → Link mit <code>https://</code> statt <code>webcal://</code> einfügen.</li>
        <li><b>Outlook:</b> Kalender hinzufügen → Aus dem Internet abonnieren → Link einfügen.</li>
        <li>Kalender-Apps holen Änderungen nicht sofort, sondern je nach App alle 15 Minuten bis einige Stunden.</li></ol></details>`
      : `<p style="margin-top:-4px">Für einen Abo-Link speichert die App deinen Lernplan als Kalenderdatei in deinem GitHub-Repository. Richte das einmalig unter <a href="#einstellungen">Einstellungen → Kalender-Abo</a> ein.</p>
      <div class="row"><button class="btn" data-act="go" data-to="einstellungen">Kalender-Abo einrichten</button><button class="btn ghost" data-act="dlIcs">Stattdessen .ics herunterladen (einmaliger Import)</button></div>`}
  </section>
  <section class="panel white">
    <div class="spread" style="margin-bottom:10px"><h2 style="margin:0">Termine (${sessions.filter(s => !s.allDay).length})</h2>
      <div class="row"><label class="check"><input type="checkbox" data-change="showPast"${showPast ? ' checked' : ''}>Vergangene zeigen</label><button class="btn small" data-act="addSession">+ Einheit</button>${S.plan.sessions.length ? '<button class="btn small ghost danger" data-act="clearPlan">Plan leeren</button>' : ''}</div></div>
    ${Object.keys(byDay).length ? Object.entries(byDay).map(([d, list]) => `<div class="plan-day${d === t ? ' today' : ''}"><h3>${esc(fmtLong(d))}</h3>
      ${list.map(s => { const sb = subj(s.subjectId); return `<div class="sess${s.type === 'exam' ? ' exam' : ''}" style="--c:${esc(sb.color)}">
        ${s.type === 'exam' ? '' : `<input type="checkbox" data-change="toggleSession" data-id="${esc(s.id)}"${s.done ? ' checked' : ''} aria-label="Erledigt">`}
        <div class="grow${s.done ? ' done-text' : ''}"><span class="sub">${esc(sb.name)}</span><br><strong>${esc(s.title)}</strong></div>
        <span class="time">${s.allDay ? 'ganztägig' : `${esc(s.start)}–${esc(s.end)}`}</span>
        ${s.type === 'exam' ? '' : `<button class="btn small ghost" data-act="delSession" data-id="${esc(s.id)}" aria-label="Löschen">✕</button>`}</div>`; }).join('')}</div>`).join('')
      : '<p class="muted">Noch keine Termine. Trage Prüfungstermine ein und tippe auf „Lernplan erstellen“.</p>'}
  </section>`;
};
CHG.ps = el => { const st = S.plan.settings; st[el.dataset.k] = el.type === 'number' ? Math.max(0, +el.value || 0) : el.value; save(); };
CHG.psDay = () => { S.plan.settings.days = $$('[data-change=psDay]').filter(x => x.checked).map(x => +x.value); save(); };
CHG.showPast = el => { showPast = el.checked; rerender(); };
ACT.delSession = b => { S.plan.sessions = S.plan.sessions.filter(x => x.id !== b.dataset.id); save(); rerender(); autoPublish(); };
ACT.clearPlan = () => { if (!confirm('Alle Termine des Lernplans löschen?')) return; S.plan.sessions = []; save(); rerender(); autoPublish(); };
ACT.copySub = () => copy(subscribeUrl().replace(/^https:/, 'webcal:'));
ACT.dlIcs = () => { download('Lernplan.ics', buildICS(), 'text/calendar'); };
ACT.addSession = () => {
  const d = prompt('Datum (JJJJ-MM-TT):', todayStr()); if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return d && toast('Bitte Datum im Format JJJJ-MM-TT.');
  const time = prompt('Von–bis (z. B. 14:00-15:30):', '14:00-15:30'); if (!time) return;
  const m = time.match(/(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/); if (!m) return toast('Bitte Zeit im Format 14:00-15:30.');
  const names = S.subjects.map((s, i) => `${i + 1} = ${s.name}`).join(', ');
  const si = +prompt(`Fach (${names}):`, '1') - 1; const s = S.subjects[si]; if (!s) return toast('Unbekanntes Fach.');
  const title = prompt('Was lernst du?', 'Lernen') || 'Lernen';
  S.plan.sessions.push({ id: uid(), date: d, start: `${pad(m[1])}:${m[2]}`, end: `${pad(m[3])}:${m[4]}`, subjectId: s.id, title, done: false });
  save(); rerender(); autoPublish();
};
ACT.genPlan = async () => {
  const st = S.plan.settings;
  if (S.plan.sessions.some(s => s.date >= (st.start || todayStr()) && !s.allDay) && !confirm('Bestehende Termine ab dem Startdatum werden ersetzt. Fortfahren?')) return;
  const res = generatePlan();
  if (!res) return;
  await save(true); rerender();
  toast(res.warn || `Lernplan mit ${res.count} Einheiten erstellt.`, res.warn ? 8000 : 3500);
  autoPublish();
};
function countStudyDays(from, toExcl, days) { let n = 0; for (let d = from; d < toExcl; d = addDays(d, 1)) if (days.includes(parseDate(d).getDay())) n++; return n; }
function taskGen(s) {
  const docs = S.docs.filter(d => d.subjectId === s.id);
  const lastEx = S.exams.filter(e => e.subjectId === s.id).pop();
  const weak = lastEx ? lastEx.weaknesses.slice(0, 3).map(w => w.thema) : [];
  const base = [];
  docs.forEach(d => { base.push(`Zusammenfassung lesen: ${d.name}`); base.push(`Karteikarten: ${d.name}`); base.push(`Fragen üben: ${d.name}`); });
  if (!docs.length) base.push('Stoff erarbeiten (Unterlagen in die App laden)');
  const cycle = ['Fällige Karteikarten wiederholen', 'MC- & offene Fragen üben', ...weak.map(w => `Schwachstelle: ${w}`), 'Zusammenfassungen wiederholen', 'Testprüfung machen'];
  const review = ['Testprüfung + Fehleranalyse', 'Schwachstellen & fällige Karten', 'Zusammenfassungen überfliegen'];
  let i = 0, r = 0;
  return inRev => inRev ? review[r++ % review.length] : (i < base.length ? base[i++] : cycle[(i++ - base.length) % cycle.length]);
}
function generatePlan() {
  const st = S.plan.settings; const t0 = st.start || todayStr();
  const subs = S.subjects.filter(s => s.examDate && s.examDate > t0);
  if (!subs.length) { toast('Trage zuerst bei mindestens einem Fach einen Prüfungstermin (nach dem Startdatum) ein.', 5000); return null; }
  if (!st.days.length) { toast('Bitte mindestens einen Lerntag wählen.'); return null; }
  const slot = Math.max(15, +st.sessionMin || 90), brk = +st.breakMin || 0, rev = +st.reviewDays || 0;
  const perDay = Math.max(1, Math.floor(((+st.hours || 1) * 60 + brk) / (slot + brk)));
  const last = subs.map(s => s.examDate).sort().pop();
  const need = {}, done = {}, credit = {}, gen = {};
  subs.forEach(s => { need[s.id] = Math.max(1, Math.ceil((+s.workload || 10) * 60 / slot)); done[s.id] = 0; credit[s.id] = 0; gen[s.id] = taskGen(s); });
  const out = [];
  for (let d = t0; d < last; d = addDays(d, 1)) {
    if (!st.days.includes(parseDate(d).getDay())) continue;
    const c = subs.filter(s => s.examDate > d);
    c.forEach(s => {
      const left = daysBetween(d, s.examDate);
      if (left <= rev) credit[s.id] = Math.max(credit[s.id], perDay);
      else { const rem = need[s.id] - done[s.id]; if (rem > 0) credit[s.id] += rem / Math.max(1, countStudyDays(d, addDays(s.examDate, -rev), st.days)); }
    });
    let m = toMin(st.startTime), prev = null;
    for (let k = 0; k < perDay; k++) {
      if (m + slot > 24 * 60) break;
      let best = null, bs = -Infinity;
      for (const s of c) {
        const left = daysBetween(d, s.examDate);
        let sc = credit[s.id] + (left <= rev ? 100 / left : 0);
        if (s.id === prev) sc -= 0.6;
        if (credit[s.id] >= 0.5 && sc > bs) { bs = sc; best = s; }
      }
      if (!best) break;
      const inRev = daysBetween(d, best.examDate) <= rev;
      out.push({ id: uid(), date: d, start: fromMin(m), end: fromMin(m + slot), subjectId: best.id, title: gen[best.id](inRev), done: false });
      credit[best.id] -= 1; if (!inRev) done[best.id]++; prev = best.id; m += slot + brk;
    }
  }
  subs.forEach(s => out.push({ id: `exam-${s.id}-${s.examDate}`, date: s.examDate, allDay: true, type: 'exam', subjectId: s.id, title: `Prüfung: ${s.name}`, done: false }));
  S.plan.sessions = S.plan.sessions.filter(x => x.date < t0 && x.type !== 'exam').concat(out);
  const short = subs.filter(s => done[s.id] < need[s.id]);
  return { count: out.filter(x => !x.allDay).length, warn: short.length ? `Achtung: Für ${short.map(s => s.name).join(', ')} reicht die Zeit nicht ganz (${short.map(s => `${done[s.id]}/${need[s.id]}`).join(', ')} Einheiten). Mehr Stunden pro Tag oder Lerntage einplanen.` : '' };
}

// ---------- ICS & GitHub ----------
function icsEsc(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
function icsFold(line) { const out = []; let s = line; while (s.length > 70) { out.push(s.slice(0, 70)); s = ' ' + s.slice(70); } out.push(s); return out.join('\r\n'); }
function icsUtc(date, time) { const [y, mo, d] = date.split('-').map(Number); const [h, mi] = time.split(':').map(Number); const dt = new Date(y, mo - 1, d, h, mi); return dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
function buildICS() {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lernapp//Lernplan//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Lernplan', 'X-WR-TIMEZONE:Europe/Vienna', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  S.plan.sessions.forEach(s => {
    const sb = subj(s.subjectId);
    L.push('BEGIN:VEVENT', `UID:${s.id}@lernapp`, `DTSTAMP:${stamp}`);
    if (s.allDay) { L.push(`DTSTART;VALUE=DATE:${s.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(s.date, 1).replace(/-/g, '')}`); }
    else { L.push(`DTSTART:${icsUtc(s.date, s.start)}`, `DTEND:${icsUtc(s.date, s.end)}`); }
    L.push(`SUMMARY:${icsEsc(s.type === 'exam' ? '🎓 ' + s.title : `${sb.name}: ${s.title}${s.done ? ' ✓' : ''}`)}`);
    L.push(`DESCRIPTION:${icsEsc(s.type === 'exam' ? 'Viel Erfolg!' : `Lerneinheit ${sb.name} – ${s.title}`)}`, `CATEGORIES:${icsEsc(sb.name)}`);
    if (!s.allDay && !s.done) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(sb.name + ': ' + s.title)}`, 'TRIGGER:-PT10M', 'END:VALARM');
    if (s.allDay) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(s.title)}`, 'TRIGGER:-PT15H', 'END:VALARM');
    L.push('END:VEVENT');
  });
  L.push('END:VCALENDAR');
  return L.map(icsFold).join('\r\n') + '\r\n';
}
const ghReady = () => !!(S.settings.ghToken && S.settings.ghOwner && S.settings.ghRepo && S.settings.ghPath);
function subscribeUrl() {
  const o = S.settings.ghOwner.trim().toLowerCase(), r = S.settings.ghRepo.trim(), p = S.settings.ghPath.trim().replace(/^\/+/, '');
  const host = `${o}.github.io`;
  return r.toLowerCase() === host ? `https://${host}/${p}` : `https://${host}/${r}/${p}`;
}
function b64utf8(s) { const bytes = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(bin); }
async function ghPublish() {
  const { ghToken, ghOwner, ghRepo, ghPath } = S.settings;
  const url = `https://api.github.com/repos/${encodeURIComponent(ghOwner.trim())}/${encodeURIComponent(ghRepo.trim())}/contents/${ghPath.trim().replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`;
  const h = { Authorization: `Bearer ${ghToken.trim()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  let sha;
  const g = await fetch(url, { headers: h, cache: 'no-store' });
  if (g.ok) sha = (await g.json()).sha;
  else if (g.status === 401) throw new Error('GitHub-Token ungültig oder abgelaufen.');
  else if (g.status !== 404) throw new Error(`GitHub: ${g.status} ${(await g.json().catch(() => ({}))).message || ''}`);
  const body = { message: 'Lernplan aktualisiert', content: b64utf8(buildICS()) }; if (sha) body.sha = sha;
  const p = await fetch(url, { method: 'PUT', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!p.ok) {
    const m = (await p.json().catch(() => ({}))).message || '';
    if (p.status === 404) throw new Error('Repository nicht gefunden oder Token hat keinen Zugriff darauf.');
    if (p.status === 403) throw new Error('Token darf nicht schreiben – bei „Contents“ Lese- und Schreibrecht vergeben.');
    throw new Error(`GitHub: ${p.status} ${m}`);
  }
  S.plan.publishedAt = new Date().toISOString(); save();
}
let pubTimer;
function autoPublish() {
  if (!ghReady() || !S.settings.autoPublish) return;
  clearTimeout(pubTimer);
  pubTimer = setTimeout(() => ghPublish().then(() => { toast('Kalender-Abo aktualisiert.', 2000); if (view === 'plan') rerender(); }).catch(e => toast('Kalender-Abo: ' + e.message, 6000)), 1200);
}
ACT.publish = async () => {
  const ctrl = busy('Lernplan wird veröffentlicht …');
  try { await ghPublish(); unbusy(); toast('Veröffentlicht! Kalender-Apps übernehmen die Änderung beim nächsten Abgleich.', 5000); rerender(); }
  catch (e) { unbusy(); showError(e); }
  void ctrl;
};

// =========================================================
// EINSTELLUNGEN
// =========================================================
VIEWS.einstellungen = () => {
  const s = S.settings;
  main.innerHTML = `<h1>Einstellungen</h1>
  <section class="panel"><h2>KI-Schlüssel (optional)</h2>
    <p style="margin-top:-6px"><b>Nicht nötig</b>, wenn du Lernpakete aus dem Claude-Chat importierst. Mit Schlüssel kann die App Unterlagen direkt analysieren und offene Antworten automatisch bewerten.</p>
    <p class="muted" style="margin-top:-6px">Die App nutzt Claude von Anthropic, um Folien und Dokumente zu lesen, Zusammenfassungen und Fragen zu erstellen und Prüfungen zu korrigieren. Du brauchst dafür einen eigenen API-Schlüssel von <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a> (Abrechnung pro Nutzung). Der Schlüssel bleibt nur auf diesem Gerät gespeichert.</p>
    <div class="form-row"><label>API-Schlüssel<input type="password" id="apiKey" value="${esc(s.apiKey)}" placeholder="sk-ant-…" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <label>Modell<select id="model">${MODELS.map(([v, l]) => `<option value="${v}"${v === s.model ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="row"><button class="btn primary" data-act="saveAi">Speichern</button><button class="btn" data-act="testAi">Verbindung testen</button></div>
  </section>
  <section class="panel"><h2>Karteikarten</h2>
    <label class="check"><input type="checkbox" data-change="swap"${s.swapSwipe ? ' checked' : ''}>Wischrichtung tauschen (links = gewusst, rechts = nicht gewusst)</label>
  </section>
  <section class="panel"><h2>Kalender-Abo (über GitHub)</h2>
    <p class="muted" style="margin-top:-6px">Die App legt deinen Lernplan als Datei <code>${esc(s.ghPath || 'lernplan.ics')}</code> in dein GitHub-Repository (dasselbe, in dem die App liegt). GitHub Pages stellt sie unter einem festen Link bereit, den du im Kalender abonnierst.</p>
    <details><summary>So erstellst du den Zugriffstoken (einmalig, ca. 2 Minuten)</summary><ol class="steps">
      <li>Auf github.com: Profilbild → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>
      <li>Name z. B. „Lernapp“, Ablaufdatum wählen (z. B. 1 Jahr).</li>
      <li>Repository access: <b>Only select repositories</b> → dein Lernapp-Repository.</li>
      <li>Permissions → Repository permissions → <b>Contents: Read and write</b>.</li>
      <li>Generate token → kopieren und unten einfügen.</li></ol></details>
    <div class="form-row"><label>GitHub-Benutzername<input type="text" id="ghOwner" value="${esc(s.ghOwner)}" autocapitalize="off" spellcheck="false"></label>
      <label>Repository-Name<input type="text" id="ghRepo" value="${esc(s.ghRepo)}" autocapitalize="off" spellcheck="false"></label>
      <label>Dateiname<input type="text" id="ghPath" value="${esc(s.ghPath)}" autocapitalize="off" spellcheck="false"></label></div>
    <div class="form-row"><label>Token<input type="password" id="ghToken" value="${esc(s.ghToken)}" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false"></label></div>
    <label class="check"><input type="checkbox" id="autoPub"${s.autoPublish ? ' checked' : ''}>Bei jeder Änderung am Lernplan automatisch aktualisieren</label>
    <div class="row" style="margin-top:12px"><button class="btn primary" data-act="saveGh">Speichern &amp; veröffentlichen</button></div>
    <p class="muted small">Hinweis: Bei kostenlosem GitHub ist das Repository öffentlich – der Lernplan (Fächer, Zeiten, Themen) ist dann für jeden mit dem Link sichtbar. Deine Unterlagen, Zusammenfassungen und Karten werden <b>nicht</b> hochgeladen.</p>
  </section>
  <section class="panel"><h2>Daten &amp; Sicherung</h2>
    <p class="muted" style="margin-top:-6px">Alles wird lokal auf diesem iPad gespeichert. Mach ab und zu eine Sicherung – z. B. in die Dateien-App/iCloud.</p>
    <div class="row"><button class="btn" data-act="backup">Sicherung exportieren</button>
      <label class="btn" style="flex-direction:row">Sicherung importieren<input type="file" accept=".json,application/json" data-change="restore" style="display:none"></label>
      <button class="btn ghost danger" data-act="wipe">Alle Daten löschen</button></div>
    <p class="muted small">${S.docs.length} Lerneinheiten · ${S.cards.length} Karten · ${S.mcs.length} MC · ${S.opens.length} offene Fragen · ${S.exams.length} Testprüfungen</p>
  </section>
  <section class="panel"><h2>Als App auf dem iPad</h2>
    <ol class="steps"><li>Diese Seite in <b>Safari</b> öffnen.</li><li>Teilen-Symbol (Quadrat mit Pfeil) → <b>Zum Home-Bildschirm</b>.</li><li>Ab jetzt startet die Lernapp im Vollbild wie eine normale App.</li></ol>
  </section>`;
  if (!s.ghOwner && /\.github\.io$/i.test(location.hostname)) {
    $('#ghOwner').value = location.hostname.split('.')[0];
    const seg = location.pathname.split('/').filter(Boolean)[0];
    $('#ghRepo').value = seg && !/\.html?$/.test(seg) ? seg : location.hostname;
  }
};
ACT.saveAi = () => { S.settings.apiKey = $('#apiKey').value.trim(); S.settings.model = $('#model').value; save(); toast('Gespeichert.'); renderNav(); };
ACT.testAi = async () => {
  ACT.saveAi();
  const ctrl = busy('Verbindung wird getestet …');
  try { const r = await claude([{ type: 'text', text: 'Antworte nur mit: OK' }], { max_tokens: 20, signal: ctrl.signal }); unbusy(); toast(r.text.trim() ? '✓ Verbindung funktioniert.' : 'Leere Antwort erhalten.'); }
  catch (e) { unbusy(); showError(e); }
};
CHG.swap = el => { S.settings.swapSwipe = el.checked; save(); };
ACT.saveGh = async () => {
  Object.assign(S.settings, { ghOwner: $('#ghOwner').value.trim(), ghRepo: $('#ghRepo').value.trim(), ghPath: $('#ghPath').value.trim() || 'lernplan.ics', ghToken: $('#ghToken').value.trim(), autoPublish: $('#autoPub').checked });
  await save(true);
  if (!ghReady()) return toast('Bitte alle Felder ausfüllen.');
  await ACT.publish();
  toast('Gespeichert. Abo-Link findest du unter „Lernplan“.', 5000);
};
ACT.backup = () => {
  const data = JSON.parse(JSON.stringify(S));
  data.settings.apiKey = ''; data.settings.ghToken = '';
  download(`Lernapp-Sicherung-${todayStr()}.json`, JSON.stringify(data), 'application/json');
  toast('Sicherung erstellt (ohne Schlüssel/Token).');
};
CHG.restore = async el => {
  const f = el.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data || !Array.isArray(data.subjects) || !Array.isArray(data.docs)) throw new Error('Keine gültige Lernapp-Sicherung.');
    if (!confirm('Aktuelle Daten durch die Sicherung ersetzen?')) return;
    const keep = { apiKey: S.settings.apiKey, ghToken: S.settings.ghToken };
    S = Object.assign(defaultState(), data);
    S.settings = Object.assign(defaultState().settings, data.settings || {});
    if (!S.settings.apiKey) S.settings.apiKey = keep.apiKey;
    if (!S.settings.ghToken) S.settings.ghToken = keep.ghToken;
    await save(true); rerender(); toast('Sicherung wiederhergestellt.');
  } catch (e) { showError(e); }
};
ACT.wipe = async () => {
  if (!confirm('Wirklich ALLE Daten löschen? Das kann nicht rückgängig gemacht werden.')) return;
  S = defaultState(); await save(true); rerender(); toast('Alle Daten gelöscht.');
};

// =========================================================
// Start
// =========================================================
async function init() {
  try { await Store.open(); } catch (e) { console.warn('IndexedDB nicht verfügbar', e); }
  try {
    const saved = await Store.get('state');
    if (saved && saved.subjects) {
      const d = defaultState();
      S = Object.assign(d, saved);
      S.settings = Object.assign(d.settings, saved.settings || {});
      S.plan = Object.assign(d.plan, saved.plan || {});
      S.plan.settings = Object.assign(defaultState().plan.settings, (saved.plan || {}).settings || {});
    }
  } catch (e) { console.warn(e); }
  S.subjects.forEach(x => { const i = OLD_COLORS.indexOf(x.color); if (i >= 0) x.color = COLORS[i]; });
  try { navigator.storage?.persist?.(); } catch (e) { }
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
}
init();
})();
