import { ICONS } from './icons.js';
import { firebaseConfig } from './firebase-config.js';

const ico = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const paintIcons = root => root.querySelectorAll('svg[data-i]').forEach(s => { s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICONS[s.dataset.i] || ''; s.removeAttribute('data-i'); });
paintIcons(document);

/* ---------- constants ---------- */
const OPEN = ['Prospect', 'Contacted', 'Site visit', 'Quoted', 'Negotiating'];
const BOARD = [...OPEN, 'Active'];
const ALL = [...BOARD, 'Lost', 'Inactive'];
const STAGE_LABEL = { Active: 'Won' };
const OLD = { Lead: 'Prospect', Customer: 'Active', Regular: 'Active' };
const PRODUCTS = ['Diesel', 'Dyed diesel', 'Gasoline', 'DEF', 'Motor oil', 'Hydraulic oil', 'Grease', 'Coolant', 'Other lubes'];
const LUBE = '#8b6a3e';
const PCOL = { 'Diesel': '#d4a017', 'Dyed diesel': '#c2410c', 'Gasoline': '#3f8f4a', 'DEF': '#2563eb' };
const TYPES = ['Call', 'Site visit', 'Email', 'Quote', 'Order', 'Tank check', 'Delivery issue', 'Note'];
const TICON = { 'Call': 'phone', 'Site visit': 'truck', 'Email': 'mail', 'Quote': 'file-text', 'Order': 'package', 'Tank check': 'wrench', 'Delivery issue': 'triangle-alert', 'Note': 'sticky-note', 'Stage': 'arrow-right-left', 'Text': 'message-square', 'Visit': 'truck', 'Tank / equipment check': 'wrench', 'Sale': 'package' };
const VIEWS = ['pipeline', 'accounts', 'activities', 'notes', 'reports'];
const VIEW_NAME = { pipeline: 'Pipeline', accounts: 'Accounts', activities: 'Activities', notes: 'Notes', reports: 'Reports' };

/* ---------- helpers ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => ymd(new Date());
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const nice = s => s ? parse(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: parse(s).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }) : '';
const niceTs = t => t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(t).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }) : '';
const daysFrom = s => Math.round((parse(s) - parse(today())) / 864e5);
const fmt = n => Math.round(Number(n || 0)).toLocaleString();
const money = n => '$' + Math.round(Number(n || 0)).toLocaleString();
const label = c => c.company || c.name || 'Unnamed';
const val = c => (+c.gallons || 0) * (+c.ppg || 0);
const pcol = p => PCOL[p] || LUBE;
const dots = c => `<span class="dots">${(c.products || []).map(p => `<i class="dot" style="background:${pcol(p)}" title="${esc(p)}"></i>`).join('')}</span>`;
const stageName = s => STAGE_LABEL[s] || s;
const wonName = c => c.stage === 'Active' && c.seg ? 'Won · ' + c.seg.toLowerCase() : stageName(c.stage);
const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const money2 = n => (n < 0 ? '-$' : '$') + Math.abs(Number(n || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ymName = ym => { const [y, m] = ym.split('-'); return new Date(+y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }); };
const isDate = s => /^\d{4}-\d\d-\d\d$/.test(s || '') ? s : '';

/* ---------- state ---------- */
let be = null, user = null;
let contacts = new Map(), notes = new Map(), ready = false;
let view = 'pipeline', recId = null, prevView = 'pipeline', dirty = false;
let accFilter = 'Open', accSort = { k: 'name', d: 1 }, actFilter = 'All';
let undoData = null, toastT, unsubs = [], fileUnsub = null, files = [];
let syncState = { acc: [true, false], notes: [true, false], rates: [false, false] };
try { const s = JSON.parse(localStorage.getItem('crm.view') || '{}'); if (s.accFilter) accFilter = s.accFilter; if (s.accSort) accSort = s.accSort; if (s.actFilter && s.actFilter !== 'Overdue') actFilter = s.actFilter; } catch { }
const remember = () => { try { localStorage.setItem('crm.view', JSON.stringify({ accFilter, accSort, actFilter, catFilter, segFilter })); } catch { } };

const norm = x => ({ ...x, stage: OLD[x.stage] || (ALL.includes(x.stage) ? x.stage : 'Prospect'), acts: [...(x.acts || [])], products: [...(x.products || [])], people: [...(x.people || [])], tags: [...(x.tags || [])] });
const clean = d => { const o = { ...d }; delete o.id; return JSON.parse(JSON.stringify(o)); };

/* ---------- storage ---------- */
function note(m) { const n = $('note'); n.textContent = m || ''; n.style.display = m ? 'block' : 'none'; }
function fail(e) {
  console.error(e);
  note(e?.code === 'resource-exhausted' ? 'The database is over its free daily limit. Changes will sync tomorrow.' : 'A change could not be saved: ' + (e?.message || 'unknown error'));
}
function save(id, d) { contacts.set(id, norm(d)); renderAll(); be.set('accounts', id, clean(d)).catch(fail); }
function remove(id) { contacts.delete(id); renderAll(); be.del('accounts', id).catch(fail); }
function saveNote(id, d) { notes.set(id, d); renderAll(); be.set('notes', id, clean(d)).catch(fail); }
function removeNote(id) { notes.delete(id); renderAll(); be.del('notes', id).catch(fail); }

function setSync() {
  const online = navigator.onLine;
  const pending = syncState.acc[1] || syncState.notes[1] || syncState.rates[1];
  const cached = syncState.acc[0] || syncState.notes[0];
  const [cls, txt] = !online ? ['off', pending ? 'Offline · changes saved on this device' : 'Offline · showing saved copy']
    : pending ? ['wait', 'Syncing changes'] : cached ? ['wait', 'Connecting'] : ['ok', 'All changes synced'];
  $('sync').className = 'sync ' + cls; $('sync').querySelector('span').textContent = txt;
  $('msync').innerHTML = `<button class="btn ghost sm" id="moreBtn" aria-label="Sync status and data: ${esc(txt)}"><span class="sync ${cls}"><i></i></span>More</button>`;
}
addEventListener('online', setSync); addEventListener('offline', setSync);

/* ---------- auth ---------- */
let signUpMode = false;
function showAuth(on) {
  $('loading').hidden = true; $('auth').hidden = !on; $('app').hidden = on;
}
$('auMode').addEventListener('click', () => {
  signUpMode = !signUpMode;
  $('authT').textContent = signUpMode ? 'Create your account' : 'Sign in';
  $('auGo').textContent = signUpMode ? 'Create account' : 'Sign in';
  $('auMode').textContent = signUpMode ? 'I already have an account' : 'Create an account';
  $('auPw').autocomplete = signUpMode ? 'new-password' : 'current-password';
  $('auErr').textContent = '';
});
const authMsg = e => ({
  'auth/invalid-credential': 'Wrong email or password', 'auth/wrong-password': 'Wrong email or password', 'auth/user-not-found': 'No account with that email',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead', 'auth/weak-password': 'Use at least 6 characters',
  'auth/invalid-email': 'Check the email address', 'auth/network-request-failed': 'No connection. Try again when you have signal',
  'auth/too-many-requests': 'Too many tries. Wait a minute and try again', 'auth/popup-closed-by-user': 'Sign-in window was closed',
  'auth/admin-restricted-operation': 'New accounts are turned off for this app', 'auth/operation-not-allowed': 'This sign-in method is not turned on in Firebase yet',
}[e?.code] || e?.message || 'Something went wrong');
$('authForm').addEventListener('submit', async e => {
  e.preventDefault(); $('auErr').textContent = ''; $('auGo').disabled = true;
  try { await (signUpMode ? be.signUp : be.signIn)($('auEmail').value.trim(), $('auPw').value); }
  catch (err) { $('auErr').textContent = authMsg(err); }
  $('auGo').disabled = false;
});
$('auGoogle').addEventListener('click', async () => {
  $('auErr').textContent = '';
  try { await be.google(); } catch (err) { $('auErr').textContent = authMsg(err); }
});
$('auReset').addEventListener('click', async () => {
  const em = $('auEmail').value.trim();
  if (!em) { $('auErr').textContent = 'Type your email above first'; $('auEmail').focus(); return; }
  try { await be.reset(em); $('auErr').textContent = ''; toast('Password reset email sent to ' + em); }
  catch (err) { $('auErr').textContent = authMsg(err); }
});
function signOut() { if (!confirmInline('outBtn', be.demo ? 'Tap again to reset the demo' : 'Tap again to sign out')) return; be.signOut(); }
function confirmInline(id, msg) {
  const el = $(id); if (el.dataset.armed) { delete el.dataset.armed; return true; }
  el.dataset.armed = '1'; toast(msg); setTimeout(() => delete el.dataset.armed, 3000); return false;
}

function onUser(u) {
  unsubs.forEach(f => f()); unsubs = []; if (fileUnsub) { fileUnsub(); fileUnsub = null; }
  contacts = new Map(); notes = new Map(); ready = false; user = u;
  if (!u) { showAuth(true); return; }
  showAuth(false);
  $('who').textContent = u.email || '';
  const t = setTimeout(() => { if (!ready) note('Showing what is saved on this device. It will sync when the connection comes back.'); }, 10000);
  unsubs.push(be.watch('accounts', (docs, cache, pend) => {
    contacts = new Map(docs.map(([id, d]) => [id, norm(d)])); syncState.acc = [cache, pend];
    if (!cache) { ready = true; clearTimeout(t); note(''); } else if (docs.length) ready = true;
    setSync(); renderAll();
  }, e => { clearTimeout(t); ready = true; fail(e); renderAll(); }));
  unsubs.push(be.watch('settings', (docs, cache, pend) => {
    syncState.rates = [cache, pend]; setSync();
    applyRates(docs.find(([id]) => id === 'rates')?.[1] || {}, cache);
  }, fail));
  unsubs.push(be.watch('notes', (docs, cache, pend) => {
    notes = new Map(docs.map(([id, d]) => [id, d])); syncState.notes = [cache, pend]; setSync(); renderAll();
  }, fail));
  route();
}

/* ---------- routing ---------- */
const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };
function route() {
  if (!user) return;
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches && routed) { document.startViewTransition(doRoute); return; }
  doRoute();
}
let routed = false, enterT;
function enter() { const p = document.querySelector('.page'); p.classList.remove('enter'); void p.offsetWidth; p.classList.add('enter'); clearTimeout(enterT); enterT = setTimeout(() => p.classList.remove('enter'), 1400); }
function doRoute() {
  routed = true; enter();
  const h = location.hash.slice(1);
  if (h.startsWith('deal-')) { const id = h.slice(5); if (contacts.has(id)) return openRec(id); if (!ready) { recId = id; return; } }
  closeFiles();
  view = VIEWS.includes(h) ? h : 'pipeline'; recId = null; dirty = false;
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + view));
  $('rec').classList.remove('on');
  document.querySelectorAll('#nav a').forEach(a => a.dataset.v === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  renderAll();
}
addEventListener('hashchange', route);
const recOpen = () => $('rec').classList.contains('on');

/* ---------- render ---------- */
const list = () => [...contacts.entries()].map(([id, c]) => ({ id, ...c }));
const lastAct = c => (c.acts || []).filter(a => a.type !== 'Stage').reduce((m, a) => a.date > m ? a.date : m, '');
const qv = () => $('q').value.trim().toLowerCase();
function matches(c) {
  const q = qv(); if (!q) return true;
  return [c.company, c.acctNo, c.name, c.title, c.phone, c.email, c.addr, c.supplier, c.equip, c.tanks, c.notes, c.next, c.delivery, (c.tags || []).join(' '), (c.products || []).join(' '), ...(c.people || []).map(p => Object.values(p).join(' ')), ...(c.acts || []).map(a => a.text)].join(' ').toLowerCase().includes(q);
}
function nextInfo(c) {
  if (!c.follow) return { cls: 'none', txt: 'No next step', icon: 'circle-alert' };
  const d = daysFrom(c.follow), what = (c.nextType || 'Follow up') + (c.next ? ': ' + c.next : '');
  return { cls: d < 0 ? 'late' : d === 0 ? 'today' : '', txt: (d < 0 ? Math.abs(d) + 'd late · ' : d === 0 ? 'Today · ' : nice(c.follow) + ' · ') + what, icon: TICON[c.nextType] || 'clock' };
}
function withStage(c, stage, extra) {
  if (c.stage === stage) return c;
  const a = { id: newId(), type: 'Stage', date: today(), text: 'Moved to ' + stageName(stage) + (extra ? ' · ' + extra : ''), at: Date.now() };
  const d = { ...c, stage, stageAt: Date.now(), acts: [...(c.acts || []), a], updated: Date.now() };
  if (stage === 'Active') d.wonAt = Date.now();
  delete d.id; return d;
}

