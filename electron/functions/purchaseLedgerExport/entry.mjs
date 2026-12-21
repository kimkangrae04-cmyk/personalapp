import { createClientFromRequest } from '../sdk-stub.mjs';
import { zipSync, strToU8 } from 'fflate';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

function esc(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// 글자는 공유 문자열 표(sharedStrings.xml)에 넣는다. 엑셀이 직접 만드는 방식과 같아야
// 엑셀 2010 같은 옛 버전이 편집·인쇄할 때 멈추거나 일부만 인쇄하지 않는다(셀 안에 바로 넣는 inlineStr 서식 글자는 옛 엑셀이 제대로 못 다룸).
let SST = null; // { list: [], index: Map }
function sstIndex(xml) {
  let i = SST.index.get(xml);
  if (i === undefined) { i = SST.list.length; SST.list.push(xml); SST.index.set(xml, i); }
  return i;
}
// 엑셀이 받아들이지 않는 제어 문자는 뺀다(줄바꿈·탭은 둔다)
const cleanXmlText = (v) => String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');

function textCell(ref, value, style) {
  const text = cleanXmlText(value);
  if (!text) return `<c r="${ref}" s="${style}"/>`;
  return `<c r="${ref}" s="${style}" t="s"><v>${sstIndex(`<t xml:space="preserve">${esc(text)}</t>`)}</v></c>`;
}

function numCell(ref, value, style) {
  const n = Number(value);
  return `<c r="${ref}" s="${style}"><v>${isFinite(n) ? n : 0}</v></c>`;
}

function dateText(dateStr) {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return String(dateStr || '');
  const wd = WEEK[new Date(parts[0], parts[1] - 1, parts[2]).getDay()];
  return `${parts[1]}/${parts[2]} (${wd})`;
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

const WORKBOOK = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="거래내역" sheetId="1" r:id="rId1"/></sheets></workbook>`;

const WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;

// ===== 매입 양식(A4 세로): 거래처별 묶음 =====
// 열: No | 품번 · 제조사 | 제품명 · 호환 OEM | 수량 | 단가 | 비고
// 호환 OEM 번호는 제품명 밑에 작게 두 줄까지. 넘치면 "… 외 N개 ※k"로 줄이고, 맨 아래 "호환 OEM 번호 전체"에 모두 적는다.
const COLS = [5, 30, 37, 7, 11, 15];
const OEM_COL = 2; // 제품명 · 호환 OEM (0부터)
const OEM_MAX_LINES = 2;

function buildStyles(colorInk) {
  const ink = colorInk ? 'FF13406E' : 'FF000000';
  const band = colorInk ? '<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF5"/><bgColor rgb="FFE8EEF5"/></patternFill></fill>' : '<fill><patternFill patternType="none"/></fill>';
  const font = (sz, color, b = false) => `<font>${b ? '<b/>' : ''}<sz val="${sz}"/><color rgb="${color}"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>`;
  const fonts = [font(10, 'FF111111'), font(16, ink, true), font(10, 'FF444444'), font(12, ink, true), font(9, 'FF333333')];
  const side = (style, color) => `<bottom style="${style}"><color rgb="${color}"/></bottom>`;
  const border = (bottom) => `<border><left/><right/><top/>${bottom}<diagonal/></border>`;
  const borders = [border('<bottom/>'), border(side('medium', ink)), border(side('medium', 'FF1F2A37')), border(side('thin', 'FFC9CFD6'))];
  // 왼쪽 정렬 칸은 한 칸 들여 써서 옆 칸(단가 등)과 붙어 보이지 않게
  const al = (h, v = 'top', wrap = true) => `<alignment horizontal="${h}" vertical="${v}"${h === 'left' ? ' indent="1"' : ''}${wrap ? ' wrapText="1"' : ''}/>`;
  const xf = (font, fill, border, align, numFmt = 0) => `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${numFmt ? ' applyNumberFormat="1"' : ''}>${align}</xf>`;
  const xfs = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 0
    xf(1, 0, 1, al('left', 'bottom', false)), // 1 제목
    xf(2, 0, 1, al('right', 'bottom', false)), // 2 제목 오른쪽(건수)
    xf(3, 2, 0, al('left', 'center', false)), // 3 거래처 띠
    xf(4, 0, 2, al('center', 'bottom', false)), // 4 머리글 가운데
    xf(4, 0, 2, al('left', 'bottom', false)), // 5 머리글 왼쪽
    xf(4, 0, 2, al('right', 'bottom', false)), // 6 머리글 오른쪽
  ];
  // 7~10: 보통 줄(가는 회색 밑줄), 11~14: 묶음의 마지막 줄(굵은 밑줄)
  for (const b of [3, 2]) {
    xfs.push(xf(0, 0, b, al('center')), xf(0, 0, b, al('left')), xf(0, 0, b, al('right')), xf(0, 0, b, al('right'), 164));
  }
  xfs.push(xf(3, 0, 2, al('left', 'bottom', false))); // 15 호환 번호 전체 제목
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0"/></numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${band}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}
const S = { title: 1, titleRight: 2, band: 3, hCenter: 4, hLeft: 5, hRight: 6, center: 7, left: 8, right: 9, money: 10, noteTitle: 15 };

// ===== 호환 정품(OEM) 번호: 표 아래 빈 곳에 나열한다 =====
// 부품 키는 화면(src/lib/parts.js partKey)과 같다.
const cleanText = (v) => String(v ?? '').trim();
const partKeyOf = (item) => { const n = cleanText(item.part_no); return JSON.stringify([n ? 'part' : 'name', (n || cleanText(item.product_name)).toLocaleLowerCase(), cleanText(item.manufacturer).toLocaleLowerCase()]); };
// 같은 번호인지 볼 때는 띄어쓰기·점·하이픈·슬래시 차이를 무시한다.
const looseNo = (v) => cleanText(v).toLowerCase().replace(/[\s.\-_/]+/g, '');
const itemOems = (item) => [item.oem_part_no, ...(Array.isArray(item.oem_part_nos) ? item.oem_part_nos : [])].map(cleanText).filter(Boolean);

/** 부품 키별 정품 번호 목록(화면의 순서와 같게: 사용자가 정한 번호 먼저, 매입 기록의 번호 뒤에, 뺀 번호 제외) */
async function loadOemMap(base44, items) {
  const keys = [...new Set(items.map(partKeyOf))];
  const partNos = [...new Set(items.map((it) => cleanText(it.part_no)).filter(Boolean))];
  const fetchAll = async (entity, query) => {
    const out = [];
    let cursor;
    for (let i = 0; i < 6; i += 1) {
      const page = await base44.entities[entity].filter(query, { limit: 500, ...(cursor ? { cursor } : {}) });
      out.push(...(page?.items || []));
      if (!page?.has_more || !page?.next_cursor || page.next_cursor === cursor) break;
      cursor = page.next_cursor;
    }
    return out;
  };
  const [stored, history] = await Promise.all([
    keys.length ? fetchAll('PartOem', { part_key: { $in: keys } }).catch(() => []) : [],
    partNos.length ? fetchAll('PurchaseItem', { part_no: { $in: partNos } }).catch(() => []) : [],
  ]);
  const fromItems = new Map();
  for (const it of [...items, ...history]) {
    const key = partKeyOf(it);
    if (!fromItems.has(key)) fromItems.set(key, []);
    fromItems.get(key).push(...itemOems(it));
  }
  const storedBy = new Map();
  for (const row of stored) if (row.part_key && !storedBy.has(row.part_key)) storedBy.set(row.part_key, row);
  const map = new Map();
  for (const key of keys) {
    const row = storedBy.get(key);
    const removed = new Set((row?.removed || []).map(looseNo));
    const seen = new Set(), list = [];
    for (const n of [...(row?.numbers || []).map(cleanText), ...(fromItems.get(key) || []).filter((v) => !removed.has(looseNo(v)))]) {
      const k = looseNo(n);
      if (!n || seen.has(k)) continue;
      seen.add(k); list.push(n);
    }
    map.set(key, list);
  }
  return map;
}

// 글자 폭(열 너비 단위): 한글 2, 나머지 1
// 엑셀(특히 2010)은 영문·숫자를 조금 더 넓게 그리므로 넉넉하게 잡는다(넘치면 줄이 잘려 보인다)
const textWidth = (s) => [...String(s || '')].reduce((n, ch) => n + (/[ᄀ-ᇿ㄰-㆏가-힣一-鿿]/.test(ch) ? 2 : /[A-Z]/.test(ch) ? 1.3 : 1.12), 0);
const linesFor = (s, width, scale = 1) => String(s || '').split('\n').reduce((n, part) => n + Math.max(1, Math.ceil(textWidth(part) / Math.max(4, (width - 3) * scale))), 0);
// 엑셀 행 높이 최대 409pt
const rowHt = (h) => Math.min(409, Math.round(h * 4) / 4);
// 작은 글씨(9pt)는 10pt보다 한 줄에 조금 더 들어간다
const SMALL = 1.1;

/** 글자 조각(rich text). runs: [{ text, b, color, sz }] */
function richCell(ref, runs, style) {
  // 서식 순서는 엑셀이 쓰는 순서대로: 굵게 → 크기 → 색 → 글꼴
  const r = runs.map((x) => ({ ...x, text: cleanXmlText(x.text) })).filter((x) => x.text !== '').map((x) => `<r><rPr>${x.b ? '<b/>' : ''}<sz val="${x.sz || 10}"/><color rgb="${x.color || 'FF111111'}"/><rFont val="맑은 고딕"/><family val="3"/><charset val="129"/></rPr><t xml:space="preserve">${esc(x.text)}</t></r>`);
  return r.length ? `<c r="${ref}" s="${style}" t="s"><v>${sstIndex(r.join(''))}</v></c>` : `<c r="${ref}" s="${style}"/>`;
}
function sharedStringsXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${SST.list.length}" uniqueCount="${SST.list.length}">${SST.list.map((x) => `<si>${x}</si>`).join('')}</sst>`;
}

/** 제품명 밑 호환 번호: 두 줄 안에 들어가면 전부, 아니면 앞에서부터 들어가는 만큼 + "… 외 N개 ※k" */
function oemLine(prefix, numbers, mark) {
  const width = COLS[OEM_COL];
  const full = prefix + numbers.join(', ');
  if (linesFor(full, width, SMALL) <= OEM_MAX_LINES) return { text: full, cut: false };
  let n = numbers.length - 1;
  for (; n > 0; n -= 1) {
    const t = `${prefix}${numbers.slice(0, n).join(', ')} … 외 ${numbers.length - n}개 ※${mark}`;
    if (linesFor(t, width, SMALL) <= OEM_MAX_LINES) break;
  }
  n = Math.max(1, n);
  return { text: `${prefix}${numbers.slice(0, n).join(', ')} … `, more: `외 ${numbers.length - n}개 ※${mark}`, cut: true };
}

function buildSheet(items, mode = 'date', label = '', showUnitPrice = true, oemMap = new Map(), colorInk = true) {
  SST = { list: [], index: new Map() };
  const ink = colorInk ? 'FF13406E' : 'FF000000';
  const col = (i) => String.fromCharCode(65 + i);
  const rowXml = [];
  const mergeXml = [];
  const debugRows = [];
  let r = 1;

  // 1행: 제목 + 건수
  const vendors = new Set(items.map((it) => it.vendor_name || ''));
  const title = mode === 'date'
    ? `${label.slice(0, 4)}년 ${Number(label.slice(5, 7))}월 ${Number(label.slice(8, 10))}일 ${WEEK[new Date(label + 'T12:00:00+09:00').getUTCDay()]}요일`
    : `매입내역 ${label.slice(0, 4)}년 ${Number(label.slice(5, 7))}월`;
  rowXml.push(`<row r="1" ht="30" customHeight="1">${textCell('A1', title, S.title)}${'BCD'.split('').map((c) => `<c r="${c}1" s="${S.title}"/>`).join('')}${textCell('E1', `${items.length}건 · 거래처 ${vendors.size}곳`, S.titleRight)}<c r="F1" s="${S.titleRight}"/></row>`);
  mergeXml.push('A1:D1', 'E1:F1');
  r = 3; // 한 줄 띄운다

  // 호환 번호(품번과 다른 번호만), 부품마다 한 번 계산
  const oemOf = (it) => {
    const own = looseNo(it.part_no);
    return (oemMap.get(partKeyOf(it)) || []).filter((n) => looseNo(n) && looseNo(n) !== own);
  };
  const notes = []; // 두 줄을 넘는 부품: { mark, it, no, text }
  const noteMark = new Map(); // 부품 키 → ※ 번호

  const header = () => {
    const h = ['No', '품번 · 제조사', '제품명 · 호환 OEM', '수량', '단가', '비고'];
    const st = [S.hCenter, S.hLeft, S.hLeft, S.hRight, S.hRight, S.hLeft];
    rowXml.push(`<row r="${r}" ht="18" customHeight="1">${h.map((t, i) => textCell(`${col(i)}${r}`, t, st[i])).join('')}</row>`);
    r += 1;
  };

  let i = 0, no = 0;
  while (i < items.length) {
    const date = items[i].purchase_date;
    const vendor = items[i].vendor_name || '';
    const group = [];
    while (i < items.length && items[i].purchase_date === date && (items[i].vendor_name || '') === vendor) group.push(items[i++]);

    // 거래처 띠: 이름 + 건수 (월별 양식은 날짜도)
    rowXml.push(`<row r="${r}" ht="24" customHeight="1">${richCell(`A${r}`, [
      ...(mode === 'date' ? [] : [{ text: `${dateText(date)}  ·  `, color: ink, sz: 11 }]),
      { text: vendor || '거래처 없음', b: true, color: ink, sz: 12 },
      { text: `   ${group.length}건`, color: 'FF333333', sz: 10 },
    ], S.band)}${'BCDEF'.split('').map((c) => `<c r="${c}${r}" s="${S.band}"/>`).join('')}</row>`);
    mergeXml.push(`A${r}:F${r}`);
    r += 1;
    header();

    group.forEach((it, gi) => {
      no += 1;
      const base = gi === group.length - 1 ? 11 : 7; // 마지막 줄은 굵은 밑줄
      const numbers = oemOf(it);
      const key = partKeyOf(it);
      const maker = cleanText(it.oem_manufacturer);
      const prefix = `OEM ${maker ? maker + ' ' : ''}`;
      let oem = null;
      if (numbers.length) {
        const mark = noteMark.get(key) ?? notes.length + 1;
        oem = oemLine(prefix, numbers, mark);
        if (oem.cut && !noteMark.has(key)) {
          noteMark.set(key, mark);
          notes.push({ mark, it, no, text: prefix + numbers.join(', ') });
        }
      }
      const name = cleanText(it.product_name);
      const nameRuns = [{ text: name }];
      if (oem) {
        nameRuns.push({ text: (name ? '\n' : '') + oem.text, color: 'FF555555', sz: 9 });
        if (oem.more) nameRuns.push({ text: oem.more, b: true, color: ink, sz: 9 });
      }
      const pn = cleanText(it.part_no);
      const mk = cleanText(it.manufacturer);
      const pnRuns = [{ text: pn, b: true }, { text: mk ? (pn ? ' · ' : '') + mk : '', color: 'FF444444' }];

      const lines = Math.max(
        linesFor(name, COLS[OEM_COL]) + (oem ? Math.min(OEM_MAX_LINES, linesFor(oem.text + (oem.more || ''), COLS[OEM_COL], SMALL)) : 0),
        linesFor(pn + (mk ? ' · ' + mk : ''), COLS[1]),
        linesFor(it.memo, COLS[5]),
      );
      const ht = Math.max(21, 6 + linesFor(name, COLS[OEM_COL]) * 14 + (oem ? Math.min(OEM_MAX_LINES, linesFor(oem.text + (oem.more || ''), COLS[OEM_COL], SMALL)) * 12 : 0), 6 + lines * 14);

      rowXml.push(`<row r="${r}" ht="${rowHt(ht)}" customHeight="1">${numCell(`A${r}`, no, base)}${richCell(`B${r}`, pnRuns, base + 1)}${richCell(`C${r}`, nameRuns, base + 1)}${numCell(`D${r}`, it.quantity, base + 2)}${showUnitPrice ? numCell(`E${r}`, it.unit_price, base + 3) : textCell(`E${r}`, '.', base + 2)}${textCell(`F${r}`, it.memo, base + 1)}</row>`);
      debugRows.push([dateText(date), vendor, pn, mk, name, it.quantity || 0, showUnitPrice ? (it.unit_price || 0) : '.', it.memo || '', oem ? oem.text + (oem.more || '') : '']);
      r += 1;
    });
    r += 1; // 묶음 사이 한 줄
  }

  // 맨 아래: 두 줄을 넘는 부품의 호환 번호 전체
  if (notes.length) {
    rowXml.push(`<row r="${r}" ht="24" customHeight="1">${richCell(`A${r}`, [{ text: '호환 OEM 번호 전체', b: true, color: ink, sz: 11 }, { text: '   제품명 밑 두 줄을 넘는 부품만', color: 'FF444444', sz: 9 }], S.noteTitle)}${'BCDEF'.split('').map((c) => `<c r="${c}${r}" s="${S.noteTitle}"/>`).join('')}</row>`);
    mergeXml.push(`A${r}:F${r}`);
    r += 1;
    rowXml.push(`<row r="${r}" ht="18" customHeight="1">${textCell(`A${r}`, '※', S.hCenter)}${textCell(`B${r}`, '제품명 · 품번 · 제조사', S.hLeft)}${textCell(`C${r}`, '호환 OEM 번호', S.hLeft)}${'DEF'.split('').map((c) => `<c r="${c}${r}" s="${S.hLeft}"/>`).join('')}</row>`);
    mergeXml.push(`C${r}:F${r}`);
    r += 1;
    const wide = COLS.slice(2).reduce((a, b) => a + b, 0);
    notes.forEach((n, k) => {
      const base = k === notes.length - 1 ? 11 : 7;
      const pn = cleanText(n.it.part_no), mk = cleanText(n.it.manufacturer);
      const who = [{ text: `${cleanText(n.it.product_name)} (No ${n.no})` }, { text: `\n${pn}${mk ? ' · ' + mk : ''}`, color: 'FF444444', sz: 9 }];
      const lines = Math.max(2, linesFor(n.text, wide, SMALL));
      rowXml.push(`<row r="${r}" ht="${rowHt(Math.max(30, 6 + lines * 13))}" customHeight="1">${richCell(`A${r}`, [{ text: String(n.mark), b: true, color: ink }], base)}${richCell(`B${r}`, who, base + 1)}${richCell(`C${r}`, [{ text: n.text, sz: 9.5 }], base + 1)}${'DEF'.split('').map((c) => `<c r="${c}${r}" s="${base + 1}"/>`).join('')}</row>`);
      mergeXml.push(`C${r}:F${r}`);
      r += 1;
    });
  }

  const lastRow = r - 1;
  const cols = COLS.map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`).join('');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:F${lastRow}"/><sheetViews><sheetView tabSelected="1" showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16.5"/><cols>${cols}</cols><sheetData>${rowXml.join('')}</sheetData><mergeCells count="${mergeXml.length}">${mergeXml.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells><pageMargins left="0.45" right="0.45" top="0.55" bottom="0.55" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>`;

  return { sheet, debugRows, lastRow };
}

// ===== 같은 양식을 HTML로: 엑셀을 거치지 않고 거래 관리자가 직접 인쇄할 때 쓴다 =====
// (일부 PC의 엑셀 2010은 프린터 드라이버에 따라 인쇄 중 꺼져 일부만 인쇄된다)
function buildHtml(items, mode = 'date', label = '', showUnitPrice = true, oemMap = new Map(), colorInk = true) {
  const ink = colorInk ? '#13406E' : '#000';
  const band = colorInk ? '#E8EEF5' : 'transparent';
  const h = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const won = (v) => { const n = Number(v); return Number.isFinite(n) ? n.toLocaleString('ko-KR') : ''; };
  const vendors = new Set(items.map((it) => it.vendor_name || ''));
  const title = mode === 'date'
    ? `${label.slice(0, 4)}년 ${Number(label.slice(5, 7))}월 ${Number(label.slice(8, 10))}일 ${WEEK[new Date(label + 'T12:00:00+09:00').getUTCDay()]}요일`
    : `매입내역 ${label.slice(0, 4)}년 ${Number(label.slice(5, 7))}월`;
  const oemOf = (it) => { const own = looseNo(it.part_no); return (oemMap.get(partKeyOf(it)) || []).filter((n) => looseNo(n) && looseNo(n) !== own); };
  const notes = [], noteMark = new Map();
  const out = [];
  let i = 0, no = 0;
  while (i < items.length) {
    const date = items[i].purchase_date, vendor = items[i].vendor_name || '';
    const group = [];
    while (i < items.length && items[i].purchase_date === date && (items[i].vendor_name || '') === vendor) group.push(items[i++]);
    const rows = group.map((it) => {
      no += 1;
      const numbers = oemOf(it), key = partKeyOf(it), maker = cleanText(it.oem_manufacturer);
      const prefix = `OEM ${maker ? maker + ' ' : ''}`;
      let oem = null;
      if (numbers.length) {
        const mark = noteMark.get(key) ?? notes.length + 1;
        oem = oemLine(prefix, numbers, mark);
        if (oem.cut && !noteMark.has(key)) { noteMark.set(key, mark); notes.push({ mark, it, no, text: prefix + numbers.join(', ') }); }
      }
      const pn = cleanText(it.part_no), mk = cleanText(it.manufacturer);
      return `<tr><td class="c">${no}</td><td><b>${h(pn)}</b>${mk ? `<span class="mk">${pn ? ' · ' : ''}${h(mk)}</span>` : ''}</td>`
        + `<td>${h(cleanText(it.product_name))}${oem ? `<div class="oem">${h(oem.text)}${oem.more ? `<b>${h(oem.more)}</b>` : ''}</div>` : ''}</td>`
        + `<td class="r">${h(won(it.quantity))}</td><td class="r">${showUnitPrice ? h(won(it.unit_price)) : '.'}</td><td class="memo">${h(cleanText(it.memo))}</td></tr>`;
    });
    out.push(`<section><div class="band">${mode === 'date' ? '' : `<span class="d">${h(dateText(date))} · </span>`}<b>${h(vendor || '거래처 없음')}</b><span class="n">${group.length}건</span></div>`
      + `<table><colgroup><col style="width:5%"><col style="width:28%"><col style="width:35%"><col style="width:7%"><col style="width:11%"><col style="width:14%"></colgroup>`
      + `<thead><tr><th class="c">No</th><th>품번 · 제조사</th><th>제품명 · 호환 OEM</th><th class="r">수량</th><th class="r">단가</th><th>비고</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`);
  }
  if (notes.length) {
    out.push(`<section><div class="band notes"><b>호환 OEM 번호 전체</b><span class="n">제품명 밑 두 줄을 넘는 부품만</span></div><table><colgroup><col style="width:5%"><col style="width:28%"><col></colgroup>`
      + `<thead><tr><th class="c">※</th><th>제품명 · 품번 · 제조사</th><th>호환 OEM 번호</th></tr></thead><tbody>`
      + notes.map((n) => `<tr><td class="c"><b>${n.mark}</b></td><td>${h(cleanText(n.it.product_name))} (No ${n.no})<div class="mk">${h(cleanText(n.it.part_no))}${cleanText(n.it.manufacturer) ? ' · ' + h(cleanText(n.it.manufacturer)) : ''}</div></td><td class="oemall">${h(n.text)}</td></tr>`).join('')
      + `</tbody></table></section>`);
  }
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${h(title)}</title><style>
@page { size: A4 portrait; margin: 12mm 11mm 13mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'Malgun Gothic', '맑은 고딕', sans-serif; font-size: 9.5pt; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
header { display: flex; align-items: flex-end; justify-content: space-between; border-bottom: 1.5pt solid ${ink}; padding: 0 2pt 3pt; margin-bottom: 9pt; }
header h1 { margin: 0; font-size: 15pt; color: ${ink}; }
header span { color: #444; font-size: 9.5pt; }
section { margin-bottom: 9pt; }
.band { background: ${band}; color: ${ink}; padding: 4pt 6pt; font-size: 11pt; break-after: avoid; }
.band .n { color: #333; font-size: 9.5pt; margin-left: 8pt; }
.band .d { font-size: 10pt; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
thead { display: table-header-group; }
th { font-size: 8.5pt; font-weight: normal; color: #333; text-align: left; padding: 3pt 4pt 2pt; border-bottom: 1.2pt solid #1F2A37; }
td { padding: 3pt 4pt; vertical-align: top; border-bottom: 0.6pt solid #C9CFD6; word-break: keep-all; overflow-wrap: anywhere; }
tbody tr:last-child td { border-bottom: 1.2pt solid #1F2A37; }
tr { break-inside: avoid; }
.c { text-align: center; } .r { text-align: right; white-space: nowrap; }
.mk { color: #444; } .oem { color: #555; font-size: 8.5pt; margin-top: 1pt; } .oem b { color: ${ink}; }
.memo { white-space: pre-wrap; } .oemall { font-size: 9pt; }
</style></head><body><header><h1>${h(title)}</h1><span>${items.length}건 · 거래처 ${vendors.size}곳</span></header>${out.join('')}</body></html>`;
}

function toBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const mode = body?.mode === 'date' ? 'date' : 'month';
    const date = String(body?.date || '');
    const month = String(body?.month || '');
    const debug = body?.debug === true;
    const colorInk = body?.colorInk !== false;
    const showUnitPrice = body?.showUnitPrice !== false;

    let query;
    let label;
    if (mode === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Response.json({ error: '날짜를 확인해 주세요.' }, { status: 400 });
      query = { purchase_date: date };
      label = date;
    } else {
      if (!/^\d{4}-\d{2}$/.test(month)) return Response.json({ error: '월을 확인해 주세요.' }, { status: 400 });
      const [year, mon] = month.split('-').map(Number);
      const lastDay = new Date(year, mon, 0).getDate();
      query = { purchase_date: { $gte: `${month}-01`, $lte: `${month}-${String(lastDay).padStart(2, '0')}` } };
      label = month;
    }

    const page = await base44.entities.PurchaseItem.filter(query, { limit: 500 });
    if (page?.has_more) return Response.json({ error: '출력 가능한 500건을 초과했습니다. 날짜별로 나누어 내려받아 주세요.' }, { status: 400 });
    const items = (page?.items || []).slice().sort((a, b) => {
      if (a.purchase_date !== b.purchase_date) return a.purchase_date < b.purchase_date ? -1 : 1;
      const vendorCompare = String(a.vendor_name || '').localeCompare(String(b.vendor_name || ''), 'ko');
      if (vendorCompare) return vendorCompare;
      const ac = String(a.created_date || '');
      const bc = String(b.created_date || '');
      if (ac === bc) return 0;
      return ac < bc ? -1 : 1;
    });

    if (!items.length) return Response.json({ empty: true, count: 0 });

    // 호환 정품 번호를 못 가져오면 그 부분만 빼고 출력한다
    const oemMap = await loadOemMap(base44, items).catch(() => new Map());
    if (body?.format === 'html') return Response.json({ html: buildHtml(items, mode, label, showUnitPrice, oemMap, colorInk), count: items.length });
    const { sheet, debugRows, lastRow } = buildSheet(items, mode, label, showUnitPrice, oemMap, colorInk);

    const zip = zipSync(
      {
        '[Content_Types].xml': strToU8(CONTENT_TYPES),
        '_rels/.rels': strToU8(ROOT_RELS),
        'xl/workbook.xml': strToU8(WORKBOOK),
        'xl/_rels/workbook.xml.rels': strToU8(WORKBOOK_RELS),
        'xl/styles.xml': strToU8(buildStyles(colorInk)),
        'xl/worksheets/sheet1.xml': strToU8(sheet),
        'xl/sharedStrings.xml': strToU8(sharedStringsXml()),
      },
      { level: 6 }
    );

    const result = {
      filename: mode === 'date' ? `매입내역_${label}.xlsx` : `매입내역_${label}.xlsx`,
      base64: toBase64(zip),
      count: items.length,
      lastRow,
    };
    if (debug) result.rows = debugRows;
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}