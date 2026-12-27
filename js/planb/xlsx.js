// Makes a small Excel file (.xlsx) in the browser, with no outside library.
//   App.xlsx.build([{ name, cols: [{ title, width }], rows: [[cell, …], …] }]) → Uint8Array
// A cell is text, a number, null, a Date, { f: formula, v: its value now },
// or { ymd: 'YYYY-MM-DD' } for a date without a time.
// Text stays text (course numbers keep their leading zeros). Sheets read right to
// left, with a coloured header row that stays in view and filter buttons.
App.xlsx = (() => {
  const enc = new TextEncoder();
  // Characters XML does not allow are dropped.
  const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = i => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  // Styles: 0 plain, 1 header, 2 date and time, 3 digits kept as text (course numbers), 4 date.
  const styles = `${HEAD}<styleSheet xmlns="${NS}"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF143A66"/></patternFill></fill></fills>
<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="5"><xf applyAlignment="1"><alignment horizontal="right" readingOrder="2" vertical="top" wrapText="1"/></xf>
<xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" readingOrder="2" vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
<xf applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="165" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf></cellXfs></styleSheet>`;

  function cell(v, ref, s) {
    if (v === null || v === undefined || v === '') return '';
    if (v instanceof Date) return `<c r="${ref}" s="2"><v>${(v.getTime() - v.getTimezoneOffset() * 60000) / 86400000 + 25569}</v></c>`;
    if (typeof v === 'number') return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
    if (v.ymd) return `<c r="${ref}" s="4"><v>${Date.parse(v.ymd) / 86400000 + 25569}</v></c>`;
    if (typeof v === 'object') return `<c r="${ref}" s="${s}"><f>${x(v.f)}</f><v>${v.v}</v></c>`;
    return `<c r="${ref}" s="${!s && /^\d+$/.test(v) ? 3 : s}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  }
  const sheet = ({ cols, rows }, first) => `${HEAD}<worksheet xmlns="${NS}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView rightToLeft="1" ${first ? 'tabSelected="1" ' : ''}workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join('')}</cols>
<sheetData>${[cols.map(c => c.title), ...rows].map((r, i) => `<row r="${i + 1}">${r.map((v, j) => cell(v, col(j) + (i + 1), i ? 0 : 1)).join('')}</row>`).join('')}</sheetData>
<autoFilter ref="A1:${col(cols.length - 1)}${rows.length + 1}"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;

  // ---- zip, files stored as they are ----
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {
    const parts = [], list = [];
    let at = 0;
    // [value, bytes] pairs, little-endian
    const bytes = pairs => { const out = []; pairs.forEach(([v, n]) => { for (let i = 0; i < n; i++) out.push(Math.floor(v / 2 ** (8 * i)) & 255); }); return Uint8Array.from(out); };
    const put = (to, b) => { to.push(b); return b.length; };
    for (const [name, text] of files) {
      const n = enc.encode(name), d = enc.encode(text);
      const info = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [0x21, 2], [crc(d), 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
      list.push(bytes([[0x02014b50, 4], [20, 2], ...info, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), n);
      at += put(parts, bytes([[0x04034b50, 4], ...info])) + put(parts, n) + put(parts, d);
    }
    const size = list.reduce((s, b) => s + b.length, 0);
    const all = [...parts, ...list, bytes([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2]])];
    const out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
    let i = 0;
    all.forEach(b => { out.set(b, i); i += b.length; });
    return out;
  }

  function build(sheets) {
    const T = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    const ids = sheets.map((_, i) => i + 1);
    return zip([
      ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}.styles+xml"/>${ids.map(n => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${T}.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${HEAD}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${sheets.map((s, i) =>
        `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${x(s.name)}'!$A$1:$${col(s.cols.length - 1)}$${s.rows.length + 1}</definedName>`).join('')}${sheets.map((s, i) =>
        `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${x(s.name)}'!$1:$1</definedName>`).join('')}</definedNames></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${ids.map(n => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`).join('')}<Relationship Id="rId${ids.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', styles],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s, i === 0)])
    ]);
  }
  return { build };
})();