let notesVer = 0;
function renderAll() {
  setAsOf(); notesVer++;
  if (ready && !autoRan && contacts.size && !be?.demo) { autoRan = true; setTimeout(() => { const n = autoLose(); if (n) toast(`${n} account${n === 1 ? '' : 's'} moved to Lost: no orders in ${LOSE_DAYS} days`); }, 0); }
  if (!user) return;
  const all = list();
  const open = all.filter(c => OPEN.includes(c.stage));
  const due = all.filter(c => c.follow && daysFrom(c.follow) <= 0 && !['Lost', 'Inactive'].includes(c.stage)).length;
  $('nPipe').textContent = open.length || ''; $('nAcc').textContent = all.length || ''; $('nNotes').textContent = notes.size || '';
  $('nAct').textContent = due || ''; $('nAct').classList.toggle('due', due > 0);
  if (recOpen()) { if (contacts.has(recId)) renderRec(); else if (ready) go(prevView); return; }
  if (recId && contacts.has(recId)) return openRec(recId);
  ({ pipeline: renderBoard, accounts: renderAccounts, activities: renderActs, notes: renderNotes, reports: renderReports })[view](all);
}

function renderBoard(all) {
  const pf = $('prodF').value;
  const rows = all.filter(c => BOARD.includes(c.stage) && matches(c) && (!pf || c.products.includes(pf)));
  const max = Math.max(1, ...rows.map(c => +c.gallons || 0));
  const openRows = rows.filter(c => OPEN.includes(c.stage));
  const og = openRows.reduce((t, c) => t + (+c.gallons || 0), 0), ov = openRows.reduce((t, c) => t + val(c), 0);
  $('pipeSum').textContent = `${openRows.length} open deal${openRows.length === 1 ? '' : 's'} · ${fmt(og)} gal/mo${ov ? ' · ' + money(ov) + '/mo' : ''}`;
  if (!ready && !all.length) { $('board').innerHTML = '<div class="empty loading">Loading your pipeline</div>'; return; }
  $('board').innerHTML = BOARD.map(s => {
    const cs = rows.filter(c => c.stage === s).sort((a, b) => (a.follow || '9999').localeCompare(b.follow || '9999'));
    const g = cs.reduce((t, c) => t + (+c.gallons || 0), 0), v = cs.reduce((t, c) => t + val(c), 0);
    return `<div class="col" data-stage="${s}"><div class="colh"><div class="t">${esc(stageName(s))}<span>${cs.length}</span></div><div class="s">${fmt(g)} gal/mo${v ? ' · ' + money(v) : ''}</div></div>
    ${cs.map((c, j) => { const n = nextInfo(c); return `<div class="card${c.id === landedId ? ' landed' : ''}" style="--i:${j}" draggable="true" data-id="${esc(c.id)}" tabindex="0" role="button" aria-label="${esc(label(c))}">
      <div class="nm">${esc(label(c))}</div>${c.name && c.company ? `<div class="who">${esc(c.name)}${c.title ? ' · ' + esc(c.title) : ''}</div>` : ''}
      <div class="row"><span class="gal">${c.gallons ? fmt(c.gallons) + ' gal/mo' : 'Gallons not set'}</span>${dots(c)}</div>
      <div class="gauge"><i style="width:${Math.round((+c.gallons || 0) / max * 100)}%"></i></div>
      ${s === 'Active' && !c.follow ? '' : `<div class="nx ${n.cls}">${ico(n.icon)}<span>${esc(n.txt)}</span></div>`}</div>`; }).join('')}
    ${s === 'Prospect' ? '<button class="addc" data-add>' + ico('plus') + 'Deal</button>' : ''}</div>`;
  }).join('');
  if (landedId) setTimeout(() => { landedId = null; }, 600);
  $('legend').innerHTML = PRODUCTS.slice(0, 4).map(p => `<span><i class="dot" style="background:${pcol(p)}"></i>${p}</span>`).join('') + `<span><i class="dot" style="background:${LUBE}"></i>Oils and lubes</span>`;
}

