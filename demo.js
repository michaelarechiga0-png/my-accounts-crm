// Demo mode: sample data kept in this browser only. Used when Firebase isn't set up yet.
const KEY = 'crm.demo.v1';
const pad = n => String(n).padStart(2, '0');
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const ago = n => Date.now() - n * 864e5;
let k = 0; const id = () => 'd' + (++k).toString(36) + Math.random().toString(36).slice(2, 6);
const act = (type, d, text, extra = {}) => ({ id: id(), type, date: day(d), text, at: ago(-d), ...extra });

function sample() {
  const A = [
    ['Foothill Excavation', 'Dale Ruiz', 'Fleet manager', 'Quoted', 6500, 0.38, ['Diesel', 'DEF'], 2, 'Call', 'Confirm DEF tote pricing', 'Another distributor', 40, [act('Site visit', -9, 'Walked the yard. Two 1,000 gal ASTs, DEF in jugs from the parts store.'), act('Quote', -3, 'Bulk diesel plus DEF totes, bi-weekly', { prod: 'DEF', gal: 330, price: 3.1 })]],
    ['Ridgeline Ready Mix', 'Ana Wu', 'Operations', 'Negotiating', 22000, 0.31, ['Diesel', 'DEF', 'Hydraulic oil'], -1, 'Call', 'Counter on transport pricing', 'Regional jobber', 75, [act('Quote', -6, 'Transport loads, 3 per month', { prod: 'Diesel', gal: 7500, price: 3.42 }), act('Call', -2, 'Wants 2 cents off. Checking with dispatch.')]],
    ['Riverbend Paving', 'Jim Kerr', 'Shop foreman', 'Site visit', 3800, 0.4, ['Diesel', 'Grease'], 5, 'Site visit', 'Measure tank pad', '', 0, [act('Call', -4, 'Interested in wet hosing on weekends')]],
    ['Meadowbrook Ag Co-op', 'Maria Lopez', 'Manager', 'Active', 12000, 0.34, ['Dyed diesel', 'Motor oil', 'Grease'], 12, 'Call', 'Spring planting volumes', '', 0, [act('Order', -20, 'Dyed diesel tank wagon', { prod: 'Dyed diesel', gal: 2800 }), act('Order', -6, 'Dyed diesel tank wagon', { prod: 'Dyed diesel', gal: 3100 })], 30],
    ['Summit Charter Lines', 'Tom Hale', 'Fleet director', 'Prospect', 9000, 0, ['Diesel', 'DEF'], 1, 'Call', 'Intro call', 'Cardlock network', 120, []],
    ['Pine Hollow School District', 'Lee Park', 'Transportation', 'Contacted', 4200, 0, ['Diesel', 'Gasoline'], -3, 'Email', 'Send bid calendar', 'State contract', 200, [act('Email', -10, 'Sent capabilities sheet')]],
    ['Crestline Hauling', 'Sam Ortiz', 'Owner', 'Active', 18000, 0.29, ['Diesel', 'DEF', 'Motor oil'], 0, 'Tank check', 'Check DEF tank level', '', 0, [act('Order', -14, 'Transport load', { prod: 'Diesel', gal: 7800 }), act('Delivery issue', -8, 'Driver had gate code wrong. Updated notes.')], 80],
    ['Green Lawn Landscaping', 'Kim Tran', 'Owner', 'Prospect', 1500, 0, ['Gasoline', 'Other lubes'], 9, 'Site visit', 'Drop by shop', '', 0, []],
    ['Harborview Terminal Services', 'Ray Grant', 'Purchasing', 'Lost', 15000, 0, ['Diesel'], 0, '', '', 'Major supplier', 0, [act('Stage', -30, 'Moved to Lost · Price')]],
  ];
  const accounts = {};
  A.forEach(([company, name, title, stage, gallons, ppg, products, f, nt, nx, supplier, renew, acts, won], i) => {
    const wk = [];
    for (let w = 1; w < 12; w++) if ((i + w) % 3 === 0) wk.push(act(['Call', 'Email', 'Site visit'][w % 3], -w * 7 - (i % 4), 'Check-in'));
    accounts[id()] = { company, name, title, stage, gallons, ppg: ppg || '', products, phone: '253-555-01' + pad(10 + i), email: '', addr: '', supplier, renew: renew ? day(renew) : '', follow: stage === 'Lost' ? '' : day(f), nextType: nt, next: nx, people: [], tags: [], notes: '', acts: [...wk, ...acts], created: ago(60 - i), updated: ago(i), stageAt: ago(10), ...(won ? { wonAt: ago(won) } : {}) };
  });
  // a few months of imported sales on the won accounts, so Reports shows commissions
  const ym = n => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
  Object.values(accounts).filter(c => c.stage === 'Active').forEach((c, i) => {
    c.acctNo = String(310420 + i * 117); c.seg = i ? 'Base' : 'New'; c.since = day(i ? -900 : -150);
    c.sales = {};
    for (let m = 1; m <= 3; m++) { const g = c.gallons * (0.85 + ((m + i) % 3) * 0.1); c.sales[ym(m)] = { seg: c.seg, gal: Math.round(g), lub: 55 * m, em: 55 * m + 12, emGp: 0, gp: Math.round(g * (i ? 0.11 : 0.19) * 100) / 100, lines: 6 + m }; }
  });
  const notes = {
    [id()]: { title: 'January rack change', body: 'Diesel up about 6 cents at the rack. Call active accounts before the 5th.', pinned: true, acct: '', updated: ago(1), created: ago(1) },
    [id()]: { title: 'Territory idea', body: 'Lots of new warehouses going up off the valley highway. Ask about backup generators.', acct: '', updated: ago(4), created: ago(4) },
  };
  return { accounts, notes, files: {} };
}

export function makeDemo() {
  let st; try { st = JSON.parse(localStorage.getItem(KEY)); } catch { }
  if (!st) st = sample();
  st.settings ||= {};
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { } };
  persist();
  const W = { accounts: [], notes: [], settings: [] }, FW = [];
  const emit = c => {
    if (c === 'files') return FW.forEach(([a, cb]) => cb(Object.entries(st.files).filter(([, f]) => f.acct === a).map(([i, f]) => ({ id: i, ...f }))));
    W[c].forEach(cb => cb(Object.entries(st[c]), false, false));
  };
  let authCb;
  return {
    demo: true,
    onAuth: cb => { authCb = cb; setTimeout(() => cb({ email: 'Demo, sample data' }), 0); },
    signIn: async () => { }, signUp: async () => { }, google: async () => { }, reset: async () => { },
    signOut: async () => { localStorage.removeItem(KEY); localStorage.removeItem('crm.demo.rates'); st = sample(); persist(); location.reload(); },
    watch: (c, cb) => { W[c].push(cb); setTimeout(() => cb(Object.entries(st[c]), false, false), 0); return () => { W[c] = W[c].filter(x => x !== cb); }; },
    set: async (c, i, d) => { st[c][i] = JSON.parse(JSON.stringify(d)); persist(); setTimeout(() => emit(c), 0); },
    merge: async (c, i, d) => { st[c][i] = { ...st[c][i], ...d }; persist(); setTimeout(() => emit(c), 0); },
    del: async (c, i) => { delete st[c][i]; persist(); setTimeout(() => emit(c), 0); },
    watchFiles: (a, cb) => { const e = [a, cb]; FW.push(e); setTimeout(() => emit('files'), 0); return () => { const i = FW.indexOf(e); if (i >= 0) FW.splice(i, 1); }; },
    fileIds: async a => Object.entries(st.files).filter(([, f]) => f.acct === a).map(([i]) => i),
  };
}
