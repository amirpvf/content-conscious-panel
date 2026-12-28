(() => {
'use strict';
const { store, load, setFm, slug } = window.CC;
const $ = id => document.getElementById(id);
const main = $('main'), drawer = $('drawer'), formBox = $('form'), toastBox = $('toast');
let db = load();
let aiFilter = '';
/* While the gate is up (loading, sign-in, a problem) the app's own frame stays hidden. */
const gated = () => 'gate' in document.body.dataset;

/* ---------- words ---------- */
const CATS = { structure: 'ساختار', presentation: 'ارائه', hook: 'قلاب', tool: 'ابزار', style: 'سبک' };
const STATUS = { idea: 'ایده', 'in-progress': 'در حال کار', done: 'تمام‌شده', parked: 'کنار گذاشته' };
const FRAMES = { vertical: 'ویدیوی عمودی', wide: 'ویدیوی افقی', slides: 'چند اسلاید', text: 'نوشته', stage: 'صحنه', class: 'کلاس', timer: 'زمان کوتاه' };
const AIS = { claude: 'کلاد', chatgpt: 'چت‌جی‌پی‌تی', gemini: 'جمینای', other: 'هوش مصنوعی دیگر' };
const aiName = a => AIS[a] || a || 'هوش مصنوعی';

/* ---------- helpers ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n).toLocaleString('fa-IR', { useGrouping: false });
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const day = s => { const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/); if (!m) return ''; const d = new Date(+m[1], m[2] - 1, +m[3]); return new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d) + (m[4] ? '، ' + num(+m[4]) + ':' + num(+m[5]).padStart(2, '۰') : ''); };
const byId = (list, id) => list.find(x => x.id === id);
const join = l => esc(l.filter(Boolean).join('، '));
const ideaAt = (p, s) => db.ideas.find(i => i.project === p && i.slug === s);
const projectAt = s => db.projects.find(p => p.slug === s);
const ideaUrl = (i, tab) => `#/projects/${i.project}/${i.slug}${tab ? '/' + tab : ''}`;
const chatUrl = c => `#/projects/${c.project}/${c.idea}/chats/${c.id}`;
const chatsOf = i => db.chats.filter(c => c.project === i.project && c.idea === i.slug);

function routeOf(path) {
  let m;
  if (/^formats\//.test(path)) return '#/formats';
  if ((m = path.match(/^methods\/[^/]+\/([^/]+)\.md$/))) return '#/methods/' + m[1];
  if ((m = path.match(/^projects\/([^/]+)\/ideas\/([^/]+)\/chats\/([^/]+)\.md$/))) return `#/projects/${m[1]}/${m[2]}/chats/${m[3]}`;
  if ((m = path.match(/^projects\/([^/]+)\/ideas\/([^/]+)\/final\.md$/))) return `#/projects/${m[1]}/${m[2]}/final`;
  if ((m = path.match(/^projects\/([^/]+)\/ideas\/([^/]+)\//))) return `#/projects/${m[1]}/${m[2]}`;
  if ((m = path.match(/^projects\/([^/]+)\//))) return '#/projects/' + m[1];
  return '';
}
function link(text, href, from) {
  if (/^https?:\/\//.test(href)) return `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  let to = '';
  try { to = routeOf(decodeURIComponent(new URL(href, 'http://x/' + from).pathname.slice(1))); } catch (e) { /* not an address: show the words alone */ }
  return to ? `<a href="${esc(to)}">${text}</a>` : text;
}
/* Code is cut out first, so nothing inside it is read as bold or a link. */
const inline = (s, from) => s.split(/(`[^`]+`)/).map((part, i) => i % 2
  ? `<code dir="auto">${esc(part.slice(1, -1))}</code>`
  : esc(part).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, h) => link(t, h, from))).join('');
function md(text, from = '') {
  const out = []; let para = [], list = null, code = null;
  const endPara = () => { if (para.length) out.push('<p dir="auto">' + para.map(l => inline(l, from)).join('<br>') + '</p>'); para = []; };
  const endList = () => { if (list) out.push(`<${list.tag}>${list.items.map(i => `<li dir="auto">${i}</li>`).join('')}</${list.tag}>`); list = null; };
  for (const line of String(text).split('\n')) {
    if (/^```/.test(line)) { if (code) { out.push('<pre dir="auto"><code>' + esc(code.join('\n')) + '</code></pre>'); code = null; } else { endPara(); endList(); code = []; } continue; }
    if (code) { code.push(line); continue; }
    const h = line.match(/^#{1,6}\s+(.*)$/), b = line.match(/^\s*[-*]\s+(.*)$/), n = line.match(/^\s*[\d۰-۹]+[.)]\s+(.*)$/);
    if (h) { endPara(); endList(); out.push(`<h3 dir="auto">${inline(h[1], from)}</h3>`); }
    else if (b || n) { endPara(); const tag = b ? 'ul' : 'ol'; if (!list || list.tag !== tag) { endList(); list = { tag, items: [] }; } list.items.push(inline((b || n)[1], from)); }
    else if (!line.trim()) { endPara(); endList(); }
    else { endList(); para.push(line.trimEnd()); }
  }
  if (code) out.push('<pre dir="auto"><code>' + esc(code.join('\n')) + '</code></pre>');
  endPara(); endList();
  return out.join('');
}

/* The outline of a format: what it looks like, never what goes in it. */
const SHAPES = {
  vertical: '<rect class="a" x="28" y="6" width="40" height="84" rx="7"/><path class="b" d="M42 37l17 11-17 11z"/>',
  wide: '<rect class="a" x="5" y="20" width="86" height="56" rx="7"/><path class="b" d="M40 36l19 12-19 12z"/>',
  slides: '<rect class="c" x="8" y="24" width="38" height="48" rx="6"/><rect class="a" x="22" y="19" width="46" height="58" rx="6"/><rect class="b" x="41" y="14" width="50" height="68" rx="6"/>',
  text: '<rect class="a" x="16" y="8" width="64" height="80" rx="7"/><path class="l b" d="M68 25H30"/><path class="l d" d="M68 40H28M68 53H28M68 66H46"/>',
  stage: '<circle class="b" cx="48" cy="24" r="12"/><path class="b" d="M28 62a20 20 0 0 1 40 0z"/><path class="a" d="M10 62h76v8H10z"/><path class="l d" d="M18 84h.1M33 84h.1M48 84h.1M63 84h.1M78 84h.1"/>',
  class: '<rect class="a" x="10" y="10" width="76" height="44" rx="6"/><path class="l b" d="M74 25H44"/><path class="l d" d="M74 38H56"/><circle class="d" cx="24" cy="74" r="9"/><circle class="d" cx="48" cy="74" r="9"/><circle class="d" cx="72" cy="74" r="9"/>',
  timer: '<circle class="a" cx="48" cy="48" r="40"/><path class="b" d="M48 48V8a40 40 0 0 1 0 80z"/>'
};
const shape = f => `<svg class="shape" viewBox="0 0 96 96" aria-hidden="true">${SHAPES[f.frame] || SHAPES.text}</svg>`;