/* ---------- win / loss by category (from tags like "Fuel:Win") ---------- */
const CATS = ['Fuel', 'DEF', 'Lubes'];
const CAT_ST = ['Win', 'Loss', 'Opportunity'];
const CAT_RX = /^\s*(fuel|diesel|def|lubes?|lubricants?|oil)\s*[:\-–/]?\s*(win|won|loss|lost|loss\s*\/\s*opportunity|opportunity|opp|none|n\/?a)\s*$/i;
const catKey = w => /^def$/i.test(w) ? 'DEF' : /^(fuel|diesel)$/i.test(w) ? 'Fuel' : 'Lubes';
const stKey = w => /^(none|n\/?a)$/i.test(w) ? 'None' : /^(win|won)$/i.test(w) ? 'Win' : /^(opportunity|opp)$/i.test(w) ? 'Opportunity' : 'Loss';
const FUEL_P = ['Diesel', 'Dyed diesel', 'Gasoline'];
const pcat = p => FUEL_P.includes(p) ? 'Fuel' : p === 'DEF' ? 'DEF' : p ? 'Lubes' : '';
const RULE = { Fuel: 90, DEF: 90, Lubes: 180, lubeGal: 55, lubeMonths: 6 };
let asOf = '', catCache = new Map();
function setAsOf() {
  let m = '';
  for (const c of contacts.values()) for (const a of c.acts || []) if (a.src === 'sheet' && a.date > m) m = a.date;
  if (m !== asOf) { asOf = m; catCache = new Map(); }
}
// A won account with no order of any kind in 60 days moves to Lost on its own
const LOSE_DAYS = 60;
let autoRan = false;
function autoLose() {
  setAsOf(); if (!asOf) return 0;
  const cut = minusDays(asOf, LOSE_DAYS);
  // the sheets must reach back past the cut-off, or a missing customer may simply be in a month not imported yet
  const first = [...contacts.values()].flatMap(c => Object.keys(c.sales || {})).sort()[0];
  const covered = first && first + '-01' <= cut;
  let n = 0;
  for (const [id, c] of [...contacts]) {
    if (c.stage !== 'Active' || (c.keepActive && c.keepActive >= asOf)) continue;
    const last = (c.acts || []).filter(a => a.type === 'Order' && a.date).reduce((m, a) => a.date > m ? a.date : m, '');
    if (last >= cut) continue;
    if (last && c.riskOk === last) continue; // you said they're fine
    if (!last && (!covered || (c.wonAt || c.stageAt || c.created || 0) > parse(cut).getTime())) continue;
    if (last && !covered && !(c.acts || []).some(a => a.src === 'sheet')) continue;
    const d = withStage(c, 'Lost', last ? `No orders in ${LOSE_DAYS} days, last order ${nice(last)}` : `Not on any sales sheet since ${ymName(first)}`);
    d.lostReason = `No orders in ${LOSE_DAYS} days`; d.autoLost = asOf;
    save(id, d); n++;
  }
  return n;
}
const minusDays = (d, n) => { const x = parse(d); x.setDate(x.getDate() - n); return ymd(x); };
// Win or loss per category worked out from imported invoices
function autoCats(c) {
  if (!asOf) return {};
  const out = {}, orders = (c.acts || []).filter(a => a.type === 'Order' && a.date);
  const m0 = parse(asOf); m0.setDate(1); m0.setMonth(m0.getMonth() - (RULE.lubeMonths - 1)); const winStart = ymd(m0);
  const range = nice(winStart).replace(/ \d+,?/, '').replace(/,? \d{4}$/, '') + '–' + parse(asOf).toLocaleDateString(undefined, { month: 'short' });
  for (const k of CATS) {
    const buys = orders.filter(a => a.cn ? a.cn[k] > 0 : pcat(a.prod) === k);
    const gal = a => a.cg ? a.cg[k] || 0 : (pcat(a.prod) === k ? +a.gal || 0 : 0);
    const name0 = k === 'Lubes' ? 'lubes' : k === 'Fuel' ? 'fuel' : 'DEF';
    if (!buys.length) { if (orders.length) out[k] = { st: 'Opportunity', why: 'Has never bought ' + name0 + ' from you' }; continue; }
    const last = buys.reduce((m, a) => a.date > m ? a.date : m, '');
    const name = k === 'Lubes' ? 'lubes' : k === 'Fuel' ? 'fuel' : 'DEF';
    if (k !== 'Lubes') {
      const win = last && last >= minusDays(asOf, RULE[k]);
      out[k] = { st: win ? 'Win' : 'Loss', why: last ? (win ? 'Last ' + name + ' ' + nice(last) : 'No ' + name + ' since ' + nice(last)) : 'No ' + name + ' on imported invoices' };
    } else {
      const g6 = buys.filter(a => a.date >= winStart).reduce((t, a) => t + gal(a), 0);
      const recent = last && last >= minusDays(asOf, RULE.Lubes);
      const win = recent && g6 >= RULE.lubeGal;
      out[k] = { st: win ? 'Win' : 'Loss', why: !last ? 'No lubes on imported invoices' : !recent ? 'No lubes since ' + nice(last) : `${fmt(g6)} gal ${range}${win ? '' : ', under ' + RULE.lubeGal}` };
    }
  }
  return out;
}
const NOTE_RX = /\b(fuel|diesel|def|lubes?|lubricants?)\s*[:\-–]\s*(win|won|loss|lost|opportunity|opp)\b/gi;
function catInfo(c) {
  const id = c.id || [...contacts].find(([, v]) => v === c)?.[0], ref = contacts.get(id) || c;
  const hit = catCache.get(id); if (hit && hit.ref === ref && hit.nv === notesVer) return hit.v;
  const o = {}, auto = autoCats(ref);
  const text = [ref.notes || '', ...[...notes.values()].filter(n => n.acct === id).map(n => (n.title || '') + ' ' + (n.body || ''))].join('\n');
  for (const m of text.matchAll(NOTE_RX)) o[catKey(m[1])] = { st: stKey(m[2]), src: 'notes', why: 'From your notes' };
  for (const k in auto) o[k] = { ...auto[k], src: 'sales' };
  for (const t of ref.tags || []) { const m = String(t).match(CAT_RX); if (m) { const k = catKey(m[1]); o[k] = { st: stKey(m[2]), src: 'you', why: 'Set by you' + (auto[k] && auto[k].st !== stKey(m[2]) ? '. Sales say ' + auto[k].st + ': ' + auto[k].why : '') }; } }
  for (const k in o) if (o[k].st === 'None') delete o[k]; // doesn't take this product
  if (id) catCache.set(id, { ref, nv: notesVer, v: o });
  return o;
}
function cats(c) { const o = catInfo(c), r = {}; for (const k in o) r[k] = o[k].st; return r; }
const isCatTag = t => CAT_RX.test(String(t));
const catPills = (c, compact) => { const o = catInfo(c); return CATS.filter(k => o[k]).map(k => { const st = o[k].st; return `<span class="cpill ${st.toLowerCase()}" title="${k}: ${st}. ${esc(o[k].why)}">${compact ? `${k} ${st === 'Win' ? 'W' : st === 'Loss' ? 'L' : 'O'}` : `${k} · ${st}`}</span>`; }).join(''); };
let catFilter = '', segFilter = '';
try { const v = JSON.parse(localStorage.getItem('crm.view') || '{}'); catFilter = v.catFilter || ''; segFilter = v.segFilter || ''; } catch { }
function renderCatEdit(c) {
  const id = recId, info = catInfo({ ...c, id }), auto = autoCats(c), mine = {};
  for (const t of c.tags || []) { const m = String(t).match(CAT_RX); if (m) mine[catKey(m[1])] = stKey(m[2]); }
  $('fCats').innerHTML = CATS.map(k => {
    const a = auto[k], i = info[k];
    const hint = a ? `<span class="cst ${a.st.toLowerCase()}">Sales: ${a.st}</span> ${esc(a.why)}` : i && i.src === 'notes' ? `<span class="cst ${i.st.toLowerCase()}">Notes: ${i.st}</span>` : 'No sales yet';
    return `<div class="catrow"><b>${k}</b><div class="seg" role="radiogroup" aria-label="${k}">${['', ...CAT_ST, 'None'].map(s => `<label class="${s === 'None' ? 'na' : s.toLowerCase() || 'none'}"><input type="radio" name="cat${k}" value="${s}" ${(mine[k] || '') === s ? 'checked' : ''}>${s || 'Auto'}</label>`).join('')}</div><small class="why">${hint}</small></div>`;
  }).join('') + `<small class="sec">Auto follows your sales sheets: Fuel and DEF need a purchase in the last ${RULE.Fuel} days, Lubes a purchase in ${RULE.Lubes} days and ${RULE.lubeGal}+ gal over ${RULE.lubeMonths} months${asOf ? ', counted back from ' + nice(asOf) : ''}. Pick Win, Loss or Opportunity to set it yourself, or None if they don't take that product.</small>`;
}
const COLS = [
  { k: 'name', l: 'Account', f: c => `<b style="font-weight:500">${esc(label(c))}</b><span class="sub">${c.seg ? `<i class="segtag ${c.seg.toLowerCase()}">${c.seg}</i>` : ''}${esc([c.company ? c.name : '', c.phone].filter(Boolean).join(' · '))}</span>${catPills(c, true) ? `<span class="cpills mcat">${catPills(c, true)}</span>` : ''}`, s: c => label(c).toLowerCase() },
  { k: 'stage', l: 'Stage', f: c => `<span class="st"><i style="background:${c.stage === 'Active' ? 'var(--accbg)' : c.stage === 'Lost' ? 'var(--red)' : 'var(--mut)'}"></i>${esc(wonName(c))}</span>`, s: c => ALL.indexOf(c.stage) },
  { k: 'cats', l: 'Fuel · DEF · Lubes', h: 1, f: c => `<span class="cpills">${catPills(c, true) || '<span style="color:var(--mut)">—</span>'}</span>`, s: c => { const o = cats(c); return CATS.reduce((t, k) => t + (o[k] === 'Win' ? 2 : o[k] ? 1 : 0), 0); } },
  { k: 'products', l: 'Products', f: dots, s: c => (c.products || []).length, h: 1 },
  { k: 'gallons', l: 'Gal / mo', r: 1, f: c => c.gallons ? `<span class="num">${fmt(c.gallons)}</span>` : '<span style="color:var(--mut)">—</span>', s: c => +c.gallons || 0 },
  { k: 'value', l: 'Est. $ / mo', r: 1, h: 1, f: c => val(c) ? `<span class="num">${money(val(c))}</span>` : '<span style="color:var(--mut)">—</span>', s: val },
  { k: 'supplier', l: 'Supplier', h: 1, f: c => esc(c.supplier || ''), s: c => (c.supplier || '').toLowerCase() },
  { k: 'renew', l: 'Renewal', h: 1, f: c => c.renew ? `<span class="num" style="${daysFrom(c.renew) <= 60 && daysFrom(c.renew) >= 0 ? 'color:var(--amber)' : ''}">${nice(c.renew)}</span>` : '', s: c => c.renew || '9999' },
  { k: 'follow', l: 'Next step', f: c => { if (['Lost', 'Inactive'].includes(c.stage) && !c.follow) return ''; const n = nextInfo(c); return `<span class="nx ${n.cls}">${ico(n.icon)}${esc(c.follow ? (daysFrom(c.follow) === 0 ? 'Today' : nice(c.follow)) : 'None')}</span>`; }, s: c => c.follow || '9999' },
];
function renderAccounts(all) {
  const groups = { Open: c => OPEN.includes(c.stage), Active: c => c.stage === 'Active', Lost: c => c.stage === 'Lost', Inactive: c => c.stage === 'Inactive', All: () => true };
  if (!groups[accFilter]) accFilter = 'Open';
  $('accChips').innerHTML = Object.keys(groups).map(g => `<button class="chip" data-af="${g}" aria-pressed="${accFilter === g}">${g === 'Active' ? 'Won' : g}<span class="num">${all.filter(groups[g]).length}</span></button>`).join('');
  const inStage = all.filter(c => groups[accFilter](c) && matches(c));
  const segN = v => inStage.filter(c => (c.seg || '') === v).length;
  $('segChips').hidden = !all.some(c => c.seg);
  $('segChips').innerHTML = [['', 'New and base', inStage.length], ['New', 'New, under 1 year', segN('New')], ['Base', 'Base, over 1 year', segN('Base')]].map(([v, l, k]) => `<button class="chip seg-${v.toLowerCase() || 'all'}" data-sf="${v}" aria-pressed="${segFilter === v}">${l}<span class="num">${k}</span></button>`).join('');
  const base = inStage.filter(c => !segFilter || c.seg === segFilter);
  const fit = (c, f) => { if (!f) return true; const [k, st] = f.split(':'); return k === 'Any' ? Object.values(cats(c)).includes(st) : cats(c)[k] === st; };
  const n = f => base.filter(c => fit(c, f)).length;
  if (catFilter && !n(catFilter) && !all.some(c => fit(c, catFilter))) catFilter = '';
  const used = CATS.flatMap(k => CAT_ST.filter(st => st !== 'Opportunity' || all.some(c => cats(c)[k] === st)).map(st => k + ':' + st));
  $('catChips').hidden = !all.some(c => Object.keys(cats(c)).length);
  $('catChips').innerHTML = `<button class="chip" data-cf="" aria-pressed="${!catFilter}">Any category</button><span class="cgrp"><span class="cl">Any</span>${['Loss', 'Opportunity'].map(st => `<button class="chip ${st.toLowerCase()}" data-cf="Any:${st}" aria-pressed="${catFilter === 'Any:' + st}">${st === 'Loss' ? 'Has a loss' : 'Has an opportunity'}<span class="num">${n('Any:' + st)}</span></button>`).join('')}</span>` + CATS.map(k => `<span class="cgrp"><span class="cl">${k}</span>${used.filter(f => f.startsWith(k + ':')).map(f => `<button class="chip ${f.split(':')[1].toLowerCase()}" data-cf="${f}" aria-pressed="${catFilter === f}">${f.split(':')[1]}<span class="num">${n(f)}</span></button>`).join('')}</span>`).join('');
  const rows = base.filter(c => fit(c, catFilter));
  const col = COLS.find(c => c.k === accSort.k) || COLS[0];
  rows.sort((a, b) => { const x = col.s(a), y = col.s(b); return (x < y ? -1 : x > y ? 1 : 0) * accSort.d; });
  const g = rows.reduce((t, c) => t + (+c.gallons || 0), 0);
  $('accSum').textContent = `${rows.length} account${rows.length === 1 ? '' : 's'} · ${fmt(g)} gal/mo`;
  if (!all.length) { $('accTable').innerHTML = ready ? `<div class="empty"><h2>No accounts yet</h2><p>Add a customer you already deliver to, or a prospect you're working on. You can also import a backup or a CSV.</p><button class="btn pri" data-add>${ico('plus')}Deal</button></div>` : '<div class="empty">Loading your accounts</div>'; return; }
  if (!rows.length) { $('accTable').innerHTML = '<div class="empty">No accounts match</div>'; return; }
  $('accTable').innerHTML = `<table><thead><tr>${COLS.map(c => `<th class="${c.r ? 'r ' : ''}${c.h ? 'hide-s' : ''}" ${accSort.k === c.k ? `aria-sort="${accSort.d > 0 ? 'ascending' : 'descending'}"` : ''}><button data-sort="${c.k}">${c.l}${accSort.k === c.k ? (accSort.d > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead><tbody>${rows.map((c, j) => `<tr data-id="${esc(c.id)}" style="--i:${Math.min(j, 20)}">${COLS.map(k => `<td class="${k.r ? 'r ' : ''}${k.h ? 'hide-s' : ''}">${k.f(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

// Won customers who have gone 45 days without an order: 15 days before the 60-day rule moves them to Lost
const RISK_DAYS = 45;
const lastOrder = c => (c.acts || []).filter(a => a.type === 'Order' && a.date).reduce((m, a) => a.date > m ? a.date : m, '');
function atRisk(all) {
  if (!asOf) return [];
  return all.filter(c => c.stage === 'Active' && (c.acts || []).some(a => a.src === 'sheet')).map(c => ({ c, last: lastOrder(c) }))
    .filter(x => x.last && x.last < minusDays(asOf, RISK_DAYS) && x.last >= minusDays(asOf, LOSE_DAYS) && x.c.riskOk !== x.last)
    .map(x => ({ ...x, days: Math.round((parse(asOf) - parse(x.last)) / 864e5) }));
}
function renderActs(all) {
  const items = all.filter(c => c.follow && c.stage !== 'Inactive' && matches(c)).map(c => ({ c, d: daysFrom(c.follow) }));
  const risk = atRisk(all.filter(matches)).sort((a, b) => b.days - a.days);
  const noNext = all.filter(c => OPEN.includes(c.stage) && !c.follow && matches(c));
  const F = { All: () => true, Overdue: x => x.d < 0, Today: x => x.d === 0, 'This week': x => x.d > 0 && x.d <= 7, Later: x => x.d > 7 };
  if (actFilter !== 'none' && actFilter !== 'risk' && !F[actFilter]) actFilter = 'All';
  $('actChips').innerHTML = Object.keys(F).map(k => `<button class="chip ${k === 'Overdue' ? 'red' : ''}" data-actf="${k}" aria-pressed="${actFilter === k}">${k === 'All' ? 'Scheduled' : k}<span class="num">${items.filter(F[k]).length}</span></button>`).join('')
    + `<button class="chip amb" data-actf="risk" aria-pressed="${actFilter === 'risk'}">At risk<span class="num">${risk.length}</span></button>`
    + `<button class="chip" data-actf="none" aria-pressed="${actFilter === 'none'}">No next step<span class="num">${noNext.length}</span></button>`;
  if (actFilter === 'none') {
    $('actTable').innerHTML = noNext.length ? `<table><thead><tr><th>Account</th><th>Stage</th><th class="r">Gal / mo</th></tr></thead><tbody>${noNext.map(c => `<tr data-id="${esc(c.id)}"><td><b style="font-weight:500">${esc(label(c))}</b><span class="sub">Schedule a next step</span></td><td>${esc(stageName(c.stage))}</td><td class="r num">${c.gallons ? fmt(c.gallons) : '—'}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Every open deal has a next step</div>';
    return;
  }
  const riskRow = ({ c, last, days }) => `<tr data-id="${esc(c.id)}" class="risk"><td><button class="btn sm" data-riskok="${esc(c.id)}" title="Buying is just slower. Hide this and don't move them to Lost for this gap">Dismiss</button></td>
  <td><span class="ty">${ico('triangle-alert')}At risk · no order in ${days} days</span><span class="sub">Moves to Lost on ${nice(addTo(last, LOSE_DAYS))} unless they order</span></td><td>${esc(label(c))}<span class="sub">${esc(wonName(c))}</span></td><td class="hide-s num">${esc(c.phone || '')}</td>
  <td class="num">${nice(last)}</td></tr>`;
  if (actFilter === 'risk') {
    $('actTable').innerHTML = risk.length ? `<table class="acts"><thead><tr><th></th><th>Warning</th><th>Account</th><th class="hide-s">Phone</th><th>Last order</th></tr></thead><tbody>${risk.map(riskRow).join('')}</tbody></table>` : `<div class="empty">No customers at risk. Anyone with no order in ${RISK_DAYS} days shows up here.</div>`;
    return;
  }
  const rows = items.filter(F[actFilter]).sort((a, b) => a.c.follow.localeCompare(b.c.follow));
  const showRisk = [];
  if (!rows.length && !showRisk.length) { $('actTable').innerHTML = `<div class="empty">${actFilter === 'Overdue' ? 'Nothing overdue' : actFilter === 'All' ? 'Nothing scheduled. Open an account and use Schedule to add a next step.' : 'Nothing scheduled here'}</div>`; return; }
  $('actTable').innerHTML = `<table class="acts"><thead><tr><th><span class="hide-s">Done</span></th><th>Next step</th><th>Account</th><th class="hide-s">Phone</th><th>Due</th></tr></thead><tbody>${showRisk.map(riskRow).join('')}${rows.map(({ c, d }) => `<tr data-id="${esc(c.id)}"><td><button class="ck" data-done="${esc(c.id)}" aria-label="Mark done and log it">${ico('check')}</button></td>
  <td><span class="ty">${ico(TICON[c.nextType] || 'clock')}${esc(c.nextType || 'Follow up')}${c.next ? ' · ' + esc(c.next) : ''}</span></td><td>${esc(label(c))}<span class="sub">${esc([c.company ? c.name || '' : '', c.stage === 'Lost' ? 'Lost' : ''].filter(Boolean).join(' · '))}</span></td><td class="hide-s num">${esc(c.phone || '')}</td>
  <td class="num" style="${d < 0 ? 'color:var(--red)' : d === 0 ? 'color:var(--amber)' : ''}">${d === 0 ? 'Today' : nice(c.follow)}</td></tr>`).join('')}</tbody></table>`;
}
const addTo = (d, n) => { const x = parse(d); x.setDate(x.getDate() + n); return ymd(x); };

const noteCard = ([id, n]) => {
  const acct = n.acct && contacts.get(n.acct);
  return `<button type="button" class="nc" data-note="${esc(id)}"><span class="nt">${n.pinned ? ico('pin') : ''}<span>${esc(n.title || (n.body || '').split('\n')[0].slice(0, 60) || 'Untitled')}</span></span>${n.body ? `<p>${esc(n.body)}</p>` : ''}<small>${esc(niceTs(n.updated))}${acct ? ' · ' + esc(label(acct)) : ''}</small></button>`;
};
const sortNotes = arr => arr.sort((a, b) => (b[1].pinned ? 1 : 0) - (a[1].pinned ? 1 : 0) || (b[1].updated || 0) - (a[1].updated || 0));
function renderNotes() {
  const q = qv();
  const arr = sortNotes([...notes.entries()].filter(([, n]) => !q || [n.title, n.body, n.acct && contacts.get(n.acct) && label(contacts.get(n.acct))].join(' ').toLowerCase().includes(q)));
  $('notesGrid').innerHTML = arr.length ? arr.map(noteCard).join('') : `<div class="empty none"><h2>${q ? 'No notes match' : 'No notes yet'}</h2>${q ? '' : '<p>Write down price changes, territory ideas or reminders. Link a note to an account to see it on that account too.</p>'}</div>`;
}

function renderReports(all) {
  $('repDate').textContent = 'As of ' + new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  const act = all.filter(c => c.stage === 'Active'), open = all.filter(c => OPEN.includes(c.stage));
  const sum = a => a.reduce((t, c) => t + (+c.gallons || 0), 0);
  countTo($('kGal'), sum(act)); $('kGalC').textContent = `${act.length} active account${act.length === 1 ? '' : 's'}${act.some(val) ? ' · ' + money(act.reduce((t, c) => t + val(c), 0)) + '/mo' : ''}`;
  countTo($('kPipe'), sum(open)); $('kPipeC').textContent = `${open.length} open deal${open.length === 1 ? '' : 's'}`;
  const d90 = Date.now() - 90 * 864e5, d180 = Date.now() - 180 * 864e5;
  // when a customer was really won: a New customer's first invoice; Base customers were won over a year ago; else the day you marked it Won
  const wonOn = c => c.seg === 'Base' ? 0 : c.seg === 'New' && c.since ? parse(c.since).getTime() : c.wonAt || 0;
  const won = all.filter(c => c.stage === 'Active' && wonOn(c) > d90), wonPrev = all.filter(c => wonOn(c) > d180 && wonOn(c) <= d90);
  countTo($('kWon'), won.length); $('kWonC').textContent = `New customers, by first invoice · ${fmt(sum(won))} gal/mo · ${wonPrev.length} in the 90 days before`;
  const acts = all.flatMap(c => (c.acts || []).filter(a => a.type !== 'Stage'));
  const a30 = acts.filter(a => daysFrom(a.date) > -30 && daysFrom(a.date) <= 0).length, p30 = acts.filter(a => daysFrom(a.date) > -60 && daysFrom(a.date) <= -30).length;
  countTo($('kActs'), a30); $('kActsC').textContent = `${a30 - p30 >= 0 ? '+' : ''}${a30 - p30} vs the 30 days before`;
  const st = BOARD.map(s => ({ s, c: all.filter(c => c.stage === s) })).map(x => ({ ...x, g: sum(x.c) }));
  const mx = Math.max(1, ...st.map(x => x.g));
  $('funnel').innerHTML = st.map(x => `<div class="r ${x.s === 'Active' ? 'hi' : ''}"><span class="lab">${esc(stageName(x.s))}</span><div class="bar"><i style="width:${x.g / mx * 100}%"></i></div><span class="v">${fmt(x.g)}<small>${x.c.length} deal${x.c.length === 1 ? '' : 's'}</small></span></div>`).join('');
  const cnt = PRODUCTS.map(p => ({ p, n: act.filter(c => c.products.includes(p)).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
  const mn = Math.max(1, ...cnt.map(x => x.n));
  $('mix').innerHTML = cnt.length ? cnt.map(x => `<li><div class="t"><span><i class="dot" style="background:${pcol(x.p)}"></i>${esc(x.p)}</span><span class="num">${x.n}</span></div><div class="gauge"><i style="width:${x.n / mn * 100}%"></i></div></li>`).join('') : '<li style="color:var(--sec)">Mark accounts as won to see what they buy</li>';
  const start = new Date(); start.setDate(start.getDate() - start.getDay() - 77);
  const wk = Array.from({ length: 12 }, (_, i) => { const a = new Date(start); a.setDate(a.getDate() + i * 7); return ymd(a); });
  const counts = wk.map((w, i) => acts.filter(a => a.date >= w && (i === 11 || a.date < wk[i + 1])).length);
  const wm = Math.max(1, ...counts);
  $('weeks').innerHTML = counts.map((n, i) => `<div style="--i:${i};height:${n / wm * 100}%" title="Week of ${nice(wk[i])}: ${n}"></div>`).join('');
  $('wFirst').textContent = nice(wk[0]);
  renderComm(all);
}

/* ---------- record ---------- */
const F = { company: 'fCompany', acctNo: 'fAcctNo', seg: 'fSeg', since: 'fSince', gallons: 'fGallons', ppg: 'fPpg', supplier: 'fSupplier', renew: 'fRenew', delivery: 'fDelivery', equip: 'fEquip', tanks: 'fTanks', name: 'fName', title: 'fTitle', phone: 'fPhone', email: 'fEmail', addr: 'fAddr', notes: 'fNotes' };
const prodBoxes = (el, pre) => { $(el).innerHTML = PRODUCTS.map((p, i) => `<label><input type="checkbox" id="${pre}${i}" value="${p}"><i class="dot" style="background:${pcol(p)}"></i>${p}</label>`).join(''); };
prodBoxes('fProducts', 'fp'); prodBoxes('nProducts', 'np');
$('prodF').innerHTML += PRODUCTS.map(p => `<option>${p}</option>`).join('');
$('aProd').innerHTML += PRODUCTS.map(p => `<option>${p}</option>`).join('');
$('aType').innerHTML = TYPES.map(t => `<option>${t}</option>`).join('');
$('sType').innerHTML = TYPES.filter(t => t !== 'Note').map(t => `<option>${t}</option>`).join('');
$('nStage').innerHTML = BOARD.map(s => `<option value="${s}">${stageName(s)}</option>`).join('');

let pplN = 0;
function addPerson(p = {}) {
  const i = pplN++, d = document.createElement('div'); d.className = 'pr';
  d.innerHTML = `<input class="inp" id="pn${i}" placeholder="Name" aria-label="Contact name" autocomplete="off"><input class="inp" id="pr${i}" placeholder="Role" aria-label="Role" autocomplete="off"><button type="button" class="btn ghost sm x" aria-label="Remove contact">${ico('x')}</button><input class="inp" id="pp${i}" type="tel" placeholder="Phone" aria-label="Phone" autocomplete="off"><input class="inp" id="pe${i}" type="email" placeholder="Email" aria-label="Email" autocomplete="off">`;
  [['n', 'pn'], ['r', 'pr'], ['p', 'pp'], ['e', 'pe']].forEach(([k, pre]) => d.querySelector('#' + pre + i).value = p[k] || '');
  d.querySelector('.x').onclick = () => { d.remove(); markDirty(); };
  $('ppl').append(d);
}
$('addPpl').addEventListener('click', () => { addPerson(); $('ppl').lastChild.querySelector('input').focus(); markDirty(); });

function openRec(id) {
  const changed = recId !== id || !recOpen();
  if (!recOpen()) prevView = view;
  recId = id;
  document.querySelectorAll('.view').forEach(s => s.classList.remove('on')); $('rec').classList.add('on');
  $('backLbl').textContent = VIEW_NAME[prevView];
  if (changed) {
    dirty = false; fillForm();
    $('aDate').value = today(); $('sDate').value = addDays(1); $('aText').value = ''; $('sText').value = ''; $('aGal').value = ''; $('aPrice').value = ''; $('aPin').checked = false;
    scrollTo(0, 0); watchFiles(id);
  }
  renderRec();
}
function fillForm() {
  const c = contacts.get(recId); if (!c) return; dirty = false; $('saveMsg').textContent = '';
  for (const k in F) $(F[k]).value = c[k] ?? '';
  $('fTags').value = (c.tags || []).filter(t => !isCatTag(t)).join(', ');
  renderCatEdit(c);
  showBaseOn();
  PRODUCTS.forEach((p, i) => $('fp' + i).checked = c.products.includes(p));
  $('ppl').innerHTML = ''; (c.people || []).forEach(addPerson);
}
function renderRec() {
  const c = contacts.get(recId); if (!c) return;
  if (!dirty) fillForm();
  $('rName').textContent = label(c);
  const tel = p => `<a href="tel:${esc(p.replace(/[^\d+]/g, ''))}">${esc(p)}</a>`;
  $('rMeta').innerHTML = [c.name && c.company && `<span>${ico('users')}${esc(c.name)}${c.title ? ', ' + esc(c.title) : ''}</span>`, c.phone && `<span>${ico('phone')}${tel(c.phone)}</span>`, c.email && `<span>${ico('mail')}<a href="mailto:${esc(c.email)}">${esc(c.email)}</a></span>`, c.addr && `<span>${ico('map-pin')}<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.addr)}" target="_blank" rel="noopener">${esc(c.addr)}</a></span>`, c.gallons && `<span class="num">${fmt(c.gallons)} gal/mo${val(c) ? ' · ' + money(val(c)) + '/mo' : ''}</span>`].filter(Boolean).join('') + (catPills(c) ? `<span class="cpills">${catPills(c)}</span>` : '');
  const lost = c.stage === 'Lost' || c.stage === 'Inactive', idx = BOARD.indexOf(c.stage);
  $('stages').className = 'stages' + (lost ? ' lost' : '');
  $('stages').innerHTML = BOARD.map((s, i) => `<button type="button" data-st="${s}" class="${i === idx ? 'cur' : i < idx ? 'done' : ''}" ${i === idx ? 'aria-current="step"' : ''}>${esc(s === 'Active' && i === idx ? wonName(c) : stageName(s))}</button>`).join('') + (lost ? `<button type="button" class="cur" aria-current="step">${esc(c.stage)}</button>` : '');
  $('wonBtn').hidden = c.stage === 'Active'; $('lostBtn').hidden = c.stage === 'Lost';
  const n = nextInfo(c);
  $('nextBox').innerHTML = c.follow ? `<div class="nextbox ${n.cls === 'late' ? 'late' : ''}">${ico(TICON[c.nextType] || 'clock')}<div class="tx"><b>${esc((c.nextType || 'Follow up') + (c.next ? ': ' + c.next : ''))}</b><small>${daysFrom(c.follow) < 0 ? Math.abs(daysFrom(c.follow)) + (daysFrom(c.follow) === -1 ? ' day' : ' days') + ' late · ' + nice(c.follow) : daysFrom(c.follow) === 0 ? 'Due today' : 'Due ' + nice(c.follow)}</small></div><button type="button" class="btn sm" data-done="${esc(recId)}">${ico('check')}Done</button></div>`
    : (OPEN.includes(c.stage) ? `<div class="nextbox">${ico('circle-alert')}<div class="tx"><b>No next step</b><small>Open deals move faster with a date on them</small></div></div>` : '');
  const acts = [...(c.acts || [])].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  $('tl').innerHTML = acts.length ? acts.map(a => {
    const deal = [a.prod, a.gal ? fmt(a.gal) + ' gal' : '', a.price ? '@ $' + Number(a.price).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 }) + '/gal' : '', a.gp ? '· ' + money2(a.gp) + ' GP' : ''].filter(Boolean).join(' ');
    return `<li class="${a.pinned ? 'pinned' : ''}"><span class="ic ${a.type === 'Stage' ? 'stage' : ''}">${ico(a.pinned ? 'pin' : TICON[a.type] || 'sticky-note')}</span><div><div class="h"><b>${esc(a.type)}</b> · ${nice(a.date)}${a.pinned ? ' · Pinned' : ''}</div>${a.text ? `<p>${esc(a.text)}</p>` : ''}${deal ? `<div class="deal">${esc(deal)}</div>` : ''}</div>
    <div class="ac">${a.type === 'Stage' ? '' : `<button type="button" class="btn ghost sm" data-pin="${esc(a.id)}" aria-label="${a.pinned ? 'Unpin' : 'Pin to top'}">${ico(a.pinned ? 'pin-off' : 'pin')}</button>`}<button type="button" class="btn ghost sm" data-del="${esc(a.id)}" aria-label="Remove entry">${ico('x')}</button></div></li>`;
  }).join('') : '<li style="display:block;color:var(--sec)">Nothing logged yet</li>';
  const linked = sortNotes([...notes.entries()].filter(([, x]) => x.acct === recId));
  $('recNotes').innerHTML = linked.length ? linked.map(noteCard).join('') : '<div class="none">No notes linked to this account</div>';
  renderSales(c);
  renderFiles();
}
function markDirty() { if (recId) { dirty = true; $('saveMsg').textContent = 'Unsaved changes'; } }
$('form').addEventListener('input', markDirty);
$('fSince').addEventListener('input', showBaseOn);
function showBaseOn() { const v = isDate($('fSince').value); $('fBaseOn').value = v ? nice(baseOn(v)) + (baseOn(v) <= today() ? ' (already Base)' : '') : ''; }
function saveForm() {
  const c = contacts.get(recId); if (!c) return false;
  const d = { ...c }; for (const k in F) d[k] = $(F[k]).value.trim();
  d.gallons = d.gallons ? Math.max(0, Math.round(+d.gallons)) : ''; d.ppg = d.ppg ? +d.ppg : '';
  d.tags = [...$('fTags').value.split(',').map(s => s.trim()).filter(t => t && !isCatTag(t)), ...CATS.map(k => { const v = document.querySelector(`input[name=cat${k}]:checked`)?.value; return v ? k + ':' + v : ''; }).filter(Boolean)];
  d.products = PRODUCTS.filter((p, i) => $('fp' + i).checked);
  d.people = [...$('ppl').children].map(r => { const v = r.querySelectorAll('input'); return { n: v[0].value.trim(), r: v[1].value.trim(), p: v[2].value.trim(), e: v[3].value.trim() }; }).filter(p => p.n || p.p || p.e);
  if (!d.company && !d.name) { $('fCompany').focus(); return false; }
  d.updated = Date.now(); dirty = false; save(recId, d); $('saveMsg').textContent = 'Saved'; return true;
}
$('form').addEventListener('submit', e => { e.preventDefault(); saveForm(); });
function setStage(id, s, extra) {
  const c = contacts.get(id); if (!c || c.stage === s) return;
  if (id === recId && dirty) saveForm();
  landedId = id;
  const d = withStage(contacts.get(id), s, extra);
  if (s === 'Active' && c.autoLost && asOf) d.keepActive = asOf; // you brought it back: don't auto-lose it again until a newer sheet
  save(id, d);
  if (s === 'Active') { confetti(); toast('Won ' + label(c)); } else toast('Moved ' + label(c) + ' to ' + stageName(s));
}
$('stages').addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (b) setStage(recId, b.dataset.st); });
$('wonBtn').addEventListener('click', () => setStage(recId, 'Active'));
$('lostBtn').addEventListener('click', () => openLost(recId));

/* modals */
const openShade = id => { $(id).classList.add('on'); };
const closeShade = id => { $(id).classList.remove('on'); };
document.querySelectorAll('.shade').forEach(s => {
  s.addEventListener('click', e => { if (e.target === s || e.target.closest('[data-close]')) closeShade(s.id); });
});
addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.shade.on').forEach(s => closeShade(s.id)); });

let lostId = null;
function openLost(id) { lostId = id; $('lNote').value = ''; openShade('lostShade'); $('lReason').focus(); }
$('lostForm').addEventListener('submit', e => {
  e.preventDefault(); const c = contacts.get(lostId); closeShade('lostShade'); if (!c) return;
  if (lostId === recId && dirty) saveForm();
  const r = $('lReason').value, n = $('lNote').value.trim();
  const d = withStage(contacts.get(lostId), 'Lost', r + (n ? ', ' + n : '')); d.lostReason = r; d.follow = ''; d.next = '';
  save(lostId, d); toast(label(c) + ' marked lost');
});

document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
  $('schedForm').hidden = b.dataset.t !== 'next'; $('logForm').hidden = b.dataset.t !== 'log'; $('nextBox').hidden = b.dataset.t !== 'next';
}));
$('sQuick').addEventListener('change', e => { if (e.target.value) $('sDate').value = addDays(+e.target.value); e.target.value = ''; });
$('schedForm').addEventListener('submit', e => {
  e.preventDefault(); if (dirty) saveForm(); const c = contacts.get(recId); if (!c) return;
  save(recId, { ...c, follow: $('sDate').value || addDays(1), nextType: $('sType').value, next: $('sText').value.trim(), updated: Date.now() }); $('sText').value = ''; toast('Next step scheduled');
});
$('logForm').addEventListener('submit', e => {
  e.preventDefault(); if (dirty) saveForm(); const c = contacts.get(recId);
  const t = $('aText').value.trim(), gal = $('aGal').value, pr = $('aPrice').value, prod = $('aProd').value; if (!c || !(t || gal || pr)) return;
  const a = { id: newId(), type: $('aType').value, date: $('aDate').value || today(), text: t, at: Date.now() };
  if (prod) a.prod = prod; if (gal) a.gal = +gal; if (pr) a.price = +pr; if ($('aPin').checked) a.pinned = true;
  save(recId, { ...c, acts: [...c.acts, a], updated: Date.now() }); $('aText').value = ''; $('aGal').value = ''; $('aPrice').value = ''; $('aPin').checked = false; toast('Added to history');
});
$('tl').addEventListener('click', e => {
  const c = contacts.get(recId); if (!c) return;
  const p = e.target.closest('[data-pin]'); if (p) { save(recId, { ...c, acts: c.acts.map(a => a.id === p.dataset.pin ? { ...a, pinned: !a.pinned } : a) }); return; }
  const b = e.target.closest('[data-del]'); if (b) save(recId, { ...c, acts: c.acts.filter(a => a.id !== b.dataset.del) });
});
function markDone(id) {
  const c = contacts.get(id); if (!c || !c.follow) return;
  const a = { id: newId(), type: c.nextType || 'Call', date: today(), text: c.next || 'Follow-up done', at: Date.now() };
  save(id, { ...c, acts: [...c.acts, a], follow: '', next: '', nextType: '', updated: Date.now() });
  toast('Logged. Schedule the next step');
  if (recId !== id || !recOpen()) go('deal-' + id);
}
$('delBtn').addEventListener('click', () => {
  if (!confirmInline('delBtn', 'Tap Delete again to delete this account')) return;
  const id = recId, c = contacts.get(id); if (!c) return;
  undoData = { id, c: clean(c) }; dirty = false; remove(id); go(prevView); toast('Deleted ' + label(c), true);
});
$('backBtn').addEventListener('click', () => { if (dirty) saveForm(); go(prevView); });

/* ---------- files ---------- */
function watchFiles(id) {
  closeFiles(); files = [];
  fileUnsub = be.watchFiles(id, list => { files = list.sort((a, b) => (b.at || 0) - (a.at || 0)); renderFiles(); }, fail);
}
function closeFiles() { if (fileUnsub) { fileUnsub(); fileUnsub = null; } files = []; }
function renderFiles() {
  $('files').innerHTML = files.length ? files.map(f => f.mime?.startsWith('image/')
    ? `<div class="f"><img src="${esc(f.data)}" alt="${esc(f.name)}" data-view="${esc(f.id)}" loading="lazy"><button type="button" class="rm" data-rmfile="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">${ico('trash-2')}</button></div>`
    : `<div class="f"><a class="doc" href="${esc(f.data)}" download="${esc(f.name)}">${ico('file')}${esc(f.name)}</a><button type="button" class="rm" data-rmfile="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">${ico('trash-2')}</button></div>`).join('')
    : '<div class="none">Tank stickers, site photos, credit applications, price sheets</div>';
}
const MAX = 900000;
const readUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
async function shrink(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return readUrl(file);
  let w = bmp.width, h = bmp.height, s = Math.min(1, 1600 / Math.max(w, h));
  for (let q = 0.82, i = 0; i < 6; i++) {
    const cv = document.createElement('canvas'); cv.width = Math.round(w * s); cv.height = Math.round(h * s);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const u = cv.toDataURL('image/jpeg', q);
    if (u.length < MAX) return u;
    q -= 0.12; s *= 0.8;
  }
  throw new Error('too big');
}
$('fileIn').addEventListener('change', async e => {
  const id = recId, list = [...e.target.files]; e.target.value = '';
  for (const f of list) {
    try {
      const isImg = f.type.startsWith('image/');
      const data = isImg ? await shrink(f) : await readUrl(f);
      if (data.length > MAX) { toast(f.name + ' is over about 650 KB. Shrink it or take a photo of it instead'); continue; }
      be.set('files', newId(), { acct: id, name: f.name, mime: isImg ? 'image/jpeg' : (f.type || 'application/octet-stream'), size: data.length, data, at: Date.now() }).catch(fail);
    } catch { toast('Could not add ' + f.name); }
  }
});
$('files').addEventListener('click', e => {
  const r = e.target.closest('[data-rmfile]');
  if (r) { if (!confirmInline('files', 'Tap the trash again to remove it')) return; be.del('files', r.dataset.rmfile).catch(fail); return; }
  const v = e.target.closest('[data-view]'); if (v) { $('viewImg').src = v.src; $('viewImg').alt = v.alt; openShade('viewShade'); }
});

/* ---------- notes ---------- */
let noteId = null;
function openNote(id, acct) {
  noteId = id || null; const n = id ? notes.get(id) : { acct: acct || '' };
  $('noteT').textContent = id ? 'Edit note' : 'New note';
  $('noTitle').value = n.title || ''; $('noBody').value = n.body || ''; $('noPin').checked = !!n.pinned;
  $('noAcct').innerHTML = '<option value="">None</option>' + list().sort((a, b) => label(a).localeCompare(label(b))).map(c => `<option value="${esc(c.id)}">${esc(label(c))}</option>`).join('');
  $('noAcct').value = n.acct || ''; $('noDel').hidden = !id;
  openShade('noteShade'); (id ? $('noBody') : $('noTitle')).focus();
}
$('newNoteBtn').addEventListener('click', () => openNote());
$('recNoteBtn').addEventListener('click', () => openNote(null, recId));
$('noteForm').addEventListener('submit', e => {
  e.preventDefault();
  const d = { title: $('noTitle').value.trim(), body: $('noBody').value.trim(), acct: $('noAcct').value, pinned: $('noPin').checked, updated: Date.now() };
  if (!d.title && !d.body) { closeShade('noteShade'); return; }
  const id = noteId || newId(); d.created = notes.get(id)?.created || Date.now();
  saveNote(id, d); closeShade('noteShade'); toast('Note saved');
});
$('noDel').addEventListener('click', () => {
  if (!confirmInline('noDel', 'Tap Delete again to delete this note')) return;
  const id = noteId, n = notes.get(id); closeShade('noteShade'); if (!n) return;
  removeNote(id); undoData = { note: id, n }; toast('Note deleted', true);
});

/* ---------- new deal ---------- */
function openNew() { $('newForm').reset(); $('nStage').value = 'Prospect'; openShade('newShade'); $('nCompany').focus(); }
$('addBtn').onclick = openNew;
$('newForm').addEventListener('submit', e => {
  e.preventDefault();
  const id = newId(), stage = $('nStage').value, g = $('nGallons').value;
  const d = { company: $('nCompany').value.trim(), name: $('nName').value.trim(), phone: $('nPhone').value.trim(), gallons: g ? Math.round(+g) : '', stage, products: PRODUCTS.filter((p, i) => $('np' + i).checked), people: [], tags: [], acts: [], created: Date.now(), updated: Date.now(), stageAt: Date.now() };
  if (stage === 'Active') d.wonAt = Date.now();
  if (!d.company) return; save(id, d); closeShade('newShade'); toast('Added ' + d.company); go('deal-' + id);
});

/* ---------- list interactions ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('[data-add]')) return openNew();
  const dn = t.closest('[data-done]');
  if (dn) {
    e.stopPropagation(); const row = dn.closest('tr');
    if (row && !reduced()) { dn.classList.add('ticked'); row.classList.add('leaving'); setTimeout(() => markDone(dn.dataset.done), 420); return; }
    return markDone(dn.dataset.done);
  }
  const nt = t.closest('[data-note]'); if (nt) return openNote(nt.dataset.note);
  const so = t.closest('[data-sort]'); if (so) { const k = so.dataset.sort; accSort = accSort.k === k ? { k, d: -accSort.d } : { k, d: ['gallons', 'value'].includes(k) ? -1 : 1 }; remember(); return renderAll(); }
  const af = t.closest('[data-af]'); if (af) { accFilter = af.dataset.af; remember(); return renderAll(); }
  const sf = t.closest('[data-sf]'); if (sf) { segFilter = sf.dataset.sf; remember(); return renderAll(); }
  const cf = t.closest('[data-cf]'); if (cf) { catFilter = cf.dataset.cf; remember(); return renderAll(); }
  const rk = t.closest('[data-riskok]'); if (rk) { e.stopPropagation(); const c = contacts.get(rk.dataset.riskok); if (c) { save(rk.dataset.riskok, { ...c, riskOk: lastOrder(c), updated: Date.now() }); toast('Dismissed. ' + label(c) + ' will not be moved to Lost for this gap'); } return; }
  const tf = t.closest('[data-actf]'); if (tf) { actFilter = tf.dataset.actf; remember(); return renderAll(); }
  if (t.closest('#moreBtn')) return openMore();
  const r = t.closest('.card[data-id],tr[data-id]'); if (r) go('deal-' + r.dataset.id);
});
$('board').addEventListener('keydown', e => { const c = e.target.closest('.card'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go('deal-' + c.dataset.id); } });
$('q').addEventListener('input', () => { if (recOpen() && $('q').value) { if (dirty) saveForm(); go(prevView); } else renderAll(); });
$('prodF').addEventListener('change', renderAll);

let dragId = null;
$('board').addEventListener('dragstart', e => { const c = e.target.closest('.card'); if (!c) return; dragId = c.dataset.id; c.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); $('dropbar').classList.add('on'); });
addEventListener('dragend', () => { dragId = null; document.querySelectorAll('.drag,.over').forEach(x => x.classList.remove('drag', 'over')); $('dropbar').classList.remove('on'); });
const zone = e => e.target.closest('.col[data-stage],[data-drop]');
addEventListener('dragover', e => { if (!dragId) return; const z = zone(e); document.querySelectorAll('.over').forEach(x => x !== z && x.classList.remove('over')); if (z) { e.preventDefault(); z.classList.add('over'); } });
addEventListener('drop', e => { if (!dragId) return; const z = zone(e); if (!z) return; e.preventDefault(); const id = dragId, s = z.dataset.stage || z.dataset.drop; if (s === 'Lost') openLost(id); else setStage(id, s); });

/* ---------- toast ---------- */
function toast(m, undo) {
  $('tMsg').textContent = m; $('tUndo').hidden = !undo; const tt = $('toast'); tt.style.display = 'flex'; tt.classList.remove('show'); void tt.offsetWidth; tt.classList.add('show'); clearTimeout(toastT);
  toastT = setTimeout(() => {
    $('toast').style.display = 'none';
    if (undo && undoData?.id) { const gone = undoData.id; be.fileIds(gone).then(ids => ids.forEach(f => be.del('files', f).catch(() => { }))).catch(() => { }); }
    if (undo) undoData = null;
  }, undo ? 7000 : 2400);
}
$('tUndo').addEventListener('click', () => {
  if (undoData?.id) save(undoData.id, undoData.c);
  if (undoData?.note) saveNote(undoData.note, undoData.n);
  undoData = null; $('toast').style.display = 'none';
});

/* ---------- import / export ---------- */
const CSV = [['Account', 'company'], ['Account number', 'acctNo'], ['Commission class', 'seg'], ['Stage', 'stage'], ['Contact', 'name'], ['Title', 'title'], ['Phone', 'phone'], ['Email', 'email'], ['Address', 'addr'], ['Products', 'products'], ['Gallons per month', 'gallons'], ['Price per gallon', 'ppg'], ['Delivery', 'delivery'], ['Current supplier', 'supplier'], ['Contract renewal', 'renew'], ['Fleet and equipment', 'equip'], ['Tanks', 'tanks'], ['Next step date', 'follow'], ['Next step', 'next'], ['Tags', 'tags'], ['Notes', 'notes']];
const cell = v => { v = Array.isArray(v) ? v.join('; ') : String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const toCsv = () => [CSV.map(c => c[0]).join(','), ...[...contacts.values()].sort((a, b) => label(a).localeCompare(label(b))).map(c => CSV.map(([, k]) => cell(k === 'stage' ? stageName(c[k]) : c[k])).join(','))].join('\n');
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const backup = () => JSON.stringify({ app: 'my-accounts', version: 1, exported: new Date().toISOString(), accounts: Object.fromEntries([...contacts].map(([id, c]) => [id, clean(c)])), notes: Object.fromEntries(notes) }, null, 1);
$('backupBtn').addEventListener('click', e => { e.preventDefault(); download(`accounts-backup-${today()}.json`, backup(), 'application/json'); toast('Backup downloaded. Photos and files are not included'); });
$('csvBtn').addEventListener('click', e => { e.preventDefault(); download(`accounts-${today()}.csv`, toCsv(), 'text/csv'); });
$('impBtn').addEventListener('click', e => { e.preventDefault(); resetImp(); openShade('impShade'); });
let pending = null;
function resetImp() { pending = null; $('impText').value = ''; $('impErr').textContent = ''; $('impPrev').hidden = true; $('impPaste').hidden = false; $('impGo').textContent = 'Import'; }
$('impFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  resetImp();
  try {
    if (/\.xls$/i.test(f.name)) throw new Error('That is an old Excel file. In Excel, use Save As and pick .xlsx or CSV, then import that');
    if (/\.xls[xm]$/i.test(f.name) || f.type.includes('spreadsheetml')) return fromSheets(await (await import('./xlsx.js')).readXlsx(f), f.name);
    $('impText').value = await f.text(); $('impForm').requestSubmit();
  } catch (err) { console.error(err); $('impErr').textContent = err.message; }
});
$('impForm').addEventListener('submit', e => {
  e.preventDefault(); $('impErr').textContent = '';
  try {
    if (pending) { const n = applySales(pending, $('impMonth').value || pending.period); closeShade('impShade'); toast(n); go('accounts'); return; }
    const t = $('impText').value.trim();
    if (!t) { $('impErr').textContent = 'Choose a file or paste something first'; return; }
    if (t.startsWith('{')) { const n = importJson(t); closeShade('impShade'); toast(n); go('accounts'); return; }
    const rows = parseCsv(t);
    if (planSales(rows)) return fromSheets([{ name: 'CSV', rows }], 'CSV');
    const n = importContacts(rows); closeShade('impShade'); toast(n); go('accounts');
  }
  catch (err) { console.error(err); $('impErr').textContent = err.message; }
});
function fromSheets(sheets, fname) {
  const plans = sheets.map(sh => planSales(sh.rows)).filter(Boolean);
  if (plans.length) { pending = mergePlans(plans); showPlan(pending, fname); return; }
  const sh = sheets.find(x => headerRow(x.rows, CONTACT_HINTS) >= 0);
  if (!sh) throw new Error('No sheet in that file has a header row with Customer, Account or Name. Check the file and try again');
  const n = importContacts(sh.rows.slice(headerRow(sh.rows, CONTACT_HINTS)).map(r => r.map(cellText)));
  closeShade('impShade'); toast(n); go('accounts');
}
function importJson(t) {
  let o; try { o = JSON.parse(t); } catch { throw new Error('That backup could not be read. Paste the whole thing, from the first { to the last }'); }
  const accts = o.accounts || {}, ns = o.notes || {};
  if (!Object.keys(accts).length && !Object.keys(ns).length) throw new Error('No accounts or notes found in that backup');
  for (const [id, c] of Object.entries(accts)) { if (c && (c.company || c.name)) save(String(id).replace(/[^\w-]/g, '') || newId(), norm(c)); }
  for (const [id, n] of Object.entries(ns)) { if (n) saveNote(String(id).replace(/[^\w-]/g, '') || newId(), n); }
  return `Imported ${Object.keys(accts).length} accounts and ${Object.keys(ns).length} notes`;
}
function parseCsv(t) {
  const rows = []; let r = [], v = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { r.push(v); v = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; r.push(v); rows.push(r); r = []; v = ''; }
    else v += ch;
  }
  if (v || r.length) { r.push(v); rows.push(r); }
  return rows.filter(r => r.some(x => x.trim()));
}
function importContacts(rows) {
  if (rows.length < 2) throw new Error('That sheet has no rows to import');
  const head = rows[0].map(h => h.trim().toLowerCase());
  const find = (...n) => head.findIndex(h => n.some(x => h.includes(x)));
  const ix = { acctNo: head.findIndex(h => ACCT_RX.test(h)), company: head.findIndex(h => !ACCT_RX.test(h) && /account|company|business|customer|organization/.test(h)), name: find('contact', 'name'), title: find('title', 'role'), stage: find('stage', 'status'), phone: find('phone', 'mobile', 'cell'), email: find('email', 'e-mail'), addr: find('address', 'street', 'site'), products: find('product'), gallons: find('gallon', 'volume'), ppg: find('price', 'ppg'), delivery: find('delivery'), supplier: find('supplier', 'competitor'), renew: find('renew', 'contract'), equip: find('fleet', 'equipment'), tanks: find('tank'), follow: find('next step date', 'follow'), next: head.findIndex(h => h === 'next step'), tags: find('tag'), notes: find('note', 'comment'), seg: find('commission class', 'segment', 'class') };
  if (ix.name === ix.company) ix.name = -1;
  if (ix.company < 0 && ix.name < 0) throw new Error('The first row needs a column called Account or Name');
  
  let n = 0, upd = 0;
  for (const r of rows.slice(1)) {
    const g = k => ix[k] >= 0 ? (r[ix[k]] || '').trim() : '';
    if (!g('company') && !g('name')) continue;
    const sv = g('stage').toLowerCase().replace(/^won\b.*/, 'active');
    const st = ALL.find(s => s.toLowerCase() === sv) || OLD[Object.keys(OLD).find(k => k.toLowerCase() === sv)] || 'Active';
    const d = { acctNo: g('acctNo'), company: tidyName(g('company') || g('name')), seg: /^new/i.test(g('seg')) ? 'New' : /^base/i.test(g('seg')) ? 'Base' : '', name: g('company') ? g('name') : '', title: g('title'), stage: st, phone: g('phone'), email: g('email'), addr: g('addr'), products: g('products').split(/[;,]/).map(s => s.trim()).filter(Boolean).map(p => PRODUCTS.find(x => x.toLowerCase() === p.toLowerCase()) || p), gallons: parseInt(g('gallons').replace(/[^\d]/g, '')) || '', ppg: parseFloat(g('ppg').replace(/[^\d.]/g, '')) || '', delivery: g('delivery'), supplier: g('supplier'), renew: isDate(g('renew')), equip: g('equip'), tanks: g('tanks'), follow: isDate(g('follow')), next: g('next'), tags: g('tags').split(/[;,]/).map(s => s.trim()).filter(Boolean), notes: g('notes'), updated: Date.now() };
    const ex = findAcct(d.acctNo, d.company);
    if (ex) { const c = contacts.get(ex); const m = { ...c, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== '' && !(Array.isArray(v) && !v.length))) }; m.products = [...new Set([...(c.products || []), ...d.products])]; m.tags = [...new Set([...(c.tags || []), ...d.tags])]; if (d.gallons) m.galAuto = false; save(ex, m); upd++; }
    else { save(newId(), { ...d, people: [], acts: [], created: Date.now() + n }); n++; }
  }
  return `Imported ${n} new account${n === 1 ? '' : 's'}${upd ? ', updated ' + upd : ''}`;
}

