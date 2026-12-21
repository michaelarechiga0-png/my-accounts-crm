// Small .xlsx reader: unzips with the browser's DecompressionStream and returns
// every sheet as rows of plain values. Dates come back as 'YYYY-MM-DD' strings.

const td = new TextDecoder();

async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That file is not a spreadsheet Excel can save (.xlsx)');
  const n = v.getUint16(e + 10, true);
  let p = v.getUint32(e + 16, true);
  const out = {};
  for (let i = 0; i < n; i++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    const off = v.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (!/\.xml$|\.rels$/.test(name)) continue;
    const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
    const raw = u8.subarray(start, start + size);
    out[name] = method === 0 ? raw : method === 8 ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : null;
  }
  return out;
}

const xml = b => new DOMParser().parseFromString(td.decode(b), 'application/xml');
const kids = (el, tag) => [...el.getElementsByTagName(tag)];
const colNum = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
const serial = n => { const d = new Date(Math.round((n - 25569) * 864e5)); return d.toISOString().slice(0, 10); };

export async function readXlsx(file) {
  if (!('DecompressionStream' in window)) throw new Error('This browser cannot open Excel files. Save the sheet as CSV and import that');
  const z = await unzip(await file.arrayBuffer());
  const strings = z['xl/sharedStrings.xml'] ? kids(xml(z['xl/sharedStrings.xml']), 'si').map(si => kids(si, 't').map(t => t.textContent).join('')) : [];
  const dateStyle = [];
  if (z['xl/styles.xml']) {
    const st = xml(z['xl/styles.xml']), custom = {};
    kids(st, 'numFmt').forEach(f => custom[f.getAttribute('numFmtId')] = f.getAttribute('formatCode'));
    const xfs = st.getElementsByTagName('cellXfs')[0];
    if (xfs) kids(xfs, 'xf').forEach((x, i) => {
      const id = +x.getAttribute('numFmtId'), code = (custom[id] || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
      dateStyle[i] = DATE_IDS.has(id) || (id >= 164 && /[dy]|m{3}/i.test(code) && !/[#0]/.test(code));
    });
  }
  const wb = xml(z['xl/workbook.xml']), rels = {};
  kids(xml(z['xl/_rels/workbook.xml.rels']), 'Relationship').forEach(r => rels[r.getAttribute('Id')] = r.getAttribute('Target'));
  return kids(wb, 'sheet').map(s => {
    let t = rels[s.getAttribute('r:id')] || '';
    t = t.startsWith('/') ? t.slice(1) : 'xl/' + t;
    const rows = [];
    if (z[t]) kids(xml(z[t]), 'row').forEach(r => {
      const row = [];
      kids(r, 'c').forEach((c, i) => {
        const ty = c.getAttribute('t'), vv = c.getElementsByTagName('v')[0]?.textContent;
        let val = '';
        if (ty === 's') val = strings[+vv] ?? '';
        else if (ty === 'inlineStr') val = kids(c, 't').map(x => x.textContent).join('');
        else if (ty === 'b') val = vv === '1';
        else if (ty === 'str' || ty === 'e') val = vv ?? '';
        else if (vv != null && vv !== '') { val = +vv; if (dateStyle[+c.getAttribute('s')] && val > 0) val = serial(val); }
        const ref = c.getAttribute('r');
        row[ref ? colNum(ref) : i] = val;
      });
      rows[(+r.getAttribute('r') || rows.length + 1) - 1] = row;
    });
    return { name: s.getAttribute('name'), rows: Array.from(rows, r => Array.from(r || [], x => x ?? '')) };
  });
}