/* ---------- pages ---------- */
const crumbs = l => `<nav class="crumb" aria-label="مسیر">${l.map(([t, h]) => `<a href="${h}">${esc(t)}</a>`).join('<span aria-hidden="true">/</span>')}</nav>`;
const empty = (title, text, button) => `<div class="empty"><h2>${title}</h2><p>${text}</p>${button || ''}</div>`;
const missing = () => '<div class="empty"><h1>پیدا نشد</h1><p>این صفحه دیگه وجود نداره یا نشونیش عوض شده.</p><a class="btn" href="#/">رفتن به پروژه‌ها</a></div>';

function projects() {
  const add = '<button type="button" class="primary" data-new="project">پروژهٔ تازه</button>';
  if (!db.projects.length) return '<div class="head"><h1>پروژه‌ها</h1></div>' + empty('هنوز پروژه‌ای نیست', 'اولین پروژه‌ات رو بساز تا ایده‌هات رو توش بذاری.', add);
  return `<div class="head"><h1>پروژه‌ها</h1>${add}</div><div class="stack">${db.projects.map(p => {
    const n = db.ideas.filter(i => i.project === p.slug).length;
    return `<a class="tile" href="#/projects/${esc(p.slug)}"><div><h2>${esc(p.title)}</h2><p>${esc(p.about)}</p></div><span class="count">${n ? num(n) + ' ایده' : 'بدون ایده'}</span></a>`;
  }).join('')}</div>`;
}

function project(slugName) {
  const p = projectAt(slugName); if (!p) return missing();
  const list = db.ideas.filter(i => i.project === p.slug);
  const add = `<button type="button" class="primary" data-new="idea" data-project="${esc(p.slug)}">ایدهٔ تازه</button>`;
  return crumbs([['پروژه‌ها', '#/']]) + `<div class="head"><div><h1>${esc(p.title)}</h1><p>${esc(p.about)}</p></div><div class="tools"><button type="button" data-act="edit-project">ویرایش پروژه</button>${list.length ? add : ''}</div></div>` +
    (list.length ? `<div class="stack">${list.map(i => {
      const f = byId(db.formats, i.format), n = chatsOf(i).length;
      return `<a class="tile" href="${ideaUrl(i)}"><div><h2>${esc(i.title)}</h2><p>${join([f ? f.title : 'بدون قالب', n ? num(n) + ' گفت‌وگو' : 'بدون گفت‌وگو'])}</p></div><span class="status" data-s="${esc(i.status)}">${esc(STATUS[i.status] || i.status)}</span></a>`;
    }).join('')}</div>` : empty('این پروژه هنوز ایده‌ای نداره', 'یه ایده بساز؛ گفت‌وگوها و متن نهاییش توی صفحهٔ خودش جمع میشه.', add));
}

const TABS = { chats: 'گفت‌وگوها', final: 'متن نهایی', plan: 'قالب و روش', notes: 'یادداشت‌ها' };
function idea(p, name, tab, chatId) {
  const i = ideaAt(p, name); if (!i) return missing();
  const cur = TABS[tab] ? tab : 'chats', list = chatsOf(i), pr = projectAt(p);
  if (chatId && !byId(list, chatId)) return missing();
  const panel = { chats: () => ideaChats(i, list, chatId), final: () => ideaFinal(i), plan: () => ideaPlan(i), notes: () => ideaNotes(i) }[cur]();
  return crumbs([['پروژه‌ها', '#/'], [pr ? pr.title : p, '#/projects/' + p]]) +
    `<div class="head"><div class="idea-title"><h1>${esc(i.title)}</h1><span class="status" data-s="${esc(i.status)}">${esc(STATUS[i.status] || i.status)}</span></div><button type="button" data-act="edit-idea">ویرایش ایده</button></div>
    <nav class="tabs" aria-label="بخش‌های ایده">${Object.entries(TABS).map(([k, t]) => `<a href="${ideaUrl(i, k)}"${k === cur ? ' aria-current="page"' : ''}>${t}${k === 'chats' && list.length ? ` (${num(list.length)})` : ''}</a>`).join('')}</nav>${panel}`;
}