/* ---------- sales and commission sheets ---------- */
const ACCT_RX = /^(acct|account|cust(omer)?)\.?\s*(#|no\.?|num(ber)?|id)$|^acct\.?#?$/;
const CONTACT_HINTS = [/account|company|customer|business|organization|name/, /contact|phone|email|address|stage|gallon|product/];
const SALES_COLS = {
  acct: h => ACCT_RX.test(h),
  cust: h => /customer|company|account name|ship.?to|sold.?to|bill.?to|^name$|^account$/.test(h) && !ACCT_RX.test(h),
  type: h => /^type$|class|program|category|commission/.test(h),
  inv: h => /inv(oice)?\s*(#|no|num)|^inv#?$|^invoice$/.test(h),
  date: h => /date/.test(h),
  item: h => /^item/.test(h),
  desc: h => /desc|^product$/.test(h),
  qty: h => /^qty|quantity/.test(h),
  uom: h => /uom|^unit/.test(h),
  gal: h => /gal/.test(h),
  gp: h => /^gp|gross\s*profit|margin|^profit/.test(h),
};
const cellText = v => v == null ? '' : String(v).trim();
const numOf = v => typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1')) || 0;
function dateOf(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const t = cellText(v); let m;
  if ((m = t.match(/^(\d{4})-(\d\d)-(\d\d)/))) return m[1] + '-' + m[2] + '-' + m[3];
  if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) return (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + pad(m[1]) + '-' + pad(m[2]);
  return '';
}
function headerRow(rows, hints) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = (rows[i] || []).map(x => cellText(x).toLowerCase());
    if (hints.every(rx => h.some(x => rx.test(x)))) return i;
  }
  return -1;
}
const MO_KEYS = ['llc', 'inc', 'co', 'corp', 'company', 'the', 'ltd'];
const nameKey = s => cellText(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !MO_KEYS.includes(w)).join(' ');
function tidyName(s) {
  s = cellText(s);
  if (!s || /[a-z]/.test(s)) return s;
  return s.split(' ').map(w => /^(LLC|LLP|LP|USA|DBA|II|III|IV|WA|OR|ID|PUD|ULC)\.?$/.test(w) || (w.length <= 4 && !/[AEIOUY]/.test(w)) ? w : w.toLowerCase().replace(/(^|[-/(])([a-z])/g, (m, x, y) => x + y.toUpperCase())).join(' ');
}
function findAcct(no, name) {
  const all = list(); no = cellText(no);
  if (no) { const c = all.find(c => cellText(c.acctNo) === no); if (c) return c.id; }
  const k = nameKey(name); if (!k) return null;
  return all.find(c => nameKey(label(c)) === k)?.id || null;
}
function productOf(desc) {
  const d = desc.toUpperCase();
  if (!d || /\bFEE\b|DEPOSIT|STEEL DRUM|FREIGHT|SURCHARGE|TAX/.test(d)) return '';
  if (/\bDEF\b|UREA|EXHAUST FLUID/.test(d)) return 'DEF';
  if (/RED\s*DY|DYED|OFF.?RD|NON.?HWY|FARM DIESEL/.test(d)) return 'Dyed diesel';
  if (/ULSD|DIESEL|HWY DS|\bR\d\d\b|RENEW|BIODIESEL|\bB\d\d?\b/.test(d)) return 'Diesel';
  if (/UNL|GASOL|ETHANOL|\bE10\b|\bREG\b|PREMIUM|NON.?OXY/.test(d)) return 'Gasoline';
  if (/GREASE|\bGRS\b|\bEP\s?[0-2]\b|MOLY|XHP/.test(d)) return 'Grease';
  if (/COOLANT|ANTIFREEZE|\bELC\b/.test(d)) return 'Coolant';
  if (/GEAR|2 CYCLE|2-CYCLE|ATF|TRANS/.test(d)) return 'Other lubes';
  if (/HYD|NUTO|\bDTE\b|\bAW\s?\d|UNIVIS|TRACTOR/.test(d)) return 'Hydraulic oil';
  if (/DELVAC|SYNTH|\d+W-?\d+|MOTOR|\bM-1\b|MOBIL 1|ROTELLA|DELO/.test(d)) return 'Motor oil';
  return 'Other lubes';
}
const isFuel = p => ['Diesel', 'Dyed diesel', 'Gasoline', 'DEF'].includes(p);
const isEm = (type, desc) => type ? /\bEM\b|EXXON|MOBIL/i.test(type) : /^M-|MOBIL|DELVAC|\bXHP\b|NUTO/i.test(desc);
const segOf = type => /\bNEW\b/i.test(type) ? 'New' : /\bBASE\b/i.test(type) ? 'Base' : '';

function planSales(rows) {
  const hi = headerRow(rows, [/customer|company|account|ship.?to|sold.?to|bill.?to/, /inv|gp|gross|gal|desc|item|qty|quantity/]);
  if (hi < 0) return null;
  const head = rows[hi].map(x => cellText(x).toLowerCase());
  const ix = {}; for (const k in SALES_COLS) ix[k] = head.findIndex(SALES_COLS[k]);
  if (ix.cust < 0 && ix.acct < 0) return null;
  if (Object.values(ix).filter(i => i >= 0).length < 4) return null;
  if (ix.inv < 0 && ix.gp < 0) return null;
  if (ix.date < 0 && ix.desc < 0 && ix.item < 0) return null;
  const accts = new Map(), months = {};
  let lines = 0, gal = 0, gp = 0;
  for (const r of rows.slice(hi + 1)) {
    const g = k => ix[k] >= 0 ? r[ix[k]] : '';
    const no = cellText(g('acct')).replace(/\.0$/, ''), cust = cellText(g('cust')), type = cellText(g('type'));
    if (!no && !cust) continue;
    if ([no, cust, type].some(x => /\btotal\b/i.test(x))) continue;
    const desc = cellText(g('desc')), date = dateOf(g('date'));
    const L = { inv: cellText(g('inv')).replace(/\.0$/, ''), date, item: cellText(g('item')), desc, qty: numOf(g('qty')), uom: cellText(g('uom')), gal: numOf(g('gal')), gp: numOf(g('gp')), type };
    if (ix.gal < 0 && /^gal/i.test(L.uom)) L.gal = L.qty;
    L.prod = productOf(desc || (L.gal ? 'diesel' : ''));
    L.em = isEm(type, desc); L.seg = segOf(type);
    const key = no || nameKey(cust);
    if (!accts.has(key)) accts.set(key, { no, name: cust, lines: [] });
    const A = accts.get(key); if (!A.name) A.name = cust;
    A.lines.push(L); lines++; gal += L.gal; gp += L.gp;
    if (date) months[date.slice(0, 7)] = (months[date.slice(0, 7)] || 0) + 1;
  }
  if (!lines) return null;
  const period = Object.entries(months).sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] || today().slice(0, 7);
  return { accts, lines, gal, gp, period };
}
function mergePlans(plans) {
  const m = plans[0];
  for (const p of plans.slice(1)) { for (const [k, a] of p.accts) { if (m.accts.has(k)) m.accts.get(k).lines.push(...a.lines); else m.accts.set(k, a); } m.lines += p.lines; m.gal += p.gal; m.gp += p.gp; }
  return m;
}
function showPlan(p, fname) {
  const accts = [...p.accts.values()];
  const exist = accts.filter(a => findAcct(a.no, a.name)).length;
  const invs = new Set(accts.flatMap(a => a.lines.map(l => a.no + '|' + (l.inv || l.date)))).size;
  const segs = { New: 0, Base: 0 }; accts.forEach(a => { const s = a.lines.find(l => l.seg)?.seg; if (s) segs[s]++; });
  $('impPrev').innerHTML = `<div class="ph2">${ico('file-spreadsheet')}<div><b>${esc(fname)}</b><small>Sales lines, one row per invoice item</small></div></div>
    <dl class="pv">
      <div><dt>Accounts</dt><dd class="num">${accts.length}</dd><small>${accts.length - exist} new, ${exist} already here</small></div>
      <div><dt>Orders</dt><dd class="num">${invs}</dd><small>${p.lines} invoice lines</small></div>
      <div><dt>Gallons</dt><dd class="num">${fmt(p.gal)}</dd><small>${segs.New ? segs.New + ' new, ' + segs.Base + ' base' : 'All products'}</small></div>
      <div><dt>Gross profit</dt><dd class="num">${money2(p.gp)}</dd><small>&nbsp;</small></div>
    </dl>
    <label class="field"><span>Count these sales toward</span><input class="inp" type="month" id="impMonth" value="${p.period}"></label>
    <p class="sec" style="margin:0">Fills in account numbers, names, products, commission class, average gallons per month and an order for each invoice in the account's history. Importing the same month again replaces it.</p>`;
  $('impPrev').hidden = false; $('impPaste').hidden = true;
  $('impGo').textContent = `Import ${accts.length} account${accts.length === 1 ? '' : 's'}`;
  paintIcons($('impPrev'));
}
function applySales(p, period) {
  if (!/^\d{4}-\d\d$/.test(period)) throw new Error('Pick the month these sales count toward');
  let made = 0, upd = 0, orders = 0; const now = Date.now();
  for (const A of p.accts.values()) {
    const id0 = findAcct(A.no, A.name), id = id0 || newId();
    let c = id0 ? { ...contacts.get(id0) } : { company: tidyName(A.name) || 'Account ' + A.no, stage: 'Active', products: [], people: [], tags: [], acts: [], created: now + made, stageAt: now };
    const L = A.lines, first = L.map(l => l.date).filter(Boolean).sort()[0] || '';
    if (A.no && !c.acctNo) c.acctNo = A.no;
    const seg = L.find(l => l.seg)?.seg; if (seg) c.seg = seg;
    if (first && (c.since ? first < c.since : c.seg === 'New')) c.since = first;
    const b = { seg: c.seg || '', gal: 0, fuel: 0, def: 0, lub: 0, em: 0, emGp: 0, gp: 0, lines: L.length };
    for (const l of L) {
      if (l.em) { b.em += l.gal; b.emGp += l.gp; } else b.gp += l.gp;
      if (isFuel(l.prod)) { b.gal += l.gal; if (l.prod === 'DEF') b.def += l.gal; else b.fuel += l.gal; } else if (l.prod) b.lub += l.gal;
    }
    for (const k of ['gal', 'fuel', 'def', 'lub', 'em', 'emGp', 'gp']) b[k] = Math.round(b[k] * 100) / 100;
    c.sales = { ...(c.sales || {}), [period]: b };
    c.products = [...new Set([...(c.products || []), ...L.map(l => l.prod).filter(Boolean)])].sort((x, y) => PRODUCTS.indexOf(x) - PRODUCTS.indexOf(y));
    const grp = new Map();
    for (const l of L) { const k = (l.inv || 'n') + '|' + l.date; if (!grp.has(k)) grp.set(k, []); grp.get(k).push(l); }
    const ids = new Set(), acts = [];
    for (const [k, ls] of grp) {
      const aid = 'inv-' + k.replace(/[^\w-]/g, '_');
      ids.add(aid);
      const byP = {}; ls.forEach(l => { if (l.prod) byP[l.prod] = (byP[l.prod] || 0) + l.gal; });
      const main = Object.entries(byP).sort((x, y) => y[1] - x[1])[0]?.[0] || '';
      const gp = Math.round(ls.reduce((t, l) => t + l.gp, 0) * 100) / 100, g = Math.round(ls.reduce((t, l) => t + l.gal, 0) * 10) / 10;
      const items = ls.map(l => (l.desc || l.prod || 'Item').replace(/[,.\s]+$/, '') + (l.qty ? ' × ' + fmt2(l.qty) + (l.uom ? ' ' + l.uom.toLowerCase() : '') : '')).join('; ');
      const cg = {}, cn = {}; ls.forEach(l => { const k = pcat(l.prod); if (k) { cg[k] = Math.round(((cg[k] || 0) + l.gal) * 10) / 10; cn[k] = (cn[k] || 0) + 1; } });
      acts.push({ cg, cn, id: aid, type: 'Order', date: ls[0].date || period + '-01', text: (ls[0].inv ? 'Invoice ' + ls[0].inv + ' · ' : '') + items, prod: main, gal: g || '', gp, inv: ls[0].inv || '', src: 'sheet', at: now });
    }
    orders += acts.length;
    c.acts = [...(c.acts || []).filter(a => !ids.has(a.id)), ...acts];
    const ms = Object.values(c.sales).filter(x => x.gal > 0);
    if (ms.length && (!c.gallons || c.galAuto)) { c.gallons = Math.round(ms.reduce((t, x) => t + x.gal, 0) / ms.length); c.galAuto = true; }
    c.updated = now;
    if (c.stage !== 'Active') { c = withStage(c, 'Active', 'from sales sheet'); if (c.seg === 'Base') delete c.wonAt; }
    if (!id0 && c.seg === 'New' && first) c.wonAt = parse(first).getTime();
    delete c.id; save(id, c); id0 ? upd++ : made++;
  }
  const lost = autoLose();
  return `Imported ${period ? ymName(period) + ': ' : ''}${made} new account${made === 1 ? '' : 's'}, ${upd} updated, ${orders} order${orders === 1 ? '' : 's'}${lost ? `. ${lost} moved to Lost, no orders in ${LOSE_DAYS} days` : ''}`;
}
const baseOn = since => { const d = parse(since); d.setFullYear(d.getFullYear() + 1); return ymd(d); };
const fmt2 = n => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });

