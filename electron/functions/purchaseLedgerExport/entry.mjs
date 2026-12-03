import { createClientFromRequest } from '../sdk-stub.mjs';
import { zipSync, strToU8 } from 'fflate';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const HEADERS = ['', '거래처명', '품번', '제조사', '제품명', '수량', '단가', '비고'];

function esc(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function textCell(ref, value, style) {
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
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
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

const WORKBOOK = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="거래내역" sheetId="1" r:id="rId1"/></sheets></workbook>`;

const WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="0.0"/><numFmt numFmtId="165" formatCode="#,##0.0"/></numFmts><fonts count="3"><font><sz val="11"/><color rgb="FF000000"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4F81BD"/><bgColor rgb="FF4F81BD"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function buildStyles(colorInk) {
  if (colorInk) return STYLES;
  return STYLES.replace(/<fgColor rgb="FF4F81BD"\/>/g, '<fgColor rgb="FFFFFFFF"/>')
    .replace(/<bgColor rgb="FF4F81BD"\/>/g, '<bgColor rgb="FFFFFFFF"/>')
    .replace(/<color rgb="FFFFFFFF"\/>/g, '<color rgb="FF000000"/>');
}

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
const textWidth = (s) => [...String(s || '')].reduce((n, ch) => n + (/[ᄀ-ᇿ㄰-㆏가-힣一-鿿]/.test(ch) ? 2 : 1.05), 0);
const linesFor = (s, width) => Math.max(1, Math.ceil(textWidth(s) / Math.max(4, width - 2)));

function buildSheet(items, mode = 'date', label = '', showUnitPrice = true, oemMap = new Map()) {
  const rowXml = [];
  const mergeXml = ['A1:H1'];
  const debugRows = [];

  // row 1: title band, row 2: headers
  rowXml.push(`<row r="1" ht="22" customHeight="1"><c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">${esc(mode === 'date' ? `날짜/ ${label.slice(0,4)}년 ${label.slice(5,7)}월 ${label.slice(8,10)}일 ${WEEK[new Date(label + 'T12:00:00+09:00').getUTCDay()]}요일` : `매입내역 / ${label}`)}</t></is></c></row>`);
  const headerCells = HEADERS.map((h, idx) => {
    const ref = `${String.fromCharCode(65 + idx)}2`;
    return h ? textCell(ref, h, 2) : `<c r="${ref}" s="2"/>`;
  });
  rowXml.push(`<row r="2" ht="21.75" customHeight="1">${headerCells.join('')}</row>`);

  let r = 3;
  let i = 0;
  while (i < items.length) {
    const dateKey = items[i].purchase_date;
    const group = [];
    while (i < items.length && items[i].purchase_date === dateKey) {
      group.push(items[i]);
      i += 1;
    }
    const startRow = r;
    group.forEach((it, gi) => {
      const cells = [];
      cells.push(mode === 'date' ? numCell(`A${r}`, r - 2, 4) : (gi === 0 ? textCell(`A${r}`, dateText(dateKey), 4) : textCell(`A${r}`, '', 4)));
      cells.push(textCell(`B${r}`, it.vendor_name, 3));
      cells.push(textCell(`C${r}`, it.part_no, 3));
      cells.push(textCell(`D${r}`, it.manufacturer || '', 4));
      cells.push(textCell(`E${r}`, it.product_name, 3));
      cells.push(numCell(`F${r}`, it.quantity, 5));
      cells.push(showUnitPrice ? numCell(`G${r}`, it.unit_price, 6) : textCell(`G${r}`, '.', 4));
      cells.push(textCell(`H${r}`, it.memo, 3));
      rowXml.push(`<row r="${r}" ht="19.5" customHeight="1">${cells.join('')}</row>`);
      debugRows.push([dateText(dateKey), it.vendor_name || '', it.part_no || '', it.manufacturer || '', it.product_name || '', it.quantity || 0, showUnitPrice ? (it.unit_price || 0) : '.', it.memo || '']);
      r += 1;
    });
    if (mode !== 'date' && r - 1 > startRow) mergeXml.push(`A${startRow}:A${r - 1}`);
  }

  // 표 아래: 품번과 다른 호환 정품(OEM) 번호가 있는 부품만 한 줄씩(같은 부품은 한 번). 품번과 같은 번호는 빼고, 남는 번호가 없으면 줄도 만들지 않는다.
  const compat = [], seenKeys = new Set();
  items.forEach((it, idx) => {
    const key = partKeyOf(it);
    if (seenKeys.has(key)) return;
    const own = looseNo(it.part_no);
    const numbers = (oemMap.get(key) || []).filter((n) => looseNo(n) && looseNo(n) !== own);
    if (!numbers.length) return;
    seenKeys.add(key);
    compat.push({ it, no: idx + 1, numbers });
  });
  if (compat.length) {
    r += 1; // 표와 한 줄 띄운다
    rowXml.push(`<row r="${r}" ht="21" customHeight="1">${textCell(`A${r}`, '호환 정품(OEM) 부품 번호 · 품번과 다른 번호만', 1)}${'BCDEFGH'.split('').map((c) => `<c r="${c}${r}" s="1"/>`).join('')}</row>`);
    mergeXml.push(`A${r}:H${r}`);
    r += 1;
    rowXml.push(`<row r="${r}" ht="19.5" customHeight="1">${textCell(`A${r}`, mode === 'date' ? 'No' : '날짜', 2)}${textCell(`B${r}`, '제품명', 2)}${textCell(`C${r}`, '품번', 2)}${textCell(`D${r}`, '제조사', 2)}${textCell(`E${r}`, '호환 정품(OEM) 번호', 2)}<c r="F${r}" s="2"/><c r="G${r}" s="2"/><c r="H${r}" s="2"/></row>`);
    mergeXml.push(`E${r}:H${r}`);
    r += 1;
    for (const { it, no, numbers } of compat) {
      const list = numbers.join(', ');
      const oemMaker = cleanText(it.oem_manufacturer);
      const text = (oemMaker ? oemMaker + ' · ' : '') + list;
      const lines = Math.max(linesFor(text, 30 + 12 + 15 + 18.875), linesFor(it.product_name, 20), linesFor(it.part_no, 25));
      const ht = Math.max(19.5, lines * 15 + 4.5);
      const first = mode === 'date' ? numCell(`A${r}`, no, 4) : textCell(`A${r}`, dateText(it.purchase_date), 4);
      rowXml.push(`<row r="${r}" ht="${ht}" customHeight="1">${first}${textCell(`B${r}`, it.product_name, 7)}${textCell(`C${r}`, it.part_no, 7)}${textCell(`D${r}`, it.manufacturer || '', 4)}${textCell(`E${r}`, text, 7)}<c r="F${r}" s="7"/><c r="G${r}" s="7"/><c r="H${r}" s="7"/></row>`);
      mergeXml.push(`E${r}:H${r}`);
      r += 1;
    }
  }

  const lastRow = r - 1;
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:H${lastRow}"/><sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A3" sqref="A3"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16.5"/><cols><col min="1" max="1" width="${mode === 'date' ? 4.25 : 13}" customWidth="1"/><col min="2" max="2" width="20" customWidth="1"/><col min="3" max="3" width="25" customWidth="1"/><col min="4" max="4" width="14" customWidth="1"/><col min="5" max="5" width="30" customWidth="1"/><col min="6" max="6" width="12" customWidth="1"/><col min="7" max="7" width="15" customWidth="1"/><col min="8" max="8" width="18.875" customWidth="1"/></cols><sheetData>${rowXml.join('')}</sheetData><mergeCells count="${mergeXml.length}">${mergeXml.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;

  return { sheet, debugRows, lastRow };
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
    const { sheet, debugRows, lastRow } = buildSheet(items, mode, label, showUnitPrice, oemMap);

    const zip = zipSync(
      {
        '[Content_Types].xml': strToU8(CONTENT_TYPES),
        '_rels/.rels': strToU8(ROOT_RELS),
        'xl/workbook.xml': strToU8(WORKBOOK),
        'xl/_rels/workbook.xml.rels': strToU8(WORKBOOK_RELS),
        'xl/styles.xml': strToU8(buildStyles(colorInk)),
        'xl/worksheets/sheet1.xml': strToU8(sheet),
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