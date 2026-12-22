// Desktop widget: total gallons sold per month, from the imported sales sheets.
// Same sign-in and database as the app, so it updates by itself after an import.
import { firebaseConfig } from './firebase-config.js';

const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('en-US');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ymName = m => MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4);
const ymShort = m => MON[+m.slice(5) - 1].slice(0, 1);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SHOW = 12; // months on the chart
let months = [], pick = null;

// Open at widget size the first time, after that Windows remembers whatever size you leave it
if (matchMedia('(display-mode: standalone)').matches && !localStorage.getItem('crm.widget.sized')) {
  try { window.resizeTo(340, 380); } catch { }
  localStorage.setItem('crm.widget.sized', '1');
}

function total(accounts) {
  const T = {};
  for (const [, c] of accounts) for (const [m, s] of Object.entries(c.sales || {})) {
    if (!/^\d{4}-\d{2}$/.test(m) || !s) continue;
    const t = T[m] ||= { fuel: 0, lub: 0, n: 0 };
    t.fuel += +s.gal || 0; t.lub += +s.lub || 0; t.n++;
  }
  return Object.keys(T).sort().map(m => ({ m, ...T[m], all: T[m].fuel + T[m].lub }));
}
// fill months with no sheet as gaps, so the chart keeps a steady time scale
function lastN(list, n) {
  if (!list.length) return [];
  const by = Object.fromEntries(list.map(x => [x.m, x])), out = [];
  let [y, mo] = list[list.length - 1].m.split('-').map(Number);
  for (let i = 0; i < n; i++) {
    const m = y + '-' + String(mo).padStart(2, '0');
    out.unshift(by[m] || { m, fuel: 0, lub: 0, n: 0, all: 0, none: true });
    if (--mo < 1) { mo = 12; y--; }
  }
  while (out.length > 1 && out[0].none) out.shift();
  return out;
}

function render() {
  const main = $('main');
  if (!months.length) { main.className = 'msg'; main.innerHTML = `<div>No sales imported yet.<br>Import a commission sheet in the app and your gallons show up here.</div><div><a class="btn" href="./#reports" target="_blank" rel="noopener">Open app</a></div>`; return; }
  const list = lastN(months, SHOW);
  const sel = list.find(x => x.m === pick && !x.none) || [...list].reverse().find(x => !x.none);
  const i = list.indexOf(sel), prev = list.slice(0, i).reverse().find(x => !x.none);
  const max = Math.max(...list.map(x => x.all), 1);
  let chg = '';
  if (prev && prev.all) {
    const d = sel.all - prev.all, p = Math.round(d / prev.all * 100);
    chg = d === 0 ? `Same as ${ymName(prev.m)}` : `<b class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d))} gal (${d > 0 ? '+' : '−'}${Math.abs(p)}%)</b> vs ${ymName(prev.m)}`;
  } else chg = 'First month on record';
  main.className = ''; main.style.cssText = 'flex:1;display:flex;flex-direction:column;min-height:0';
  main.innerHTML = `
    <div class="hero"><span class="v num">${fmt(sel.all)}</span><span class="u">gal · ${ymName(sel.m)}</span></div>
    <div class="chg">${chg}</div>
    <div class="split">Fuel/DEF <span class="num">${fmt(sel.fuel)}</span> · Lubes <span class="num">${fmt(sel.lub)}</span> · ${sel.n} customer${sel.n === 1 ? '' : 's'}</div>
    <div class="plot" id="plot"><div class="bars" role="list">${list.map(x => `<button class="col ${x === sel ? 'on' : ''} ${x.none ? 'none' : ''}" data-m="${x.m}" role="listitem" aria-label="${ymName(x.m)}: ${x.none ? 'no sheet imported' : fmt(x.all) + ' gallons'}"><i style="height:${x.none ? 0 : Math.max(x.all / max * 100, 1.5)}%"></i></button>`).join('')}</div><div class="tip" id="tip" hidden></div></div>
    <div class="axis num" aria-hidden="true">${list.map((x, k) => `<span>${k === 0 || x.m.endsWith('-01') ? MON[+x.m.slice(5) - 1] : ymShort(x.m)}</span>`).join('')}</div>
    <table class="sr"><caption>Gallons sold per month</caption><thead><tr><th>Month</th><th>Total</th><th>Fuel and DEF</th><th>Lubes</th></tr></thead><tbody>${list.filter(x => !x.none).map(x => `<tr><td>${ymName(x.m)}</td><td>${fmt(x.all)}</td><td>${fmt(x.fuel)}</td><td>${fmt(x.lub)}</td></tr>`).join('')}</tbody></table>
    <div class="foot"><span>Peak ${fmt(max)} gal</span><span>Click a bar to see that month</span></div>`;
  const plot = $('plot'), tip = $('tip');
  plot.onmousemove = e => {
    const b = e.target.closest('.col'); if (!b) { tip.hidden = true; return; }
    const x = list.find(y => y.m === b.dataset.m), r = plot.getBoundingClientRect(), br = b.getBoundingClientRect(), bar = b.firstChild.getBoundingClientRect();
    tip.innerHTML = x.none ? `${ymName(x.m)}<br>No sheet imported` : `<b>${ymName(x.m)}</b> · <span class="num">${fmt(x.all)}</span> gal<br><span class="num">Fuel and DEF ${fmt(x.fuel)} · Lubes ${fmt(x.lub)}</span>`;
    tip.hidden = false;
    const w = tip.offsetWidth, cx = br.left - r.left + br.width / 2;
    tip.style.left = Math.min(Math.max(cx, w / 2), r.width - w / 2) + 'px';
    tip.style.top = Math.max(bar.top - r.top, tip.offsetHeight + 6) + 'px';
  };
  plot.onmouseleave = () => { tip.hidden = true; };
  plot.onclick = e => { const b = e.target.closest('.col'); if (b && !list.find(y => y.m === b.dataset.m).none) { pick = b.dataset.m; render(); } };
}

function signedOut() {
  months = []; const main = $('main'); main.className = 'msg'; main.style.cssText = '';
  main.innerHTML = `<div>Sign in to the app on this computer first, then this widget shows your gallons.</div><div><a class="btn pri" href="./" target="_blank" rel="noopener">Open the app to sign in</a></div>`;
}

(async () => {
  const demo = new URLSearchParams(location.search).has('demo');
  let be;
  try { be = demo ? (await import('./demo.js')).makeDemo() : await (await import('./backend.js')).makeBackend(firebaseConfig); }
  catch (e) { console.error(e); $('main').textContent = 'Could not load. Check your connection.'; return; }
  let stop = null;
  be.onAuth(u => {
    if (stop) { stop(); stop = null; }
    if (!u) return signedOut();
    stop = be.watch('accounts', docs => { months = total(docs); render(); }, () => { $('main').textContent = 'Could not read your data. Try reopening the widget.'; });
  });
  // refresh the window when it comes back into view (e.g. after the PC wakes)
  document.addEventListener('visibilitychange', () => { if (!document.hidden && months.length) render(); });
})();

// Install button for Edge or Chrome on Windows
let deferred = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('inst').hidden = false; });
$('instBtn').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('inst').hidden = true; };
addEventListener('appinstalled', () => { $('inst').hidden = true; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