/* ---------- commissions ---------- */
const RATE_DEF = { newEm: 1, baseEm: 0.5, newFuel: 0.3, baseFuel: 0.1 };
// Rates sync through settings/rates. localStorage keeps a copy so they show before the first sync.
// The demo has its own copy, so trying it out never changes the real rates.
const ratesKey = () => be?.demo ? 'crm.demo.rates' : 'crm.rates';
const getRates = () => { try { return { ...RATE_DEF, ...JSON.parse(localStorage.getItem(ratesKey()) || '{}') }; } catch { return { ...RATE_DEF }; } };
const keepRates = r => { try { localStorage.setItem(ratesKey(), JSON.stringify(r)); } catch { } };
function applyRates(saved, cache) {
  const keys = Object.keys(RATE_DEF), mine = getRates(), r = { ...mine };
  keys.forEach(k => { if (Number.isFinite(saved[k])) r[k] = saved[k]; });
  if (keys.some(k => r[k] !== mine[k])) { keepRates(r); renderAll(); toast('Commission rates updated from your other device'); }
  // Rates changed on this device before syncing existed: send up the ones no device has saved yet
  if (!cache) {
    const up = Object.fromEntries(keys.filter(k => !(k in saved) && r[k] !== RATE_DEF[k]).map(k => [k, r[k]]));
    if (Object.keys(up).length) be.merge('settings', 'rates', up).catch(fail);
  }
}
const getBonus = () => { try { return JSON.parse(localStorage.getItem('crm.bonus') || '{}'); } catch { return {}; } };
let commMonth = '', custMode = 'gp';
function commFor(all, ym) {
  const R = getRates(), bonus = 0;
  const rows = all.map(c => ({ c, s: c.sales?.[ym] })).filter(x => x.s);
  const t = { newEm: 0, baseEm: 0, newFuel: 0, baseFuel: 0 };
  rows.forEach(({ c, s }) => { const seg = (s.seg || c.seg) === 'New' ? 'new' : 'base'; t[seg + 'Em'] += s.em; t[seg + 'Fuel'] += s.gp; });
  const total = Object.keys(t).reduce((x, k) => x + Math.round(t[k] * R[k] * 100) / 100, 0) + bonus;
  return { R, bonus, rows, t, total };
}
function renderMonths(all, months) {
  $('monthsPanel').hidden = false;
  $('monthsTable').innerHTML = `<thead><tr><th>Month</th><th class="r">Customers</th><th class="r b">Fuel and DEF gal</th><th class="r b">Lube gal</th><th class="r">GP</th><th class="r">Commission</th></tr></thead><tbody>${months.map(m => {
    const { rows, total } = commFor(all, m), sm = k => rows.reduce((x, r) => x + (r.s[k] || 0), 0);
    const nw = rows.filter(r => (r.s.seg || r.c.seg) === 'New').length;
    return `<tr><td>${ymName(m)}</td><td class="r num">${rows.length}<span class="sub">${nw} new, ${rows.length - nw} base</span></td><td class="r num b">${fmt(sm('gal'))}</td><td class="r num b">${fmt(sm('lub'))}</td><td class="r num">${money(sm('gp') + sm('emGp'))}</td><td class="r num">${money2(total)}</td></tr>`;
  }).join('')}</tbody>`;
}
function renderCust(all, months) {
  const ms = months.slice(0, 6).reverse(), last = ms[ms.length - 1], prev = ms[ms.length - 2];
  const v = s => !s ? null : custMode === 'gp' ? s.gp + s.emGp : s.gal + s.lub;
  const rows = all.filter(c => ms.some(m => c.sales?.[m])).map(c => ({ c, vals: ms.map(m => v(c.sales?.[m])) }))
    .sort((a, b) => (b.vals[ms.length - 1] ?? -1e9) - (a.vals[ms.length - 1] ?? -1e9) || label(a.c).localeCompare(label(b.c)));
  const flag = ({ c, vals }) => {
    const L = vals[ms.length - 1], P = vals[ms.length - 2], before = vals.slice(0, -1).filter(x => x != null);
    const out = [];
    if (L == null && P != null) out.push(['red', 'Stopped buying']);
    else if (L != null && !before.length && ms.length > 1) out.push(['grn', 'New']);
    else if (L != null && before.length) { const avg = before.reduce((x, y) => x + y, 0) / before.length; if (avg > 0 && L < avg * 0.6) out.push(['amb', 'Down ' + Math.round((1 - L / avg) * 100) + '%']); }
    if (c.seg === 'New' && c.since) { const b = baseOn(c.since); if (b.slice(0, 7) <= ymAdd(last, 3)) out.push(['amb', (b.slice(0, 7) <= last ? 'Now Base' : 'Base ' + nice(b))]); }
    return out.map(([k, t]) => `<span class="flag ${k}">${t}</span>`).join('');
  };
  const stopped = rows.filter(r => r.vals[ms.length - 1] == null && r.vals[ms.length - 2] != null).length;
  $('custPanel').hidden = false;
  $('custSub').textContent = `${rows.length} customers over ${ms.length} month${ms.length === 1 ? '' : 's'}${prev && stopped ? ` · ${stopped} bought in ${ymName(prev)} but not ${ymName(last)}` : ''}`;
  $('custTable').innerHTML = `<thead><tr><th>Customer</th>${ms.map((m, i) => `<th class="r ${i < ms.length - 2 ? 'old' : ''}">${ymName(m)}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map(r => `<tr><td><a href="#deal-${esc(r.c.id)}">${esc(label(r.c))}</a><span class="sub">${esc([r.c.acctNo && '#' + r.c.acctNo, r.c.seg].filter(Boolean).join(' · '))}</span></td>${r.vals.map((x, i) => `<td class="r num ${x == null ? 'mut' : ''} ${i < ms.length - 2 ? 'old' : ''}">${x == null ? '–' : custMode === 'gp' ? money(x) : fmt(x)}</td>`).join('')}<td>${flag(r)}</td></tr>`).join('')}</tbody>`;
}
const ymAdd = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
document.addEventListener('click', e => { const b = e.target.closest('[data-cm]'); if (!b) return; custMode = b.dataset.cm; document.querySelectorAll('[data-cm]').forEach(x => x.setAttribute('aria-pressed', x === b)); renderCust(list(), [...new Set(list().flatMap(c => Object.keys(c.sales || {})))].sort().reverse()); });
function renderComm(all) {
  const months = [...new Set(all.flatMap(c => Object.keys(c.sales || {})))].sort().reverse();
  if (!months.length) {
    $('commMonth').hidden = true; $('commSub').textContent = 'From the sales sheets you import';
    $('commBody').innerHTML = `<div class="none">Import a monthly sales sheet from Data, Import to see commissions here. It reads Excel files with columns like Acct#, Customer, Type, Inv#, Inv Date, Description, Ttl Gals and GP$.</div>`;
    $('topList').innerHTML = '<li class="none">Nothing imported yet</li>'; $('monthsPanel').hidden = $('custPanel').hidden = true; return;
  }
  if (!months.includes(commMonth)) commMonth = months[0];
  $('commMonth').hidden = false;
  $('commMonth').innerHTML = months.map(m => `<option value="${m}" ${m === commMonth ? 'selected' : ''}>${ymName(m)}</option>`).join('');
  const { R, bonus, rows, t, total } = commFor(all, commMonth);
  const L = [['newEm', 'New EM', 'Under 1 year, gallons', 'gal'], ['baseEm', 'Base EM', 'Over 1 year, gallons', 'gal'], ['newFuel', 'New fuel, DEF, ANC', 'Under 1 year, GP $', '$'], ['baseFuel', 'Base fuel, DEF, ANC', 'Over 1 year, GP $', '$']];
  const earned = k => Math.round(t[k] * R[k] * 100) / 100;
  $('commSub').textContent = `${rows.length} account${rows.length === 1 ? '' : 's'} with sales in ${ymName(commMonth)}`;
  $('commBody').innerHTML = `<div class="tw"><table class="comm"><thead><tr><th>Program</th><th class="r b">Basis</th><th class="r">Rate</th><th class="r">Earned</th></tr></thead><tbody>
    ${L.map(([k, n, sub, u]) => `<tr><td>${n}<span class="sub">${sub}</span><span class="sub mb num">${u === '$' ? money2(t[k]) + ' GP' : fmt2(t[k]) + ' gal'}</span></td><td class="r num b">${u === '$' ? money2(t[k]) : fmt2(t[k])}</td><td class="r"><input class="inp num rate" data-rate="${k}" type="number" step="0.01" min="0" value="${R[k]}" aria-label="${n} rate"></td><td class="r num">${money2(earned(k))}</td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="2">Total commission</td><td class="b"></td><td class="r num" id="commTotal">${money2(total)}</td></tr></tfoot></table></div>`;
  const top = rows.map(({ c, s }) => ({ c, gp: s.gp + s.emGp, gal: s.gal + s.lub })).sort((a, b) => b.gp - a.gp).slice(0, 8);
  const mx = Math.max(1, ...top.map(x => Math.abs(x.gp)));
  $('topSub').textContent = 'Gross profit in ' + ymName(commMonth);
  renderMonths(all, months); renderCust(all, months);
  $('topList').innerHTML = top.map(x => `<li><div class="t"><a href="#deal-${esc(x.c.id)}">${esc(label(x.c))}</a><span class="num">${money(x.gp)}</span></div><div class="gauge"><i style="width:${Math.max(0, x.gp) / mx * 100}%"></i></div><small>${fmt(x.gal)} gal · ${esc((x.c.sales[commMonth].seg || x.c.seg || '').replace('New', 'New account').replace('Base', 'Base account'))}</small></li>`).join('');
}
$('commMonth').addEventListener('change', e => { commMonth = e.target.value; renderComm(list()); });
$('commBody').addEventListener('change', e => {
  const k = e.target.dataset.rate;
  if (k) { const r = getRates(); r[k] = Math.max(0, +e.target.value || 0); keepRates(r); be.merge('settings', 'rates', { [k]: r[k] }).catch(fail); }
  else if (e.target.id === 'bonusIn') { const b = getBonus(); b[commMonth] = +e.target.value || 0; localStorage.setItem('crm.bonus', JSON.stringify(b)); }
  else return;
  renderComm(list());
});
function renderSales(c) {
  const m = Object.entries(c.sales || {}).sort((a, b) => b[0].localeCompare(a[0]));
  $('salesPanel').hidden = !m.length; if (!m.length) return;
  $('salesSince').textContent = [c.acctNo && '#' + c.acctNo, c.since && 'First invoice ' + nice(c.since)].filter(Boolean).join(' · ');
  $('salesRows').innerHTML = m.map(([ym, s]) => `<tr><td>${ymName(ym)}${s.seg ? `<span class="sub">${esc(s.seg)}</span>` : ''}</td><td class="r num">${fmt(s.gal)}</td><td class="r num">${fmt(s.lub)}</td><td class="r num">${money2(s.gp + s.emGp)}</td></tr>`).join('');
}

/* ---------- more menu (phones) ---------- */
function openMore() {
  let s = $('moreShade');
  if (!s) {
    s = document.createElement('div'); s.className = 'shade'; s.id = 'moreShade';
    s.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="More"><div class="mh"><h2>More</h2><button type="button" class="btn ghost sm" data-close aria-label="Close">${ico('x')}</button></div><div class="mb" id="moreBody"></div></div>`;
    document.body.append(s);
    s.addEventListener('click', e => {
      if (e.target === s || e.target.closest('[data-close]')) return closeShade('moreShade');
      const b = e.target.closest('[data-proxy]'); if (b) { closeShade('moreShade'); $(b.dataset.proxy).click(); }
    });
  }
  const sy = $('sync');
  $('moreBody').innerHTML = `<div class="${sy.className}" style="font-size:13px">${sy.innerHTML}</div><div class="sec" style="font-size:13px">Signed in as ${esc(user?.email || '')}</div>` +
    [['impBtn', 'upload', 'Import'], ['backupBtn', 'download', 'Download backup'], ['csvBtn', 'file', 'Download CSV'], ...(!$('installBtn').hidden ? [['installBtn', 'smartphone', 'Install app']] : []), ['outBtn', 'log-out', 'Sign out']]
      .map(([id, ic, l]) => `<button class="btn" style="justify-content:flex-start;height:44px" data-proxy="${id}">${ico(ic)}${l}</button>`).join('');
  openShade('moreShade');
}
$('outBtn').addEventListener('click', e => { e.preventDefault(); signOut(); });

