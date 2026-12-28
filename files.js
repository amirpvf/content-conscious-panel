/* The panel works on the same Markdown files the repo holds.
   This file reads and writes them; app.js only draws. */
(() => {
'use strict';

/* ---------- storage ---------- */
/* For now changes stay in this browser. A signed-in store with the same
   four functions (all, write, remove, reset) can replace this one. */
const KEY = 'content-conscious-changes';
const base = { ...(window.CC_FILES || {}) };
let changes = {};
try { changes = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { changes = {}; }

function flush() {
  try { localStorage.setItem(KEY, JSON.stringify(changes)); return true; } catch (e) { return false; }
}
const store = {
  all() {
    const out = { ...base };
    for (const [p, t] of Object.entries(changes)) { if (t === null) delete out[p]; else out[p] = t; }
    return out;
  },
  read(p) { return p in changes ? changes[p] : base[p]; },
  write(p, t) { changes[p] = t; return flush(); },
  remove(p) { if (p in base) changes[p] = null; else delete changes[p]; return flush(); },
  reset() { changes = {}; return flush(); },
  changed() { return Object.keys(changes).length; }
};

/* ---------- frontmatter ---------- */
function scalar(v) {
  v = v.trim();
  if (v === '' || v === 'null') return '';
  if (/^".*"$/.test(v)) { try { return JSON.parse(v); } catch (e) { return v.slice(1, -1); } }
  if (/^\[.*\]$/.test(v)) return v.slice(1, -1).split(',').map(scalar).filter(Boolean);
  return v;
}
function parseDoc(text) {
  text = String(text || '').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  const fm = {};
  if (m) {
    let key = '';
    for (const line of m[1].split('\n')) {
      const top = line.match(/^([\w-]+):\s*(.*)$/);
      const item = line.match(/^\s+-\s+([\w-]+):\s*(.*)$/);
      const more = line.match(/^\s+([\w-]+):\s*(.*)$/);
      if (top) { key = top[1]; fm[key] = scalar(top[2]); }
      else if (item && key) { if (!Array.isArray(fm[key])) fm[key] = []; fm[key].push({ [item[1]]: scalar(item[2]) }); }
      else if (more && Array.isArray(fm[key]) && fm[key].length) fm[key][fm[key].length - 1][more[1]] = scalar(more[2]);
    }
  }
  return { fm, body: m ? text.slice(m[0].length) : text };
}
const q = v => JSON.stringify(String(v ?? ''));
function setFm(text, key, raw) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return text;
  const re = new RegExp('^' + key + ':.*$', 'm');
  const line = key + ': ' + raw;
  const inner = re.test(m[1]) ? m[1].replace(re, () => line) : m[1] + '\n' + line;
  return '---\n' + inner + '\n---\n' + text.slice(m[0].length);
}

/* ---------- body helpers ---------- */
const EN = /\n---\n+## English/;
const persian = body => body.split(EN)[0];
const english = text => { const i = text.search(EN); return i < 0 ? '' : text.slice(i); };
function sections(body) {
  const out = {}; let name = '';
  for (const line of persian(body).split('\n')) {
    const h = line.match(/^## (.+)$/);
    if (h) { name = h[1].trim(); out[name] = ''; } else out[name] = (out[name] || '') + line + '\n';
  }
  return out;
}
const items = t => (t || '').split('\n').map(l => l.match(/^(?:\d+\.|-)\s+(.*)$/)).filter(Boolean).map(m => m[1].trim());
const plain = t => { const s = (t || '').trim(); return s === '—' ? '' : s; };

/* ---------- reading ---------- */
const ORDER = ['t-reel', 't-carousel', 't-youtube', 't-class', 't-talk', 't-90', 't-linkedin'];
/* These parts of idea.md have a place of their own on the idea's page. */
const APART = ['قالب', 'روش‌ها', 'چارچوب'];
const idOf = p => p.split('/').pop().replace(/\.md$/, '');
const rank = id => { const i = ORDER.indexOf(id); return i < 0 ? 99 : i; };

function load() {
  const files = store.all();
  const db = { files, formats: [], methods: [], projects: [], ideas: [], chats: [], rules: files['house-rules.md'] || '' };
  for (const [path, text] of Object.entries(files)) {
    let m;
    if (/^formats\/[^/]+\.md$/.test(path)) {
      const { fm, body } = parseDoc(text); const s = sections(body); const id = fm.id || idOf(path);
      db.formats.push({ id, path, title: fm.title || id, platform: fm.platform || '', length: fm.length || '', goal: fm.goal || '',
        frame: fm.frame || 'text', about: plain(s['توضیح']) });
    } else if (/^methods\/[^/]+\/[^/]+\.md$/.test(path)) {
      const { fm, body } = parseDoc(text); const s = sections(body); const id = fm.id || idOf(path);
      const intro = (s[''] || '').split('\n').filter(l => l.trim() && !l.startsWith('# ') && !l.startsWith('**منبع:**')).join('\n').trim();
      db.methods.push({ id, path, title: fm.title || id, category: fm.category || path.split('/')[1], source: fm.source || '', summary: intro,
        steps: items(s['مراحل']), goodFor: items(s['مناسب برای']), checks: items(s['بررسی']), example: plain(s['نمونه']) });
    } else if ((m = path.match(/^projects\/([^/]+)\/project\.md$/))) {
      const { fm, body } = parseDoc(text); const s = sections(body);
      db.projects.push({ slug: m[1], path, title: fm.title || m[1], about: (s[''] || '').replace(/^# .*$/m, '').trim(), updated: fm.updated || '' });
    } else if ((m = path.match(/^projects\/([^/]+)\/ideas\/([^/]+)\/idea\.md$/))) {
      const { fm, body } = parseDoc(text); const dir = path.replace(/idea\.md$/, ''); const s = sections(body);
      const roles = {};
      for (const l of items(s['روش‌ها'])) { const r = l.match(/\]\([^)]*\/([^/)]+)\.md\)\s*[:：]\s*(.+)$/); if (r) roles[r[1]] = r[2].trim(); }
      db.ideas.push({ project: m[1], slug: m[2], path, dir, title: fm.title || m[2], status: fm.status || 'idea', format: fm.format || '',
        methods: Array.isArray(fm.methods) ? fm.methods : [], roles, updated: fm.updated || '', text: (s['ایده'] || '').trim(), plan: (s['چارچوب'] || '').trim(),
        notes: Object.entries(s).filter(([k, v]) => k && !APART.includes(k) && v.trim()).map(([k, v]) => ({ title: k, text: v.trim() })),
        final: files[dir + 'final.md'] ? parseDoc(files[dir + 'final.md']).body.replace(/^\s*# .*$/m, '').replace(/[ \t]+$/gm, '').trim() : '',
        drafts: Object.keys(files).filter(p => p.startsWith(dir + 'drafts/') && p.endsWith('.md')).sort().reverse() });
    } else if ((m = path.match(/^projects\/([^/]+)\/ideas\/([^/]+)\/chats\/([^/]+)\.md$/)) && m[3] !== 'README') {
      db.chats.push(readChat(path, text, m[1], m[2]));
    }
  }
  db.formats.sort((a, b) => rank(a.id) - rank(b.id) || a.title.localeCompare(b.title, 'fa'));
  db.methods.sort((a, b) => a.title.localeCompare(b.title, 'fa'));
  db.ideas.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  db.chats.sort((a, b) => String(b.started).localeCompare(String(a.started)) || b.path.localeCompare(a.path));
  return db;
}

/* A reply can hold its own headings, so only "## <speaker> · <date>" starts a turn. */
function readChat(path, text, project, idea) {
  const { fm, body } = parseDoc(text);
  const ai = String(fm.ai || idOf(path).split('-')[1] || '').toLowerCase();
  const turns = []; let cur = null; let loose = '';
  for (const line of body.split('\n')) {
    const h = line.match(/^## (.+?)(?: · (\d{4}-\d{2}-\d{2}.*))?\s*$/);
    const who = h && h[1].trim().toLowerCase();
    if (h && (who === 'امیر' || who === ai)) { cur = { me: who === 'امیر', at: h[2] || '', text: '' }; turns.push(cur); }
    else if (cur) cur.text += line + '\n';
    else loose += line + '\n';
  }
  turns.forEach(t => { t.text = t.text.trim(); });
  return { path, id: idOf(path), project, idea, ai, title: fm.title || '', sample: fm.sample === 'true', started: fm.started || '', turns, loose: loose.trim(), text };
}

/* ---------- writing ---------- */
const lines = v => (Array.isArray(v) ? v : String(v || '').split('\n')).map(s => s.trim()).filter(Boolean);
const numbered = v => lines(v).map((s, i) => (i + 1) + '. ' + s).join('\n') || '—';
const bullets = v => lines(v).map(s => '- ' + s).join('\n') || '—';

/* Frontmatter the form does not know about (title_en, for one) stays in the file. */
function keep(old, known) {
  const m = String(old || '').match(/^---\n([\s\S]*?)\n---/);
  if (!m) return '';
  let on = false;
  return m[1].split('\n').filter(l => { const k = l.match(/^([\w-]+):/); if (k) on = !known.includes(k[1]); return on; }).map(l => l + '\n').join('');
}
function formatText(f, old) {
  return `---\nid: ${f.id}\ntype: format\ntitle: ${q(f.title)}\n${keep(old, ['id', 'type', 'title', 'platform', 'length', 'goal', 'frame'])}platform: ${q(f.platform)}\nlength: ${q(f.length)}\ngoal: ${q(f.goal)}\nframe: ${f.frame}\n---\n\n# ${f.title}\n\n- **بستر:** ${f.platform}\n- **طول:** ${f.length}\n- **هدف:** ${f.goal}\n\n## توضیح\n\n${f.about}\n` + english(old || '');
}
function methodText(m, old) {
  return `---\nid: ${m.id}\ntype: method\ncategory: ${m.category}\ntitle: ${q(m.title)}\n${keep(old, ['id', 'type', 'category', 'title', 'source'])}source: ${q(m.source)}\n---\n\n# ${m.title}\n\n${m.summary}\n\n**منبع:** ${m.source}\n\n## مراحل\n\n${numbered(m.steps)}\n\n## مناسب برای\n\n${bullets(m.goodFor)}\n\n## بررسی\n\n${bullets(m.checks)}\n\n## نمونه\n\n${m.example || '—'}\n` + english(old || '');
}
function projectText(p, day) {
  return `---\ntitle: ${q(p.title)}\nslug: ${p.slug}\ncreated: ${day}\nupdated: ${day}\n---\n\n# ${p.title}\n\n${p.about}\n\n## ایده‌ها\n`;
}
function ideaText(i, day) {
  return `---\ntitle: ${q(i.title)}\nproject: ${i.project}\nstatus: idea\nformat: ${i.format}\nmethods: [${i.methods.join(', ')}]\ncreated: ${day}\nupdated: ${day}\napproved: []\n---\n\n# ${i.title}\n\n## ایده\n\n${i.text}\n\n## چارچوب\n\n## تصمیم‌ها و یادداشت‌ها\n\n## پیش‌نویس فعلی\n\n## تاریخچه\n\n- ${day} · پنل: ایده ساخته شد\n`;
}
/* Replaces the text under one "## heading", or adds the heading when it is missing. */
function setSection(text, name, value) {
  const all = text.split('\n'), at = all.findIndex(l => l.trim() === '## ' + name);
  if (at < 0) return text.trimEnd() + `\n\n## ${name}\n\n${value}\n`;
  let end = all.findIndex((l, i) => i > at && /^## /.test(l)); if (end < 0) end = all.length;
  return [...all.slice(0, at + 1), '', ...(value ? [value, ''] : []), ...all.slice(end)].join('\n').trimEnd() + '\n';
}
/* The project's opening text sits between its title and the first "## ". */
function setAbout(text, title, about) {
  const head = (text.match(/^---\n[\s\S]*?\n---\n?/) || [''])[0], rest = text.slice(head.length), at = rest.search(/^## /m);
  return `${head}\n# ${title}\n\n${about ? about + '\n\n' : ''}${at < 0 ? '' : rest.slice(at)}`;
}
/* Two spaces at a line's end keep single line breaks when the file is read on GitHub. */
function finalText(i, text, old) {
  const head = (String(old || '').match(/^---\n[\s\S]*?\n---\n/) || [`---\ntitle: ${q(i.title)}\nproject: ${i.project}\nidea: ${i.slug}\nformat: ${i.format}\n---\n`])[0];
  const all = text.replace(/\r\n/g, '\n').trim().split('\n').map(l => l.trimEnd());
  return `${head}\n# ${i.title}\n\n${all.map((l, n) => l && all[n + 1] ? l + '  ' : l).join('\n')}\n`;
}

/* Pasted chats often carry "You said:" / "ChatGPT said:" lines. Unless both sides
   are labelled that way, the text is kept whole rather than guessed at. */
const ME = /^(?:you said\s*:?|(?:you|human|user|من|امیر|شما گفتید)\s*:)$/i;
const AI = /^(?:(?:chatgpt said|claude responded|claude said|gemini said)\s*:?|(?:chatgpt|claude|gemini|assistant|کلاد|چت‌جی‌پی‌تی)\s*:)$/i;
function chatText(c) {
  const pasted = c.text.replace(/\r\n/g, '\n').trim();
  if (/^---\n[\s\S]*?\n---/.test(pasted) && parseDoc(pasted).fm.ai) return pasted + '\n';
  const all = pasted.split('\n');
  const labelled = all.some(l => ME.test(l.trim())) && all.some(l => AI.test(l.trim()));
  const body = !labelled ? pasted : all.map(l => ME.test(l.trim()) ? '\n## امیر · ' + c.day + '\n' : AI.test(l.trim()) ? '\n## ' + c.ai + ' · ' + c.day + '\n' : l).join('\n').trim();
  return `---\nproject: ${c.project}\nidea: ${c.idea}\nai: ${c.ai}\ntitle: ${q(c.title)}\nstarted: ${c.day}\n---\n\n${body}\n`;
}

const LATIN = { 'ا': 'a', 'آ': 'a', 'ب': 'b', 'پ': 'p', 'ت': 't', 'ث': 's', 'ج': 'j', 'چ': 'ch', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'ژ': 'zh', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'z', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'gh', 'ک': 'k', 'گ': 'g', 'ل': 'l', 'م': 'm', 'ن': 'n', 'و': 'v', 'ه': 'h', 'ی': 'y', 'ئ': 'y', 'أ': 'a', 'ؤ': 'o' };
function slug(title, taken) {
  const digits = String(title).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  let s = [...digits.toLowerCase()].map(c => LATIN[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item';
  const root = s; let n = 2;
  while (taken(s)) s = root + '-' + n++;
  return s;
}

window.CC = { store, load, parseDoc, setFm, setSection, setAbout, finalText, slug, formatText, methodText, projectText, ideaText, chatText, q };
})();
