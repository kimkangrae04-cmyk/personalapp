import { createClientFromRequest, getTemplate } from '../sdk-stub.mjs';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';

// 카트에 담은 부품으로 '정비서' · '재고 조사' · '정기 재고 점검' 양식 엑셀을 만든다.
// 양식은 회사에서 쓰는 엑셀(부품 체크리스트)을 그대로 넣어 두고 칸에 값만 채운다. 카트 순서대로 채운다.
// 글자가 칸보다 길면 그 칸의 글씨 크기를 줄인다(엑셀의 '셀에 맞춤'도 함께 켠다). 12개가 넘으면 장(시트)을 늘린다.
// ===== 카트 양식 엑셀 만들기: 템플릿 엑셀을 그대로 두고 칸에 값만 채운다 =====
// 템플릿 XML은 'x:' 접두어가 붙은 것(정비서 원본)과 없는 것(엑셀에서 저장한 것) 둘 다 다룬다.
const PER_PAGE = 12;

function esc(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const colNum = (letters) => letters.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const prefixOf = (xml) => (/<x:(worksheet|styleSheet|workbook)\b/.test(xml) ? 'x:' : '');

// 열 너비(문자 단위) → 포인트. 기본 글꼴의 숫자 폭 7px 기준.
function colPoints(widths, from, to) {
  let px = 0;
  for (let c = colNum(from); c <= colNum(to); c += 1) px += Math.trunc((widths[c] ?? 8.43) * 7 + 5);
  return px * 0.75;
}

// 글자 폭(글꼴 크기 1pt 기준)
function textUnits(text) {
  let u = 0;
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    if (code >= 0x1100 && (code <= 0x11ff || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xff00 && code <= 0xffef))) u += 1.0;
    else if (ch === ' ') u += 0.3;
    else if (/[A-Z@#%&MW]/.test(ch)) u += 0.68;
    else if (/[il.,:;'!|()\-]/.test(ch)) u += 0.32;
    else u += 0.56;
  }
  return u;
}

/** 칸 너비에 맞는 글꼴 크기(0.5pt 단위, 기본 크기보다 크지 않게, 최소 5pt) */
function fitFontSize(text, widthPt, baseSize) {
  const units = textUnits(text);
  if (!units) return baseSize;
  const usable = Math.max(10, widthPt - 4);
  const size = Math.floor((usable / units) * 2) / 2;
  return Math.max(5, Math.min(baseSize, size));
}

// ---- styles.xml: 글꼴 크기만 바꾼 스타일을 덧붙인다 ----
function styleEditor(stylesXml) {
  const P = prefixOf(stylesXml);
  const fontsMatch = stylesXml.match(new RegExp(`<${P}fonts count="(\\d+)"[^>]*>([\\s\\S]*?)</${P}fonts>`));
  const fonts = fontsMatch[2].match(new RegExp(`<${P}font\\b[\\s\\S]*?</${P}font>|<${P}font\\b[^>]*/>`, 'g'));
  const xfsMatch = stylesXml.match(new RegExp(`<${P}cellXfs count="(\\d+)"[^>]*>([\\s\\S]*?)</${P}cellXfs>`));
  const xfs = xfsMatch[2].match(new RegExp(`<${P}xf\\b[^>]*/>|<${P}xf\\b[^>]*>[\\s\\S]*?</${P}xf>`, 'g'));
  const bordersMatch = stylesXml.match(new RegExp(`<${P}borders count="(\\d+)"[^>]*>([\\s\\S]*?)</${P}borders>`));
  const borders = bordersMatch ? bordersMatch[2].match(new RegExp(`<${P}border\\b[\\s\\S]*?</${P}border>|<${P}border\\b[^>]*/>`, 'g')) || [] : [];
  const addedFonts = [], addedXfs = [], addedBorders = [], cache = new Map();
  const szRe = new RegExp(`<${P}sz val="([\\d.]+)"`);
  const fontSize = (fontId) => Number((fonts[fontId].match(szRe) || [])[1] || 11);
  const align = (attrs = '') => `<${P}alignment${attrs} shrinkToFit="1"/>`;
  return {
    baseSize(styleId) { const xf = xfs[styleId] || xfs[0]; return fontSize(Number((xf.match(/fontId="(\d+)"/) || [])[1] || 0)); },
    withSize(styleId, size) {
      const key = styleId + '|' + size;
      if (cache.has(key)) return cache.get(key);
      const xf = xfs[styleId] || xfs[0];
      const fontId = Number((xf.match(/fontId="(\d+)"/) || [])[1] || 0);
      let font = fonts[fontId].replace(new RegExp(`<${P}sz val="[\\d.]+"\\s*/>`), `<${P}sz val="${size}"/>`);
      if (!szRe.test(font)) font = font.replace(new RegExp(`<${P}font>`), `<${P}font><${P}sz val="${size}"/>`);
      const newFontId = fonts.length + addedFonts.length;
      addedFonts.push(font);
      let next = xf.replace(/fontId="\d+"/, `fontId="${newFontId}"`);
      if (!/applyFont=/.test(next)) next = next.replace(`<${P}xf `, `<${P}xf applyFont="1" `);
      if (!/applyAlignment=/.test(next)) next = next.replace(`<${P}xf `, `<${P}xf applyAlignment="1" `);
      const alignRe = new RegExp(`<${P}alignment\\b([^>]*?)\\s*/>`);
      if (alignRe.test(next)) next = next.replace(alignRe, (m, attrs) => align(attrs.replace(/\s*shrinkToFit="[^"]*"/, '').replace(/\s*wrapText="[^"]*"/, '')));
      else if (/\/>$/.test(next)) next = next.replace(/\s*\/>$/, `>${align(' horizontal="center" vertical="center"')}</${P}xf>`);
      else next = next.replace(`</${P}xf>`, `${align(' horizontal="center" vertical="center"')}</${P}xf>`);
      const id = xfs.length + addedXfs.length;
      addedXfs.push(next);
      cache.set(key, id);
      return id;
    },
    // 글꼴 크기만 바꾸고 정렬(줄 바꿈 등)은 그대로 둔다
    withSizeKeep(styleId, size) {
      const key = 'keep|' + styleId + '|' + size;
      if (cache.has(key)) return cache.get(key);
      const xf = xfs[styleId] || xfs[0];
      const fontId = Number((xf.match(/fontId="(\d+)"/) || [])[1] || 0);
      let font = fonts[fontId].replace(new RegExp(`<${P}sz val="[\\d.]+"\\s*/>`), `<${P}sz val="${size}"/>`);
      if (!szRe.test(font)) font = font.replace(new RegExp(`<${P}font>`), `<${P}font><${P}sz val="${size}"/>`);
      const newFontId = fonts.length + addedFonts.length;
      addedFonts.push(font);
      let next = xf.replace(/fontId="\d+"/, `fontId="${newFontId}"`);
      if (!/applyFont=/.test(next)) next = next.replace(`<${P}xf `, `<${P}xf applyFont="1" `);
      const id = xfs.length + addedXfs.length;
      addedXfs.push(next);
      cache.set(key, id);
      return id;
    },
    /**
     * 새 칸 모양. base: 글꼴·채우기를 빌려 올 기존 스타일 번호 · size: 글꼴 크기 · bold
     * edges: { left, right, top, bottom } 각 'thin' | 'medium' | '' · align: alignment 속성 문자열
     */
    custom(base, { size, bold = false, edges = {}, align = ' horizontal="left" vertical="center" wrapText="1"', fill = true } = {}) {
      const key = 'custom|' + JSON.stringify([base, size, bold, edges, align, fill]);
      if (cache.has(key)) return cache.get(key);
      const xf = xfs[base] || xfs[0];
      const fontId = Number((xf.match(/fontId="(\d+)"/) || [])[1] || 0);
      let font = fonts[fontId].replace(new RegExp(`<${P}sz val="[\\d.]+"\\s*/>`), `<${P}sz val="${size}"/>`).replace(new RegExp(`<${P}b\\s*/>`), '');
      if (bold) font = font.replace(new RegExp(`<${P}font>`), `<${P}font><${P}b/>`);
      const newFontId = fonts.length + addedFonts.length;
      addedFonts.push(font);
      const side = (name) => { const s = edges[name]; return s ? `<${P}${name} style="${s}"><${P}color rgb="${s === 'medium' ? 'FF404040' : 'FF777777'}"/></${P}${name}>` : `<${P}${name}/>`; };
      const borderId = borders.length + addedBorders.length;
      addedBorders.push(`<${P}border>${side('left')}${side('right')}${side('top')}${side('bottom')}<${P}diagonal/></${P}border>`);
      const fillId = fill ? Number((xf.match(/fillId="(\d+)"/) || [])[1] || 0) : 0;
      const id = xfs.length + addedXfs.length;
      addedXfs.push(`<${P}xf numFmtId="0" fontId="${newFontId}" fillId="${fillId}" borderId="${borderId}" xfId="${(xf.match(/xfId="(\d+)"/) || [])[1] || 0}" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><${P}alignment${align}/></${P}xf>`);
      cache.set(key, id);
      return id;
    },
    finish() {
      if (!addedXfs.length) return stylesXml;
      const allFonts = fonts.concat(addedFonts), allXfs = xfs.concat(addedXfs), allBorders = borders.concat(addedBorders);
      return stylesXml
        .replace(bordersMatch ? bordersMatch[0] : '\u0000', () => bordersMatch[0].replace(/count="\d+"/, `count="${allBorders.length}"`).replace(bordersMatch[2], () => allBorders.join('')))
        .replace(fontsMatch[0], () => fontsMatch[0].replace(/count="\d+"/, `count="${allFonts.length}"`).replace(fontsMatch[2], () => allFonts.join('')))
        .replace(xfsMatch[0], () => xfsMatch[0].replace(/count="\d+"/, `count="${allXfs.length}"`).replace(xfsMatch[2], () => allXfs.join('')));
    },
  };
}

// ---- sheet.xml: 한 칸의 값 바꾸기 ----
function setCell(sheetXml, P, ref, value, styleOf) {
  const re = new RegExp(`<${P}c r="${ref}"([^>]*?)(?:\\s*/>|>[\\s\\S]*?</${P}c>)`);
  const m = sheetXml.match(re);
  if (!m) throw new Error('양식에서 칸 ' + ref + '을(를) 찾지 못했습니다.');
  const style = Number((m[1].match(/s="(\d+)"/) || [])[1] || 0);
  const nextStyle = styleOf ? styleOf(style) : style;
  const isNum = typeof value === 'number' && Number.isFinite(value);
  const cell = value === '' || value === null || value === undefined
    ? `<${P}c r="${ref}" s="${nextStyle}"/>`
    : isNum ? `<${P}c r="${ref}" s="${nextStyle}"><${P}v>${value}</${P}v></${P}c>`
      : `<${P}c r="${ref}" s="${nextStyle}" t="inlineStr"><${P}is><${P}t xml:space="preserve">${esc(value)}</${P}t></${P}is></${P}c>`;
  return sheetXml.replace(m[0], () => cell);
}

function columnWidths(sheetXml, P) {
  const widths = {};
  for (const m of sheetXml.matchAll(new RegExp(`<${P}col min="(\\d+)" max="(\\d+)" width="([\\d.]+)"`, 'g'))) for (let c = Number(m[1]); c <= Number(m[2]); c += 1) widths[c] = Number(m[3]);
  return widths;
}

// 정비서 원본 → 재고 조사: '필요 수량'→'개수', '적용 모델'→'사용여부', 각 품목 칸에 '□ O □ X'
function toStockSheet(sheetXml) {
  let xml = sheetXml.replace(/<x:c r="L6" s="\d+" t="str"><x:v>[^<]*<\/x:v><\/x:c>/, '<x:c r="L6" s="81" t="str"><x:v>개수</x:v></x:c>')
    .replace(/<x:c r="O6" s="(\d+)" t="str"><x:v>[^<]*<\/x:v><\/x:c>/, '<x:c r="O6" s="$1" t="str"><x:v>사용여부</x:v></x:c>');
  for (let i = 0; i < PER_PAGE; i += 1) {
    const ref = 'O' + (7 + i * 2);
    xml = xml.replace(new RegExp(`<x:c r="${ref}"[^>]*?(?:\\s*/>|>[\\s\\S]*?</x:c>)`), `<x:c r="${ref}" s="69" t="str"><x:v>□ O     □ X</x:v></x:c>`);
  }
  if (!xml.includes('>개수<') || !xml.includes('>사용여부<')) throw new Error('재고 조사 양식을 만들지 못했습니다.');
  return xml;
}

// 양식별 칸 위치: [칸, 병합 시작 열, 병합 끝 열]
const HEADER_A = { date: ['C3', 'C', 'E'], model: ['G3', 'G', 'H'], area: ['K3', 'K', 'M'], plate: ['C4', 'C', 'E'], power: ['G4', 'G', 'H'], emission: ['K4', 'K', 'M'], color: ['O4', 'O', 'O'] };
const CELLS_A = (i) => { const r1 = 7 + i * 2, r2 = r1 + 1; return { no: 'A' + r1, name: ['B' + r1, 'B', 'G'], partNo: ['H' + r1, 'H', 'K'], qty: ['L' + r1, 'L', 'L'], maker: ['E' + r2, 'E', 'G'], position: ['J' + r2, 'J', 'O'] }; };
const CELLS_B = (i) => { const r1 = 7 + i * 2, r2 = r1 + 1; return { no: 'A' + r1, name: ['B' + r1, 'B', 'G'], partNo: ['H' + r1, 'H', 'K'], qty: ['M' + r1, 'M', 'N'], maker: ['E' + r2, 'E', 'G'], vendor: ['J' + r2, 'J', 'O'] }; };

const FORMS = {
  repair: { label: '정비서', file: '정비서', template: 'A', header: HEADER_A, cells: CELLS_A },
  stock: { label: '재고 조사', file: '재고조사', template: 'A', header: HEADER_A, cells: CELLS_A, transform: toStockSheet },
  // 정기 재고 점검: 아래쪽 '수리 경과' 칸 자리에 '호환 정품(OEM) 부품 번호' 표를 만든다(31행부터, 필요하면 아래로 늘린다)
  check: { label: '정기 재고 점검', file: '정기재고점검', template: 'B', header: { date: ['C3', 'C', 'E'] }, cells: CELLS_B, compat: { startRow: 31, minRows: 4, titleStyle: 'A31', headStyle: 'A31', bodyStyle: 'A32' } },
};

// ---- 호환 정품(OEM) 번호 칸 ----
// 같은 번호인지 볼 때는 띄어쓰기·점·하이픈·슬래시 차이를 무시한다(매입 양식과 같은 규칙).
const looseNo = (v) => String(v ?? '').trim().toLowerCase().replace(/[\s.\-_/]+/g, '');
/** 이 장의 품목 중 품번과 다른 호환 정품 번호가 있는 것만 */
function compatRows(items, startNo) {
  const rows = [];
  items.forEach((it, i) => {
    const own = looseNo(it.part_no);
    const seen = new Set();
    const list = (it.oem_numbers || []).filter((n) => { const k = looseNo(n); if (!k || k === own || seen.has(k)) return false; seen.add(k); return true; });
    if (list.length) rows.push({ no: startNo + i, name: it.product_name || '', partNo: it.part_no || '', maker: it.manufacturer || '', numbers: list.join(', ') });
  });
  return rows;
}
// 표 칸: [시작 열, 끝 열]
const COMPAT_COLS = { no: ['A', 'A'], name: ['B', 'F'], partNo: ['G', 'H'], maker: ['I', 'K'], numbers: ['L', 'O'] };
const COLS = 'ABCDEFGHIJKLMNO'.split('');

/** 31행부터 호환 정품 번호 표를 다시 그린다. 반환: 새 시트 XML */
function drawCompatTable(sheetXml, P, styles, widths, spec, rows) {
  const cellStyle = (ref) => Number(((sheetXml.match(new RegExp(`<${P}c r="${ref}"([^>]*?)(?:/>|>)`)) || [])[1] || '').match(/s="(\d+)"/)?.[1] || 0);
  const titleBase = cellStyle(spec.titleStyle), bodyBase = cellStyle(spec.bodyStyle);
  // 31행 이후의 행과 병합을 지운다
  let xml = sheetXml.replace(new RegExp(`<${P}row r="(\\d+)"[^>]*?(?:/>|>[\\s\\S]*?</${P}row>)`, 'g'), (m, r) => (Number(r) >= spec.startRow ? '' : m));
  const merges = [...xml.matchAll(new RegExp(`<${P}mergeCell ref="([A-Z]+)(\\d+):([A-Z]+)(\\d+)"\\s*/>`, 'g'))].filter((m) => Number(m[2]) < spec.startRow).map((m) => `${m[1]}${m[2]}:${m[3]}${m[4]}`);
  const out = [];
  let r = spec.startRow;
  const edgeFor = (col, { top, bottom }) => ({ left: col === 'A' ? 'medium' : 'thin', right: col === 'O' ? 'medium' : 'thin', top, bottom });
  const textCell = (ref, text, style) => text === '' ? `<${P}c r="${ref}" s="${style}"/>` : `<${P}c r="${ref}" s="${style}" t="inlineStr"><${P}is><${P}t xml:space="preserve">${esc(text)}</${P}t></${P}is></${P}c>`;
  const rowXml = (cells, ht) => `<${P}row r="${r}" spans="1:16" ht="${ht}" customHeight="1">${cells}</${P}row>`;
  // 제목 줄
  {
    const st = (col) => styles.custom(titleBase, { size: 10, bold: true, edges: { ...edgeFor(col, { top: 'medium', bottom: 'thin' }), left: col === 'A' ? 'medium' : '', right: col === 'O' ? 'medium' : '' }, align: ' horizontal="center" vertical="center"' });
    out.push(rowXml(COLS.map((c) => c === 'A' ? textCell(`A${r}`, '호환 정품(OEM) 부품 번호', st('A')) : `<${P}c r="${c}${r}" s="${st(c)}"/>`).join(''), 21));
    merges.push(`A${r}:O${r}`); r += 1;
  }
  // 머리글 줄
  const groups = Object.entries(COMPAT_COLS);
  const heads = { no: 'No.', name: '부품명', partNo: '부품번호', maker: '제조사', numbers: '호환 정품(OEM) 번호' };
  {
    const cells = [];
    for (const [k, [from, to]] of groups) {
      for (let ci = COLS.indexOf(from); ci <= COLS.indexOf(to); ci += 1) {
        const c = COLS[ci];
        const st = styles.custom(titleBase, { size: 9, bold: true, edges: edgeFor(c, { top: 'thin', bottom: 'thin' }), align: ' horizontal="center" vertical="center"' });
        cells.push(c === from ? textCell(`${c}${r}`, heads[k], st) : `<${P}c r="${c}${r}" s="${st}"/>`);
      }
      if (from !== to) merges.push(`${from}${r}:${to}${r}`);
    }
    out.push(rowXml(cells.join(''), 19)); r += 1;
  }
  // 내용 줄(없으면 빈 줄로 칸만)
  const total = Math.max(spec.minRows, rows.length);
  for (let i = 0; i < total; i += 1) {
    const row = rows[i] || null;
    const last = i === total - 1;
    const lines = (text, from, to, size) => Math.max(1, Math.ceil(textUnits(text) * size / Math.max(20, colPoints(widths, from, to) - 6)));
    const size = 9;
    const ht = row ? Math.max(21, Math.max(lines(row.numbers, 'L', 'O', size), lines(row.name, 'B', 'F', size), lines(row.partNo, 'G', 'H', size), lines(row.maker, 'I', 'K', size)) * size * 1.4 + 6) : 21;
    const cells = [];
    for (const [k, [from, to]] of groups) {
      for (let ci = COLS.indexOf(from); ci <= COLS.indexOf(to); ci += 1) {
        const c = COLS[ci];
        const align = k === 'no' || k === 'maker' ? ' horizontal="center" vertical="center" wrapText="1"' : ' horizontal="left" vertical="center" wrapText="1"';
        const st = styles.custom(bodyBase, { size, edges: edgeFor(c, { top: 'thin', bottom: last ? 'medium' : 'thin' }), align });
        cells.push(c === from ? textCell(`${c}${r}`, row ? String(row[k]) : '', st) : `<${P}c r="${c}${r}" s="${st}"/>`);
      }
      if (from !== to) merges.push(`${from}${r}:${to}${r}`);
    }
    out.push(rowXml(cells.join(''), Math.round(ht * 10) / 10)); r += 1;
  }
  const lastRow = r - 1;
  xml = xml.replace(`</${P}sheetData>`, () => out.join('') + `</${P}sheetData>`);
  xml = xml.replace(new RegExp(`<${P}mergeCells count="\\d+">[\\s\\S]*?</${P}mergeCells>`), () => `<${P}mergeCells count="${merges.length}">${merges.map((m) => `<${P}mergeCell ref="${m}"/>`).join('')}</${P}mergeCells>`);
  xml = xml.replace(new RegExp(`<${P}dimension ref="([A-Z]+\\d+):([A-Z]+)\\d+"\\s*/>`), (m, a, col) => `<${P}dimension ref="${a}:${col}${lastRow}"/>`);
  return xml;
}

/** 한 장(시트) 채우기 */
function fillSheet(sheetXml, styles, form, { header = {}, items = [], startNo = 1 }) {
  const P = prefixOf(sheetXml);
  const widths = columnWidths(sheetXml, P);
  let xml = sheetXml;
  const put = (cell, value) => {
    if (!cell) return;
    const [ref, from, to] = cell;
    const text = value === null || value === undefined ? '' : value;
    xml = setCell(xml, P, ref, text, (style) => {
      if (text === '' || !from) return style;
      return styles.withSize(style, fitFontSize(String(text), colPoints(widths, from, to), styles.baseSize(style)));
    });
  };
  for (const [key, cell] of Object.entries(form.header)) if (header[key]) put(cell, header[key]);
  for (let i = 0; i < PER_PAGE; i += 1) {
    const cells = form.cells(i);
    xml = setCell(xml, P, cells.no, startNo + i);
    const it = items[i];
    if (!it) continue;
    put(cells.name, it.product_name || '');
    put(cells.partNo, it.part_no || '');
    const q = Number(it.quantity);
    if (Number.isFinite(q) && q > 0) put(cells.qty, q);
    put(cells.maker, it.manufacturer || '');
    if (cells.position) put(cells.position, it.position || '');
    if (cells.vendor) put(cells.vendor, it.vendor || '');
  }
  if (form.compat) xml = drawCompatTable(xml, P, styles, widths, form.compat, compatRows(items, startNo));
  return xml;
}

/**
 * 템플릿 파일들(unzip 한 { path: bytes }) + 품목 → 새 엑셀 파일 bytes. 12개마다 시트(장)를 하나씩 늘린다.
 * fflate: { zipSync, strToU8, strFromU8 }
 */
function buildCartForm(files, { form: formId = 'repair', items = [], header = {} }, fflate) {
  const form = FORMS[formId];
  const read = (p) => fflate.strFromU8(files[p]);
  const write = (p, s) => { files[p] = fflate.strToU8(s); };
  const styles = styleEditor(read('xl/styles.xml'));
  const raw = read('xl/worksheets/sheet1.xml');
  const template = form.transform ? form.transform(raw) : raw;
  const P = prefixOf(template);
  const sheetRels = files['xl/worksheets/_rels/sheet1.xml.rels'] ? read('xl/worksheets/_rels/sheet1.xml.rels') : '';
  const drawing = files['xl/drawings/drawing1.xml'] ? read('xl/drawings/drawing1.xml') : '';
  const drawingRels = files['xl/drawings/_rels/drawing1.xml.rels'] ? read('xl/drawings/_rels/drawing1.xml.rels') : '';
  const pages = Math.max(1, Math.ceil(items.length / PER_PAGE));

  let workbook = read('xl/workbook.xml');
  let wbRels = read('xl/_rels/workbook.xml.rels');
  let types = read('[Content_Types].xml');
  const WP = prefixOf(workbook);
  const firstSheet = workbook.match(new RegExp(`<${WP}sheet name="([^"]*)" sheetId="(\\d+)" r:id="([^"]+)"\\s*/>`));
  const baseName = firstSheet[1];
  const paRe = new RegExp(`<${WP}definedName name="_xlnm.Print_Area" localSheetId="0">([^<]*)</${WP}definedName>`);
  const printArea = (workbook.match(paRe) || [])[1] || '';
  const sheetTags = [], names = [], lastRows = [];

  for (let p = 0; p < pages; p += 1) {
    const n = p + 1;
    let sheet = fillSheet(template, styles, form, { header, items: items.slice(p * PER_PAGE, (p + 1) * PER_PAGE), startNo: p * PER_PAGE + 1 });
    // 2장부터는 선택 표시와 프린터 설정 연결을 뺀다(프린터 설정 파일은 첫 장만 쓴다)
    if (p > 0) sheet = sheet.replace(new RegExp(`(<${P}sheetView\\b[^>]*?)\\s*tabSelected="1"`), '$1').replace(new RegExp(`(<${P}pageSetup\\b[^>]*?)\\s*r:id="[^"]*"`), '$1');
    write(`xl/worksheets/sheet${n}.xml`, sheet);
    lastRows.push(Math.max(0, ...[...sheet.matchAll(new RegExp(`<${P}row r="(\\d+)"`, 'g'))].map((m) => Number(m[1]))));
    const name = pages === 1 ? baseName : `${baseName} (${n})`;
    if (p === 0) { sheetTags.push(`<${WP}sheet name="${esc(name)}" sheetId="${firstSheet[2]}" r:id="${firstSheet[3]}"/>`); names.push(name); continue; }
    const rid = `RcartSheet${n}`;
    sheetTags.push(`<${WP}sheet name="${esc(name)}" sheetId="${100 + n}" r:id="${rid}"/>`); names.push(name);
    wbRels = wbRels.replace('</Relationships>', () => `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet${n}.xml" Id="${rid}"/></Relationships>`);
    types = types.replace('</Types>', () => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
    if (sheetRels) {
      write(`xl/worksheets/_rels/sheet${n}.xml.rels`, sheetRels.replace(/drawing1\.xml/g, `drawing${n}.xml`).replace(/<Relationship [^>]*printerSettings[^>]*\/>/g, ''));
      if (drawing) {
        write(`xl/drawings/drawing${n}.xml`, drawing);
        if (drawingRels) write(`xl/drawings/_rels/drawing${n}.xml.rels`, drawingRels);
        types = types.replace('</Types>', () => `<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
      }
    }
  }
  if (pages > 1) workbook = workbook.replace(firstSheet[0], () => sheetTags.join(''));
  if (printArea && (pages > 1 || form.compat)) {
    const area = printArea.replace(/^'[^']*'!|^[^!]*!/, '');
    // 호환 번호 표로 행이 늘어난 장은 인쇄 범위도 그만큼 늘린다
    const areaFor = (i) => form.compat ? area.replace(/(\$?)(\d+)$/, (m, d, row) => d + Math.max(Number(row), lastRows[i] || 0)) : area;
    workbook = workbook.replace(paRe, () => names.map((nm, i) => `<${WP}definedName name="_xlnm.Print_Area" localSheetId="${i}">'${esc(nm)}'!${areaFor(i)}</${WP}definedName>`).join(''));
  }
  write('xl/workbook.xml', workbook);
  write('xl/_rels/workbook.xml.rels', wbRels);
  write('[Content_Types].xml', types);
  write('xl/styles.xml', styles.finish());
  return fflate.zipSync(files, { level: 6 });
}

/** 템플릿 묶음 → 이 양식의 파일들. B 양식은 A 양식의 로고 그림을 같이 쓴다. */
// 양식 A: 정비서(정비서·재고 조사가 같이 쓴다), 양식 B: 정기 재고 점검. 파일은 설정 → 엑셀 양식에서 넣는다.
const TEMPLATE_LABEL = { A: '정비서 양식', B: '정기 재고 점검 양식' };
function templateFiles(formId, unzipSync) {
  const form = FORMS[formId];
  const load = (key) => {
    const bytes = getTemplate(key);
    if (!bytes) throw Object.assign(new Error(`설정 → 엑셀 양식에서 '${TEMPLATE_LABEL[key]}' 파일을 먼저 넣어 주세요.`), { status: 400 });
    return unzipSync(bytes);
  };
  if (form.template === 'A') return load('A');
  const b = load('B');
  if (!b['xl/media/image1.png']) {
    const a = getTemplate('A') ? unzipSync(getTemplate('A')) : null;
    if (a?.['xl/media/image.png']) b['xl/media/image1.png'] = a['xl/media/image.png'];
  }
  return b;
}

const HEADER_KEYS = ['date', 'model', 'area', 'plate', 'power', 'emission', 'color'];
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const safeName = (v) => clip(v, 40).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(binary);
}
const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const form = Object.prototype.hasOwnProperty.call(FORMS, body?.form) ? body.form : '';
    if (!form) return Response.json({ error: '양식을 골라 주세요.' }, { status: 400 });
    const raw = Array.isArray(body?.items) ? body.items : [];
    // 부품이 없으면 빈 양식(위쪽 칸만 채운 한 장)을 만든다.
    if (raw.length > 240) return Response.json({ error: '한 번에 240개(20장)까지 출력할 수 있습니다.' }, { status: 400 });
    const items = raw.map((it) => {
      const q = Number(it?.quantity);
      return { part_no: clip(it?.part_no, 120), manufacturer: clip(it?.manufacturer, 120), product_name: clip(it?.product_name, 200), position: clip(it?.position, 120), vendor: clip(it?.vendor, 200), oem_numbers: (Array.isArray(it?.oem_numbers) ? it.oem_numbers : []).map((n) => clip(n, 60)).filter(Boolean).slice(0, 30), quantity: Number.isFinite(q) && q > 0 ? Math.round(q * 1000) / 1000 : '' };
    });
    const header = {};
    for (const key of HEADER_KEYS) { const v = clip(body?.header?.[key], 80); if (v) header[key] = v; }
    const files = templateFiles(form, unzipSync);
    const bytes = buildCartForm(files, { form, items, header }, { zipSync, strToU8, strFromU8 });
    const day = /^\d{4}-\d{2}-\d{2}$/.test(header.date || '') ? header.date : kstToday();
    const title = safeName(body?.title);
    return Response.json({ base64: toBase64(bytes), filename: [FORMS[form].file, title, day].filter(Boolean).join('_') + '.xlsx', count: items.length, pages: Math.max(1, Math.ceil(items.length / PER_PAGE)) });
  } catch (error) {
    return Response.json({ error: error?.message || '양식을 만들지 못했습니다.' }, { status: error?.status || 500 });
  }
}