const chatLabel = c => c.title || (c.turns.find(t => t.me) || c.turns[0] || { text: c.loose }).text.replace(/\s+/g, ' ').slice(0, 90);
function ideaChats(i, list, id) {
  const add = `<button type="button" class="${list.length ? '' : 'primary'}" data-new="chat" data-idea="${esc(i.project + '/' + i.slug)}">افزودن گفت‌وگو</button>`;
  if (!list.length) return empty('هنوز گفت‌وگویی برای این ایده نیست', 'متن کامل گفت‌وگوت با کلاد، چت‌جی‌پی‌تی یا هر هوش مصنوعی دیگه رو اینجا بذار.', add);
  const cur = byId(list, id) || list[0];
  return `<div class="chat-layout${id ? ' reading-one' : ''}"><div class="chat-col"><div class="chat-list">${list.map(c => `<a class="chat-item" href="${chatUrl(c)}"${c === cur ? ' aria-current="true"' : ''}><h3>${esc(chatLabel(c))}</h3><p>${join([aiName(c.ai), day(c.started)])}</p></a>`).join('')}</div>${add}</div>${reader(cur, i)}</div>`;
}
function reader(c, i) {
  return `<article class="reading" aria-label="متن گفت‌وگو"><p class="back-list"><a href="${ideaUrl(i, 'chats')}">برگشت به فهرست گفت‌وگوها</a></p>
    <div class="head"><div><h2>${esc(c.title || 'گفت‌وگو با ' + aiName(c.ai))}</h2><p>${join([aiName(c.ai), day(c.started)])}</p></div>
    <div class="tools"><button type="button" data-act="copy-chat" data-path="${esc(c.path)}">کپی متن</button><button type="button" class="danger" data-act="del-chat" data-path="${esc(c.path)}" data-to="${esc(ideaUrl(i, 'chats'))}">حذف</button></div></div>
    ${c.sample ? '<p class="note">این گفت‌وگو نمونه‌ست تا ظاهر صفحه رو ببینی. هر وقت خواستی حذفش کن.</p>' : ''}
    ${c.loose ? `<div class="md">${md(c.loose, c.path)}</div>` : ''}
    <div class="turns">${c.turns.map(t => `<div class="turn${t.me ? ' me' : ''}"><p class="who">${t.me ? 'امیر' : esc(aiName(c.ai))}<span>${esc(day(t.at))}</span></p><div class="md">${md(t.text, c.path)}</div></div>`).join('')}</div></article>`;
}
function ideaFinal(i) {
  const old = i.drafts.length ? `<section class="older"><h2>نسخه‌های قبلی</h2>${i.drafts.map(d => `<details><summary>${esc(day(d.split('/').pop().replace(/^(\d{4})(\d{2})(\d{2}).*$/, '$1-$2-$3')) || d.split('/').pop())}</summary><div class="md">${md(window.CC.parseDoc(db.files[d]).body, d)}</div></details>`).join('')}</section>` : '';
  if (!i.final) return empty('هنوز متن نهایی نداره', 'وقتی متن آماده شد، اینجا می‌مونه.', '<button type="button" class="primary" data-act="edit-final">نوشتن متن نهایی</button>') + old;
  return `<article class="reading"><div class="tools"><button type="button" data-act="copy-final">کپی متن</button><button type="button" data-act="edit-final">ویرایش متن</button></div><div class="script">${i.final.split(/\n{2,}/).map(b => `<p>${b.split('\n').map(esc).join('<br>')}</p>`).join('')}</div></article>${old}`;
}
function ideaPlan(i) {
  const f = byId(db.formats, i.format), ms = i.methods.map(id => byId(db.methods, id)).filter(Boolean);
  const pick = t => `<button type="button" class="primary" data-act="edit-idea">${t}</button>`;
  if (!f) return empty('هنوز قالبی انتخاب نشده', 'اول قالب رو انتخاب کن، بعد روش. چارچوب این ایده بعد از انتخاب روش اینجا دیده میشه.', pick('انتخاب قالب و روش'));
  return `<section class="part"><h2>قالب</h2><div class="fmt flat">${shape(f)}<div><h3>${esc(f.title)}</h3><p class="facts">${join([f.length, f.goal])}</p><p>${esc(f.about)}</p></div></div></section>` +
    (ms.length || i.plan ? `<section class="part"><h2>چارچوب</h2><div>${i.plan ? `<div class="md plan">${md(i.plan, i.path)}</div>` : ''}<div class="applied">${ms.map(m => `<div><h3><a href="#/methods/${esc(m.id)}">${esc(m.title)}</a></h3>${i.roles[m.id] ? `<p class="facts">${esc(i.roles[m.id])}</p>` : ''}<ol class="num">${m.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>`).join('')}</div></div></section>`
      : `<section class="part"><h2>چارچوب</h2>${empty('روش هنوز انتخاب نشده', 'با انتخاب روش، چارچوب این ایده همین‌جا دیده میشه.', pick('انتخاب روش'))}</section>`);
}
const ideaNotes = i => i.notes.length ? `<div class="reading">${i.notes.map(n => `<section class="note-part"><h2>${esc(n.title)}</h2><div class="md">${md(n.text, i.path)}</div></section>`).join('')}</div>`
  : empty('هنوز یادداشتی نیست', 'متن ایده، تصمیم‌ها و تاریخچهٔ کار اینجا جمع میشه.', '<button type="button" class="primary" data-act="edit-idea">نوشتن متن ایده</button>');

function chats() {
  const ais = [...new Set(db.chats.map(c => c.ai))];
  if (aiFilter && !ais.includes(aiFilter)) aiFilter = '';
  const list = db.chats.filter(c => !aiFilter || c.ai === aiFilter);
  const add = '<button type="button" class="primary" data-new="chat">افزودن گفت‌وگو</button>';
  if (!db.chats.length) return '<div class="head"><h1>گفت‌وگوها</h1></div>' + empty('هنوز گفت‌وگویی ذخیره نشده', 'هر گفت‌وگو کنار ایدهٔ خودش ذخیره میشه و اینجا هم توی فهرست میاد.', add);
  return `<div class="head"><div><h1>گفت‌وگوها</h1><p>همهٔ گفت‌وگوهای همهٔ ایده‌ها. هر کدوم توی صفحهٔ ایدهٔ خودش باز میشه.</p></div>${add}</div>
    ${ais.length > 1 ? `<div class="filters" role="group" aria-label="نمایش بر اساس هوش مصنوعی"><button type="button" data-ai="" aria-pressed="${!aiFilter}">همه</button>${ais.map(a => `<button type="button" data-ai="${esc(a)}" aria-pressed="${aiFilter === a}">${esc(aiName(a))}</button>`).join('')}</div>` : ''}
    <div class="stack">${list.map(c => { const i = ideaAt(c.project, c.idea); return `<a class="tile" href="${chatUrl(c)}"><div><h2>${esc(chatLabel(c))}</h2><p>${join([i && i.title, day(c.started)])}</p></div><span class="status">${esc(aiName(c.ai))}</span></a>`; }).join('')}</div>`;
}

const formats = () => `<div class="head"><div><h1>قالب‌ها</h1><p>هر قالب معمولاً چه‌جوریه. چارچوب محتوا از روش میاد و توی صفحهٔ هر ایده دیده میشه.</p></div><button type="button" class="primary" data-new="format">قالب تازه</button></div>
  <div class="fmts">${db.formats.map(f => `<article class="fmt">${shape(f)}<div><h2>${esc(f.title)}</h2><p class="facts">${join([f.platform, f.length, f.goal])}</p><p>${esc(f.about)}</p><button type="button" class="quiet" data-act="edit-format" data-id="${esc(f.id)}" aria-label="ویرایش ${esc(f.title)}">ویرایش</button></div></article>`).join('')}</div>`;

function methods() {
  const cats = [...new Set([...Object.keys(CATS), ...db.methods.map(m => m.category)])];
  return `<div class="head"><div><h1>روش‌ها</h1><p>روش همیشه برای یه قالب انتخاب میشه. روی هر کدوم بزن تا مرحله‌هاش رو ببینی.</p></div><button type="button" class="primary" data-new="method">روش تازه</button></div>` +
    cats.map(c => { const l = db.methods.filter(m => m.category === c); return l.length ? `<section class="cat"><h2>${esc(CATS[c] || c)}</h2><div class="cat-list">${l.map(m => `<a class="row-link" href="#/methods/${esc(m.id)}"><h3>${esc(m.title)}</h3><p>${esc(m.summary)}</p></a>`).join('')}</div></section>` : ''; }).join('');
}

function search(term) {
  const t = term.trim().toLowerCase();
  const cut = s => { const x = s.replace(/\s+/g, ' '); const at = x.toLowerCase().indexOf(t); if (at < 0) return esc(x.slice(0, 120)); const a = Math.max(0, at - 50); return (a ? '…' : '') + esc(x.slice(a, at)) + '<mark>' + esc(x.slice(at, at + t.length)) + '</mark>' + esc(x.slice(at + t.length, at + t.length + 80)); };
  const hit = (href, title, body) => (title + ' ' + body).toLowerCase().includes(t) ? `<a class="row-link" href="${href}"><h3>${esc(title)}</h3><p>${cut(body)}</p></a>` : '';
  const groups = [
    ['پروژه‌ها', db.projects.map(p => hit('#/projects/' + p.slug, p.title, p.about))],
    ['ایده‌ها', db.ideas.map(i => hit(ideaUrl(i), i.title, i.notes.map(n => n.text).join(' ')))],
    ['متن‌های نهایی', db.ideas.filter(i => i.final && i.final.toLowerCase().includes(t)).map(i => hit(ideaUrl(i, 'final'), i.title, i.final))],
    ['گفت‌وگوها', db.chats.map(c => hit(chatUrl(c), chatLabel(c), c.loose + ' ' + c.turns.map(x => x.text).join(' ')))],
    ['قالب‌ها', db.formats.map(f => hit('#/formats', f.title, [f.platform, f.length, f.goal, f.about].join('، ')))],
    ['روش‌ها', db.methods.map(m => hit('#/methods/' + m.id, m.title, [m.summary, m.source, ...m.steps, ...m.checks, ...m.goodFor].join('، ')))]
  ].map(([n, l]) => [n, l.filter(Boolean)]).filter(g => t && g[1].length);
  return `<div class="head"><h1>نتیجهٔ جست‌وجوی «${esc(term)}»</h1></div>` + (groups.map(([n, l]) => `<section class="cat"><h2>${n}</h2><div class="cat-list">${l.join('')}</div></section>`).join('') || empty('چیزی پیدا نشد', 'یه کلمهٔ کوتاه‌تر رو امتحان کن.'));
}

/* ---------- connecting AIs ---------- */
const ui = t => `<bdi class="ui" dir="ltr">${t}</bdi>`;
const out = (href, t) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${t}</a>`;
const HOW = [
  ['کلاد', [`${out('https://claude.ai/customize/connectors', 'صفحهٔ اتصال‌های کلاد')} رو باز کن.`, `${ui('Add')} رو بزن، برو روی ${ui('Custom')} و ${ui('Web')} رو انتخاب کن.`, `نشانی بالا رو بچسبون و ${ui('Continue')} و آخرش ${ui('Add')} رو بزن.`, 'همین پنل باز میشه؛ وارد شو و اجازه بده.'], `اگه ${ui('Custom')} رو ندیدی، شاید حسابت سازمانیه و فقط مدیرش می‌تونه اضافه کنه. توی حساب رایگان هم فقط یه اتصال میشه داشت.`],
  ['چت‌جی‌پی‌تی', [`${out('https://chatgpt.com/plugins', 'صفحهٔ افزونه‌ها')} رو توی مرورگر باز کن.`, `دکمهٔ + و بعد ${ui('Add custom MCP server')} رو بزن.`, `نشانی بالا رو بچسبون و برای ورود ${ui('OAuth')} رو انتخاب کن.`, 'همین پنل باز میشه؛ اجازه بده.'], 'این بخش رسماً برای حساب‌های کاری و آموزشیه؛ توی حساب شخصی شاید نبینیش.'],
  ['جمینای', [`${out('https://gemini.google.com', 'جمینای')} رو توی مرورگر باز کن.`, `${ui('Settings')} و بعد ${ui('Connected Apps')} رو بزن.`, `زیر ${ui('Custom apps')} نشانی بالا رو بچسبون.`, 'همین پنل باز میشه؛ اجازه بده.'], 'رسماً فقط برای حساب شخصی توی آمریکا و به زبان انگلیسیه.']
];
function connect() {
  setTimeout(showConnections);
  return `<div class="head"><div><h1>اتصال هوش مصنوعی</h1><p>هر هوش مصنوعی که وصل بشه، می‌تونه روش، قالب، ایده و گفت‌وگو رو مستقیم همین‌جا ذخیره کنه.</p></div></div>
    <section class="cat"><h2>نشانی اتصال</h2><div class="door"><input id="door" dir="ltr" readonly value="${esc(store.door)}" aria-label="نشانی اتصال"><button type="button" class="primary" data-act="copy-door">کپی نشانی</button></div></section>
    <section class="cat"><h2>راه وصل کردن</h2><div class="cat-list how">${HOW.map(([name, steps, note]) => `<div><h3>${name}</h3><ol>${steps.map(s => `<li>${s}</li>`).join('')}</ol><p class="muted small">${note}</p></div>`).join('')}</div></section>
    <section class="cat"><h2>وصل‌شده‌ها</h2><div id="connections" aria-live="polite"><p class="muted">در حال گرفتن فهرست…</p></div></section>`;
}
async function showConnections() {
  const r = await store.connections(), box = $('connections'); if (!box) return;
  box.innerHTML = !r.ok ? '<p class="muted">فهرست گرفته نشد. صفحه رو تازه کن.</p>'
    : !r.list.length ? '<p class="muted">هنوز چیزی وصل نیست.</p>'
    : `<ul class="connected">${r.list.map(c => `<li><div><h3><bdi>${esc(c.name || 'برنامهٔ بی‌نام')}</bdi></h3><p class="muted small">${esc(day(c.since))}</p></div><button type="button" class="danger" data-act="disconnect" data-id="${esc(c.id)}" aria-label="قطع کردن ${esc(c.name)}">قطع کردن</button></li>`).join('')}</ul>`;
}
/* The name an app gives itself proves nothing. Where the answer goes does. */
const KNOWN = [[/^claude\.(ai|com)$/, 'کلاد'], [/^chatgpt\.com$/, 'چت‌جی‌پی‌تی'], [/^(gemini\.google\.com|oauth-redirect(-sandbox|-test)?\.googleusercontent\.com)$/, 'جمینای'], [/^(localhost|127\.0\.0\.1|\[::1\])$/, 'یه برنامه روی همین دستگاه']];
const wants = () => { const id = new URLSearchParams(location.search).get('authorization_id') || ''; return /^[\w-]{6,200}$/.test(id) ? id : ''; };
function goBack(back) {
  let to = null; try { to = new URL(back); } catch (e) { /* not an address */ }
  if (!to || /^(javascript|data|blob|file|vbscript):$/.test(to.protocol)) return problem('gone');
  gate('<p class="gate-wait" role="status">در حال برگشتن…</p>', 'در حال برگشتن', 'fa');
  location.assign(to.href);
}
async function permission(id) {
  if (window.top !== window.self) return problem('gone');
  const r = await store.asked(id);
  if (r.code === 'signed-out') { await store.signOut(); return login(); }
  if (!r.ok) return problem(r.code);
  if (r.back) return goBack(r.back);
  let host = ''; try { host = new URL(r.to).hostname; } catch (e) { /* shown as unknown */ }
  const known = (KNOWN.find(([at]) => at.test(host)) || [])[1];
  gate(`<div class="gate-box" id="permission"><h1>${known || 'یه برنامهٔ ناشناس'} می‌خواد وصل بشه</h1>
    <p>${known ? 'اگه خودت همین الان شروعش کردی، اجازه بده.' : `خودش رو «<bdi>${esc(r.name || 'بی‌نام')}</bdi>» معرفی کرده و جواب به <bdi class="ui" dir="ltr">${esc(host || r.to)}</bdi> میره. اگه خودت شروعش نکردی، اجازه نده.`}</p>
    <ul class="can"><li>همهٔ پروژه‌ها، ایده‌ها، گفت‌وگوها، قالب‌ها و روش‌ها رو می‌بینه.</li><li>می‌تونه چیز تازه اضافه کنه و نوشته‌ها رو عوض کنه.</li><li>نمی‌تونه چیزی رو حذف کنه.</li></ul>
    <div class="tools"><button type="button" class="${known ? 'primary' : ''}" data-act="allow">اجازه میدم</button><button type="button" class="${known ? '' : 'primary'}" data-act="refuse">نه، وصل نشه</button></div></div>`, 'اجازهٔ اتصال', 'fa');
  main.focus({ preventScroll: true });
}
async function reply(yes) {
  for (const b of main.querySelectorAll('button')) b.disabled = true;
  const r = await store.answer(wants(), yes);
  if (r.ok) goBack(r.back); else problem(r.code);
}

/* ---------- the gate: loading, sign-in, problems. In English, except the page that gives an AI permission ---------- */
const CANT_OPEN = {
  offline: 'The server did not answer, or you are offline.',
  'no-access': 'This account does not have access yet.',
  'not-connected': 'You are signed in, but the panel is not connected to its GitHub repository yet.',
  'key-refused': 'GitHub did not accept the panel\'s key. It may have expired, so a new key is needed.'
};
const CANT_SAVE = {
  offline: 'ذخیره نشد؛ سرور جواب نداد یا اینترنت قطعه. دوباره امتحان کن.',
  conflict: 'این نوشته هم‌زمان جای دیگه‌ای عوض شده بود و نسخهٔ تازه‌اش رو گرفتم. اگه دوباره بزنی، کار تو جای اون می‌شینه.',
  'read-only': 'این حساب فقط می‌تونه ببینه.',
  'signed-out': 'ورودت تموم شده. اگه چیزی نوشتی کپیش کن، بعد صفحه رو تازه کن و وارد شو.',
  'key-refused': 'گیت‌هاب کلید پنل رو قبول نکرد. شاید تاریخش گذشته و باید کلید تازه بسازی.',
  browser: 'توی این مرورگر ذخیره نشد.'
};
const CANT_ENTER = {
  wrong: 'The email or password is not right.',
  wait: 'Too many tries in a row. Wait a few minutes.',
  offline: CANT_OPEN.offline
};
function gate(inside, title, lang = 'en') {
  document.body.dataset.gate = '';
  document.title = title + ' | Content Conscious';
  if (drawer.open) drawer.close();
  toastBox.hidden = true;
  main.innerHTML = `<div class="gate" dir="ltr"><div class="gate-side"><p class="brand" lang="en">Content<br>Conscious</p><div class="gate-shapes">${['vertical', 'slides', 'wide', 'stage'].map(frame => shape({ frame })).join('')}</div></div><div class="gate-main"><div class="gate-in" lang="${lang}" dir="${lang === 'fa' ? 'rtl' : 'ltr'}">${inside}</div></div></div>`;
}
const loading = () => gate('<p class="gate-wait" role="status">Opening…</p>', 'Opening');
function problem(code) {
  if (code === 'gone') return gate('<div class="gate-box"><h1>وصل نشد</h1><p>این درخواست اتصال دیگه معتبر نیست. از توی همون هوش مصنوعی دوباره وصل کن.</p><div class="tools"><button type="button" class="primary" data-act="home">رفتن به پنل</button></div></div>', 'وصل نشد', 'fa');
  gate(`<div class="gate-box"><h1>Could not open</h1><p>${CANT_OPEN[code] || 'Something went wrong.'}</p><div class="tools"><button type="button" class="primary" data-act="start">Try again</button>${store.broken ? '' : '<button type="button" data-act="sign-out">Sign out</button>'}</div></div>`, 'Could not open');
}
function login() {
  gate(`<form class="gate-box" id="login" novalidate><h1>Sign in</h1>${wants() ? '<p>Sign in first, then you can connect the AI app.</p>' : ''}
    <div class="field"><label for="email">Email</label><input type="email" id="email" name="email" autocomplete="username" autocapitalize="none" spellcheck="false" aria-describedby="loginError"></div>
    <div class="field"><label for="password">Password</label><div class="secret"><input type="password" id="password" name="password" autocomplete="current-password" aria-describedby="loginError"><button type="button" data-act="show-password" aria-pressed="false">Show</button></div></div>
    <p class="err" id="loginError" role="alert" hidden></p>
    <button type="submit" class="primary">Sign in</button></form>`, 'Sign in');
  $('email').focus();
}
async function enter(form) {
  const [email, password, button] = [form.elements.email, form.elements.password, form.querySelector('[type=submit]')];
  const say = (text, at, both) => { $('loginError').textContent = text; $('loginError').hidden = !text; for (const f of [email, password]) f.setAttribute('aria-invalid', String(both || at === f)); if (at) at.focus(); };
  if (!email.value.trim()) return say('Enter your email.', email);
  if (!password.value) return say('Enter your password.', password);
  say(''); button.disabled = true; button.textContent = 'Signing in…';
  const r = await store.signIn(email.value.trim(), password.value);
  if (r.ok) return start();
  button.disabled = false; button.textContent = 'Sign in';
  say(CANT_ENTER[r.code] || CANT_ENTER.offline, null, r.code === 'wrong'); if (r.code === 'wrong') password.select();
}
let openedAt = 0;
async function start() {
  if (store.broken) return problem('offline');
  if (!store.local) {
    loading();
    if (!(await store.signedIn())) return login();
    if (wants()) return permission(wants());
  }
  const r = await store.open();
  if (r.code === 'signed-out') { await store.signOut(); return login(); }
  if (!r.ok) return problem(r.code);
  openedAt = Date.now();
  delete document.body.dataset.gate;
  document.body.dataset.role = store.role;
  main.innerHTML = ''; lastPage = null;
  refresh(); render();
}

/* ---------- method drawer ---------- */
const listOf = (title, l, tag, cls) => l.length ? `<section><h3>${title}</h3><${tag} class="${cls}">${l.map(x => `<li>${esc(x)}</li>`).join('')}</${tag}></section>` : '';
function openMethod(id) {
  const x = byId(db.methods, id); if (!x) return false;
  const used = db.ideas.filter(i => i.methods.includes(id));
  drawer.innerHTML = `<div class="dlg-head"><h2 id="drawerTitle">${esc(x.title)}</h2><button type="button" data-act="close">بستن</button></div><div class="dlg-body"><p>${esc(x.summary)}</p>${listOf('مراحل', x.steps, 'ol', 'num')}${listOf('مناسب برای', x.goodFor, 'ul', 'dots')}${listOf('قبل از تموم شدن بررسی کن', x.checks, 'ul', 'dots')}${x.example ? `<section><h3>نمونه</h3><p>${esc(x.example)}</p></section>` : ''}${x.source ? `<section><h3>منبع</h3><p>${esc(x.source)}</p></section>` : ''}
    ${used.length ? `<section><h3>ایده‌هایی که ازش استفاده کردن</h3><ul class="dots">${used.map(i => `<li><a href="${ideaUrl(i, 'plan')}">${esc(i.title)}</a></li>`).join('')}</ul></section>` : ''}</div>
    <div class="dlg-foot"><button type="button" data-act="edit-method" data-id="${esc(id)}">ویرایش</button></div>`;
  if (!drawer.open) drawer.showModal();
  return true;
}

/* ---------- forms ---------- */
let onSave = null, onDelete = null;
function field(f) {
  const id = 'f-' + f.name, hint = f.hint ? `<p class="hint" id="${id}-h">${f.hint}</p>` : '', desc = `aria-describedby="${f.hint ? id + '-h ' : ''}${id}-e"`;
  const val = f.value ?? '';
  let control;
  if (f.type === 'checks') return `<fieldset class="field" data-field="${f.name}"${f.hidden ? ' hidden' : ''}><legend>${f.label}</legend>${hint}<div class="checks">${f.options.map(([v, t]) => `<label><input type="checkbox" name="${f.name}" value="${esc(v)}"${val.includes(v) ? ' checked' : ''}>${esc(t)}</label>`).join('')}</div></fieldset>`;
  if (f.type === 'select') control = `<select id="${id}" name="${f.name}" ${desc}>${f.empty ? `<option value="">${f.empty}</option>` : ''}${f.options.map(([v, t]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  else if (f.type === 'area') control = `<textarea id="${id}" name="${f.name}" rows="${f.rows || 4}" ${desc}>${esc(Array.isArray(val) ? val.join('\n') : val)}</textarea>`;
  else if (f.type === 'file') control = `<input type="file" id="${id}" name="${f.name}" accept=".md,.txt,text/plain,text/markdown" ${desc}>`;
  else control = `<input type="text" id="${id}" name="${f.name}" value="${esc(val)}" autocomplete="off" ${desc}>`;
  return `<div class="field" data-field="${f.name}"><label for="${id}">${f.label}</label>${hint}${control}<p class="err" id="${id}-e" hidden></p></div>`;
}
function openForm(title, fields, save, del) {
  fields = fields.filter(Boolean);
  formBox.innerHTML = `<form method="dialog" novalidate><div class="dlg-head"><h2 id="formTitle">${esc(title)}</h2><button type="button" data-act="close">بستن</button></div><div class="dlg-body">${fields.map(f => Array.isArray(f) ? `<div class="pair">${f.map(field).join('')}</div>` : field(f)).join('')}</div><div class="dlg-foot"><p class="err" id="formError" role="alert" hidden></p><button type="submit" class="primary">ذخیره</button>${del ? `<button type="button" class="danger" data-act="form-delete">${del.label}</button>` : ''}</div></form>`;
  const flat = fields.flat();
  onSave = async form => {
    const d = new FormData(form), v = {};
    for (const f of flat) v[f.name] = f.type === 'checks' ? d.getAll(f.name) : f.type === 'file' ? $('f-' + f.name).files[0] : String(d.get(f.name) || '').trim();
    let bad = null;
    for (const f of flat) {
      if (f.type === 'checks') continue;
      const msg = f.check ? f.check(v) : f.required && !v[f.name] ? f.required : '';
      const e = $('f-' + f.name + '-e'), el = $('f-' + f.name);
      e.textContent = msg || ''; e.hidden = !msg; el.setAttribute('aria-invalid', msg ? 'true' : 'false');
      if (msg && !bad) bad = el;
    }
    if (bad) { bad.focus(); return; }
    await save(v);
  };
  onDelete = del ? del.run : null;
  if (drawer.open) { history.replaceState(null, '', '#/methods'); drawer.close(); }
  formBox.showModal();
  const first = formBox.querySelector('.dlg-body input, .dlg-body select, .dlg-body textarea'); if (first) first.focus();
}

/* Every change goes through here: a list of [path, text], where null removes the file. */
let busy = false;
function waiting(on) {
  const b = formBox.open && formBox.querySelector('[type=submit]');
  if (b) { b.disabled = on; b.textContent = on ? 'در حال ذخیره…' : 'ذخیره'; $('formError').hidden = true; }
  else if (on && !store.local) toast('در حال ذخیره…', null, true);
}
async function commit(writes, message, to, canUndo) {
  if (busy) return;
  busy = true; waiting(true);
  const before = writes.map(([p]) => [p, store.read(p) ?? null]).reverse();
  let r = await store.save(writes);
  /* What was typed stays in the form; only the files underneath are brought up to date. */
  if (r.code === 'conflict') { const again = await store.open(); if (!again.ok) r = again; }
  busy = false; waiting(false);
  refresh();
  if (!r.ok) {
    const text = CANT_SAVE[r.code] || 'ذخیره نشد. یه بار دیگه امتحان کن.';
    if (formBox.open) { $('formError').textContent = text; $('formError').hidden = false; }
    else { toast(text); render(); }
    return;
  }
  if (formBox.open) formBox.close();
  toast(message, canUndo && (() => commit(before, 'برگشت سر جاش.')));
  if (to && location.hash !== to) location.hash = to; else render();
}
const under = dir => Object.keys(db.files).filter(p => p.startsWith(dir)).map(p => [p, null]);
const rowOf = s => new RegExp('^- \\[.*\\]\\(ideas/' + s + '/idea\\.md\\).*$\\n?', 'm');

function formatForm(x) {
  openForm(x ? 'ویرایش قالب' : 'قالب تازه', [
    { name: 'title', label: 'نام قالب', required: 'اسم قالب رو بنویس.', value: x?.title },
    { name: 'about', label: 'این قالب معمولاً چه‌جوریه؟', type: 'area', rows: 5, hint: 'توضیح کلی، بدون چارچوب و مرحله؛ اون‌ها از روش میان.', required: 'یکی دو جمله توضیح بنویس.', value: x?.about },
    [{ name: 'platform', label: 'کجا منتشر میشه', value: x?.platform }, { name: 'length', label: 'طول', value: x?.length }],
    [{ name: 'goal', label: 'هدف', value: x?.goal }, { name: 'frame', label: 'شکل', type: 'select', options: Object.entries(FRAMES), value: x?.frame || 'vertical' }]
  ], v => {
    const id = x ? x.id : 't-' + slug(v.title, s => byId(db.formats, 't-' + s)), path = x ? x.path : `formats/${id}.md`;
    commit([[path, window.CC.formatText({ ...v, id }, store.read(path))]], x ? 'قالب ذخیره شد.' : 'قالب تازه اضافه شد.', '#/formats');
  }, x && { label: 'حذف قالب', run: () => commit([[x.path, null]], 'قالب حذف شد.', '#/formats', true) });
}
function methodForm(x) {
  openForm(x ? 'ویرایش روش' : 'روش تازه', [
    { name: 'title', label: 'نام روش', required: 'اسم روش رو بنویس.', value: x?.title },
    { name: 'summary', label: 'خلاصه', type: 'area', rows: 3, required: 'یکی دو جمله دربارهٔ این روش بنویس.', value: x?.summary },
    { name: 'steps', label: 'مراحل', type: 'area', rows: 5, hint: 'هر مرحله رو توی یه خط بنویس.', value: x?.steps },
    [{ name: 'category', label: 'دسته', type: 'select', options: Object.entries(CATS), value: x?.category || 'structure' }, { name: 'source', label: 'منبع', value: x?.source }],
    { name: 'goodFor', label: 'مناسب برای', type: 'area', rows: 3, hint: 'هر مورد توی یه خط.', value: x?.goodFor },
    { name: 'checks', label: 'چیزهایی که باید بررسی بشه', type: 'area', rows: 3, hint: 'هر مورد توی یه خط.', value: x?.checks },
    { name: 'example', label: 'نمونه', value: x?.example }
  ], v => {
    const id = x ? x.id : 'm-' + slug(v.title, s => byId(db.methods, 'm-' + s)), path = `methods/${v.category}/${id}.md`;
    const text = window.CC.methodText({ ...v, id }, x ? store.read(x.path) : '');
    commit([...(x && x.path !== path ? [[x.path, null]] : []), [path, text]], x ? 'روش ذخیره شد.' : 'روش تازه اضافه شد.', '#/methods');
  }, x && { label: 'حذف روش', run: () => commit([[x.path, null]], 'روش حذف شد.', '#/methods', true) });
}
function projectForm(x) {
  openForm(x ? 'ویرایش پروژه' : 'پروژهٔ تازه', [
    { name: 'title', label: 'نام پروژه', required: 'اسم پروژه رو بنویس.', value: x?.title },
    { name: 'about', label: 'دربارهٔ چیه؟', type: 'area', rows: 3, value: x?.about }
  ], v => {
    if (x) {
      const t = setFm(setFm(store.read(x.path), 'title', window.CC.q(v.title)), 'updated', today());
      commit([[x.path, window.CC.setAbout(t, v.title, v.about)]], 'پروژه ذخیره شد.');
    } else {
      const s = slug(v.title, n => projectAt(n));
      commit([[`projects/${s}/project.md`, window.CC.projectText({ ...v, slug: s }, today())]], 'پروژه ساخته شد.', '#/projects/' + s);
    }
  }, x && { label: 'حذف پروژه', run: () => commit(under(`projects/${x.slug}/`), 'پروژه با همهٔ ایده‌هاش حذف شد.', '#/', true) });
}
const formatOptions = () => db.formats.map(f => [f.id, f.title]);
const methodOptions = () => db.methods.map(m => [m.id, m.title]);
function ideaForm(projectSlug) {
  openForm('ایدهٔ تازه', [
    { name: 'title', label: 'عنوان ایده', required: 'یه عنوان کوتاه بنویس.' },
    { name: 'text', label: 'ایده به زبان خودت', type: 'area', rows: 5 },
    { name: 'format', label: 'قالب', type: 'select', empty: 'بعداً انتخاب می‌کنم', options: formatOptions() },
    { name: 'methods', label: 'روش‌ها برای این قالب', type: 'checks', options: methodOptions(), value: [], hidden: true }
  ], v => {
    const s = slug(v.title, n => ideaAt(projectSlug, n)), pp = `projects/${projectSlug}/project.md`, old = store.read(pp);
    const list = setFm(old, 'updated', today()).trimEnd() + `\n${/\n- \[/.test(old) ? '' : '\n'}- [${v.title}](ideas/${s}/idea.md): idea\n`;
    commit([[`projects/${projectSlug}/ideas/${s}/idea.md`, window.CC.ideaText({ ...v, project: projectSlug, methods: v.format ? v.methods : [] }, today())], [pp, list]], 'ایده ساخته شد.', `#/projects/${projectSlug}/${s}`);
  });
}
function ideaEdit(i) {
  const pp = `projects/${i.project}/project.md`;
  openForm('ویرایش ایده', [
    { name: 'title', label: 'عنوان', required: 'عنوان خالی نمونه.', value: i.title },
    { name: 'status', label: 'وضعیت', type: 'select', options: Object.entries(STATUS), value: i.status },
    { name: 'format', label: 'قالب', type: 'select', empty: 'هنوز انتخاب نشده', options: formatOptions(), value: i.format },
    { name: 'methods', label: 'روش‌ها برای این قالب', type: 'checks', options: methodOptions(), value: i.methods, hidden: !i.format },
    { name: 'text', label: 'ایده به زبان خودت', type: 'area', rows: 5, value: i.text }
  ], v => {
    let t = store.read(i.path);
    const ms = v.format ? v.methods : [];
    t = setFm(t, 'title', window.CC.q(v.title)); t = setFm(t, 'status', v.status); t = setFm(t, 'format', v.format);
    t = setFm(t, 'methods', '[' + ms.join(', ') + ']'); t = setFm(t, 'updated', today());
    t = t.replace(/^# .*$/m, () => '# ' + v.title);
    if (v.text !== i.text) t = window.CC.setSection(t, 'ایده', v.text);
    const row = rowOf(i.slug), old = store.read(pp) || '';
    commit([[i.path, t], ...(row.test(old) ? [[pp, old.replace(row, () => `- [${v.title}](ideas/${i.slug}/idea.md): ${v.status}\n`)]] : [])], 'ایده ذخیره شد.');
  }, { label: 'حذف ایده', run: () => commit([...under(i.dir), [pp, (store.read(pp) || '').replace(rowOf(i.slug), '')]], 'ایده با گفت‌وگوهاش حذف شد.', '#/projects/' + i.project, true) });
}
/* The text being replaced is kept as an earlier version, never thrown away. */
function finalForm(i) {
  openForm(i.final ? 'ویرایش متن نهایی' : 'متن نهایی', [
    { name: 'text', label: 'متن', type: 'area', rows: 16, hint: i.final ? 'نسخهٔ فعلی خودش توی نسخه‌های قبلی می‌مونه.' : '', required: 'متن رو بنویس یا بچسبون.', value: i.final }
  ], v => {
    const path = i.dir + 'final.md', old = store.read(path), stamp = today().replace(/-/g, '');
    if (v.text === i.final) { formBox.close(); return; }
    let n = 1; while (db.files[`${i.dir}drafts/${stamp}-panel-${n}.md`]) n++;
    commit([...(old ? [[`${i.dir}drafts/${stamp}-panel-${n}.md`, old]] : []), [path, window.CC.finalText(i, v.text, old)]], 'متن نهایی ذخیره شد.', ideaUrl(i, 'final'));
  });
}
function chatForm(target) {
  if (!db.ideas.length) { toast('اول توی یه پروژه ایده بساز تا گفت‌وگو کنارش ذخیره بشه.'); return; }
  const known = target && ideaAt(...target.split('/'));
  openForm(known ? 'گفت‌وگو برای ' + known.title : 'افزودن گفت‌وگو', [
    !known && { name: 'idea', label: 'برای کدوم ایده؟', type: 'select', options: db.ideas.map(i => [i.project + '/' + i.slug, i.title]) },
    { name: 'text', label: 'متن کامل گفت‌وگو', type: 'area', rows: 9, hint: 'همون‌طور که هست بچسبون؛ خلاصه یا عوض نمیشه.', check: v => !v.text && !v.file ? 'متن رو بچسبون یا یه فایل انتخاب کن.' : '' },
    { name: 'file', label: 'یا فایل متنی گفت‌وگو', type: 'file' },
    [{ name: 'ai', label: 'با کدوم هوش مصنوعی؟', type: 'select', options: Object.entries(AIS), value: 'claude' }, { name: 'title', label: 'موضوع (اختیاری)' }]
  ], async v => {
    const [p, name] = (known ? target : v.idea).split('/'), dir = `projects/${p}/ideas/${name}/chats/`, stamp = today().replace(/-/g, '');
    const text = v.file ? await v.file.text() : v.text;
    let n = 1; while (db.files[`${dir}${stamp}-${v.ai}-${n}.md`]) n++;
    const id = `${stamp}-${v.ai}-${n}`;
    commit([[dir + id + '.md', window.CC.chatText({ project: p, idea: name, ai: v.ai, title: v.title, day: today(), text })]], 'گفت‌وگو ذخیره شد.', `#/projects/${p}/${name}/chats/${id}`);
  });
}
const NEW = { format: () => formatForm(), method: () => methodForm(), project: () => projectForm(), idea: b => ideaForm(b.dataset.project), chat: b => chatForm(b.dataset.idea) };

/* ---------- small parts ---------- */
let toastTimer;
function toast(text, undo, stay) {
  clearTimeout(toastTimer);
  toastBox.innerHTML = `<span>${esc(text)}</span>`;
  if (undo) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'برگردون'; b.onclick = () => { toastBox.hidden = true; undo(); }; toastBox.append(b); }
  toastBox.hidden = false;
  if (!stay) toastTimer = setTimeout(() => { toastBox.hidden = true; }, undo ? 10000 : 5000);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('کپی شد.'); } catch (e) { toast('کپی نشد؛ متن رو با دست انتخاب کن.'); }
}
function refresh() {
  db = load();
  $('saveNote').textContent = store.local ? 'این نسخهٔ آزمایشیه؛ تغییرها فقط توی همین مرورگر می‌مونن.' : store.role === 'viewer' ? 'این حساب فقط می‌تونه ببینه.' : 'هر تغییری همون لحظه توی مخزن خصوصی ذخیره میشه.';
  $('signOut').hidden = store.local;
}
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  $('themeBtn').textContent = t === 'dark' ? 'حالت روشن' : 'حالت تیره';
}

/* ---------- routing ---------- */
const route = () => location.hash.replace(/^#\/?/, '').split('?')[0].split('/').map(s => { try { return decodeURIComponent(s); } catch (e) { return s; } });
const here = () => { const [, p, s] = route(); return ideaAt(p, s); };
let lastPage = null;
function render() {
  if (gated()) return;
  const [a = '', b, c, d, e] = route();
  const page = { '': projects, projects: () => c ? idea(b, c, d, e) : b ? project(b) : projects(), chats, formats, methods, connect, search: () => search(new URLSearchParams(location.hash.split('?')[1]).get('q') || '') }[a] || missing;
  const from = document.activeElement && main.contains(document.activeElement) ? document.activeElement.getAttribute('href') : '';
  main.innerHTML = page();
  const section = a || 'projects';
  document.querySelectorAll('[data-nav]').forEach(n => { if (n.dataset.nav === section) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current'); });
  const h = main.querySelector('h1');
  document.title = (h ? h.textContent + ' | ' : '') + 'Content Conscious';
  if (a === 'methods' && b) { if (!openMethod(b)) location.hash = '#/methods'; } else if (drawer.open) drawer.close();
  const key = section + (section === 'projects' ? '/' + [b, c].join('/') : '');
  if (lastPage !== null && lastPage !== key) { scrollTo(0, 0); if (a !== 'search') main.focus({ preventScroll: true }); }
  else if (from) {
    /* Same idea, another tab or chat: keep the place on the page and the keyboard focus. */
    const same = [...main.querySelectorAll('a')].find(x => x.getAttribute('href') === from); if (same) same.focus({ preventScroll: true });
    const tabs = main.querySelector('.tabs'); if (tabs && tabs.getBoundingClientRect().top < 0) scrollTo(0, tabs.getBoundingClientRect().top + scrollY - 84);
  }
  lastPage = key;
}
addEventListener('hashchange', render);

/* ---------- events ---------- */
const ACTS = {
  close: b => b.closest('dialog').close(),
  theme: () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; setTheme(t); try { localStorage.setItem('cc-theme', t); } catch (e) { /* the choice just lasts for this visit */ } },
  'edit-format': b => formatForm(byId(db.formats, b.dataset.id)),
  'edit-method': b => methodForm(byId(db.methods, b.dataset.id)),
  'edit-project': () => projectForm(projectAt(route()[1])),
  'edit-idea': () => ideaEdit(here()),
  'edit-final': () => finalForm(here()),
  'copy-final': () => copy(here().final),
  'copy-chat': b => copy(db.files[b.dataset.path]),
  'del-chat': b => commit([[b.dataset.path, null]], 'گفت‌وگو حذف شد.', b.dataset.to, true),
  'form-delete': () => onDelete && onDelete(),
  allow: () => reply(true),
  refuse: () => reply(false),
  home: () => location.assign(location.pathname),
  'copy-door': () => copy(store.door),
  disconnect: async b => { b.disabled = true; const ok = await store.disconnect(b.dataset.id); toast(ok ? 'قطع شد.' : 'قطع نشد. دوباره امتحان کن.'); showConnections(); },
  start,
  'sign-out': async () => { await store.signOut(); login(); },
  'show-password': b => { const on = $('password').type === 'password'; $('password').type = on ? 'text' : 'password'; b.textContent = on ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', on); $('password').focus(); }
};
document.addEventListener('click', e => {
  const on = s => e.target.closest(s); let b;
  if ((b = on('[data-new]'))) NEW[b.dataset.new](b);
  else if ((b = on('[data-ai]'))) { aiFilter = b.dataset.ai; render(); main.querySelector(`[data-ai="${CSS.escape(aiFilter)}"]`)?.focus(); }
  else if ((b = on('[data-act]'))) ACTS[b.dataset.act](b);
});
/* "close" can arrive late, after the next drawer or form is already open; then it says nothing about that one. */
drawer.addEventListener('close', () => { if (!drawer.open && /^#\/methods\/./.test(location.hash)) location.hash = '#/methods'; });
drawer.addEventListener('click', e => { if (e.target === drawer) drawer.close(); });
formBox.addEventListener('close', () => { if (!formBox.open) onSave = onDelete = null; });
formBox.addEventListener('submit', e => { e.preventDefault(); if (onSave) onSave(e.target); });
formBox.addEventListener('change', e => { if (e.target.name === 'format') { const m = formBox.querySelector('[data-field=methods]'); if (m) m.hidden = !e.target.value; } });
main.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'login') enter(e.target); });
$('searchForm').addEventListener('submit', e => e.preventDefault());
$('q').addEventListener('input', e => {
  const v = e.target.value.trim(), at = location.hash.startsWith('#/search'), to = v ? '#/search?q=' + encodeURIComponent(v) : '#/';
  if (at) { history.replaceState(null, '', to); render(); } else if (v) location.hash = to;
});

let saved = ''; try { saved = localStorage.getItem('cc-theme') || ''; } catch (e) { /* fall back to the system setting */ }
setTheme(saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
if (store.onSignedOut) store.onSignedOut(() => { if (!gated()) login(); });
/* Coming back to the tab after a while: bring in what other devices and the AIs have saved. */
document.addEventListener('visibilitychange', async () => {
  const idle = () => !gated() && !busy && !formBox.open;
  if (document.hidden || store.local || !idle() || Date.now() - openedAt < 60000) return;
  openedAt = Date.now();
  if ((await store.open(idle)).fresh) { refresh(); render(); }
});
start();
})();