/* ---------- install ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('installBtn').hidden = false; });
addEventListener('appinstalled', () => { $('installBtn').hidden = true; installEvt = null; toast('Installed. Open it from your home screen or apps'); });
$('installBtn').addEventListener('click', async e => { e.preventDefault(); if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('installBtn').hidden = true; });
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('App updated. It will refresh next time you open it'); });
    });
  }).catch(() => { });
}

/* ---------- effects ---------- */
let landedId = null;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function countTo(el, n) {
  const from = el._v ?? 0; el._v = n;
  if (reduced() || from === n) { el.textContent = fmt(n); return; }
  const t0 = performance.now(), d = 700;
  const step = t => { const k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (n - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  if (from) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
}
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('.btn,.chip,.nav a'); if (!b || reduced()) return;
  const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height), sp = document.createElement('span');
  sp.className = 'ripple'; sp.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
  if (getComputedStyle(b).position === 'static') b.style.position = 'relative'; b.style.overflow = 'hidden';
  b.append(sp); setTimeout(() => sp.remove(), 600);
});
function confetti() {
  if (reduced()) return;
  const cs = getComputedStyle(document.documentElement), cols = [cs.getPropertyValue('--brand').trim() || '#1d5c9e', cs.getPropertyValue('--brand2').trim() || '#7cb94a', '#ffffff', '#16a34a'];
  const cv = document.createElement('canvas'); cv.id = 'confetti'; document.body.append(cv);
  const dpr = devicePixelRatio || 1; cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; const x = cv.getContext('2d'); x.scale(dpr, dpr);
  const P = Array.from({ length: 140 }, () => ({ x: innerWidth / 2, y: innerHeight * .35, vx: (Math.random() - .5) * 14, vy: -Math.random() * 13 - 4, r: Math.random() * Math.PI, vr: (Math.random() - .5) * .4, w: 6 + Math.random() * 6, h: 4 + Math.random() * 4, c: cols[Math.floor(Math.random() * cols.length)] }));
  const t0 = performance.now();
  (function f(t) {
    const k = (t - t0) / 1800; x.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of P) { p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.globalAlpha = Math.max(0, 1 - k); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); }
    if (k < 1) requestAnimationFrame(f); else cv.remove();
  })(t0);
}

/* ---------- start ---------- */
(async () => {
  const demo = new URLSearchParams(location.search).has('demo');
  if (!window.__testBackend && !firebaseConfig?.apiKey && !demo) {
    $('loading').hidden = true; $('setup').hidden = false;
    $('demoBtn').onclick = () => { $('setup').hidden = true; startDemo(); };
    return;
  }
  if (demo && !window.__testBackend) return startDemo();
  try {
    be = window.__testBackend || await (await import('./backend.js')).makeBackend(firebaseConfig);
  } catch (e) {
    console.error(e); $('loadMsg').textContent = 'Could not load the app. Check your connection and try again.'; return;
  }
  setSync();
  be.onAuth(onUser);
})();
async function startDemo() {
  be = (await import('./demo.js')).makeDemo();
  $('widgetLink').href = 'widget.html?demo';
  $('outBtn').lastChild.textContent = 'Reset demo';
  setSync(); be.onAuth(u => { onUser(u); note('Demo with sample accounts. Changes save only on this device.'); });
}
