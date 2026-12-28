import { isPlanned } from '@/lib/purchase-status';
import { base44 } from '@/api/base44Client';
import { itemOemNumbers, matchesQuery } from '@/lib/search';

const clean = (value) => String(value ?? '').trim();
const normalize = (value) => clean(value).toLocaleLowerCase();

export function partKey(item) {
  const number = clean(item.part_no);
  return JSON.stringify([number ? 'part' : 'name', normalize(number || item.product_name), normalize(item.manufacturer)]);
}

export function historyUrl(item) {
  return '/parts/history?key=' + encodeURIComponent(partKey(item));
}

// 역대 최고 매입가의 부가세(10%)가 이 금액 이하인 부품은 역대 최저가를 비교하지 않는다
// (1원·0원처럼 잘못 넣은 단가가 최저가로 나오는 것을 막는다).
export const MIN_COMPARE_VAT_LIMIT = 200;
export const skipsMinCompare = (maxPrice) => (Number(maxPrice) || 0) * 0.1 <= MIN_COMPARE_VAT_LIMIT;

export function buildParts(items) {
  const parts = new Map();
  const sorted = [...items].sort((a,b) => String(b.purchase_date || '').localeCompare(String(a.purchase_date || '')) || String(b.updated_date || b.created_date || '').localeCompare(String(a.updated_date || a.created_date || '')));
  for (const item of sorted) {
    const partNo = clean(item.part_no), name = clean(item.product_name), manufacturer = clean(item.manufacturer);
    if (!partNo && !name) continue;
    const key = partKey(item);
    if (!parts.has(key)) {
      parts.set(key, { key, part_no: partNo, manufacturer, product_name: name,
        unit_price: Number(item.unit_price) || 0, memo: clean(item.memo),
        oem_part_no:item.oem_part_no || '',oem_manufacturer:item.oem_manufacturer || '',last_date: item.purchase_date, item_oem_numbers: [], min_price: null, max_price: 0, count: 0, total_quantity: 0, planned_quantity: 0, vendors: [], names: [] });
    }
    const part = parts.get(key);
    if(!part.oem_part_no && item.oem_part_no)part.oem_part_no=item.oem_part_no;
    if(!part.oem_manufacturer && item.oem_manufacturer)part.oem_manufacturer=item.oem_manufacturer;
    for(const oemNo of itemOemNumbers(item))if(!part.item_oem_numbers.some(v=>v.toLowerCase()===oemNo.toLowerCase()))part.item_oem_numbers.push(oemNo);
    part.count += 1;
    if(isPlanned(item)) part.planned_quantity += Number(item.quantity) || 0;
    else {
      part.total_quantity += Number(item.quantity) || 0;
      const price = Number(item.unit_price) || 0;
      if (price > 0 && (part.min_price == null || price < part.min_price)) part.min_price = price;
      if (price > part.max_price) part.max_price = price;
    }
    if (item.vendor_name && !part.vendors.includes(item.vendor_name)) part.vendors.push(item.vendor_name);
    if (name && !part.names.includes(name)) part.names.push(name);
  }
  for (const part of parts.values()) if (part.min_price != null && skipsMinCompare(part.max_price)) { part.min_price = null; part.min_skipped = true; }
  return [...parts.values()].sort((a,b) => a.part_no.localeCompare(b.part_no,'ko',{numeric:true}) || a.product_name.localeCompare(b.product_name,'ko'));
}

export async function loadPurchaseHistory(query = {}) {
  const items = [];
  const seen = new Set();
  let cursor;
  do {
    const page = await base44.entities.PurchaseItem.filter(query, { sort: '-purchase_date', limit: 500, ...(cursor ? { cursor } : {}) });
    items.push(...(page.items || []));
    if (!page.has_more) break;
    if (!page.next_cursor || seen.has(page.next_cursor)) throw new Error('전체 부품 목록을 불러오지 못했습니다. 다시 시도해 주세요.');
    cursor = page.next_cursor;
    seen.add(cursor);
  } while (true);
  return items;
}

// ── 직접 만든 부품(ManualPart): 매입 전에 부품 목록에서 미리 등록한 부품 ──
export async function loadManualParts() {
  const rows = [], seen = new Set();
  let cursor;
  do {
    const page = await base44.entities.ManualPart.filter({}, { sort: '-created_date', limit: 500, ...(cursor ? { cursor } : {}) });
    rows.push(...(page.items || []));
    if (!page.has_more || !page.next_cursor || seen.has(page.next_cursor)) break;
    cursor = page.next_cursor; seen.add(cursor);
  } while (true);
  return rows;
}

/** 직접 만든 부품을 매입 품목 모양으로(자동완성 후보·연동용). 거래처·수량·단가는 비어 있다. */
export function manualAsItem(row) {
  const oem = (row.oem_part_nos || []).filter(Boolean);
  return { id: 'manual:' + row.id, manual_id: row.id, manual: true, part_no: clean(row.part_no), manufacturer: clean(row.manufacturer), product_name: clean(row.product_name),
    oem_part_no: oem[0] || '', oem_part_nos: oem, oem_manufacturer: clean(row.oem_manufacturer), memo: clean(row.memo),
    vendor_name: '', purchase_date: '', quantity: '', unit_price: '', created_date: row.created_date };
}

/** 매입으로 모은 부품 + 직접 만든 부품. 같은 부품이 이미 매입에 있으면 정품 번호·비고만 보탠다. */
export function mergeManualParts(parts, manualRows) {
  const byKey = new Map(parts.map((p) => [p.key, p]));
  const out = [...parts];
  for (const row of manualRows || []) {
    const item = manualAsItem(row);
    if (!item.part_no && !item.product_name) continue;
    const key = partKey(item);
    const existing = byKey.get(key);
    if (existing) {
      existing.manual_id ||= row.id;
      for (const n of item.oem_part_nos) if (!existing.item_oem_numbers.some((v) => v.toLowerCase() === n.toLowerCase())) existing.item_oem_numbers.push(n);
      if (!existing.oem_manufacturer && item.oem_manufacturer) existing.oem_manufacturer = item.oem_manufacturer;
      if (!existing.memo && item.memo) existing.memo = item.memo;
      continue;
    }
    const part = { key, part_no: item.part_no, manufacturer: item.manufacturer, product_name: item.product_name, unit_price: 0, memo: item.memo,
      oem_part_no: item.oem_part_no, oem_manufacturer: item.oem_manufacturer, last_date: '', item_oem_numbers: [...item.oem_part_nos], min_price: null,
      count: 0, total_quantity: 0, planned_quantity: 0, vendors: [], names: item.product_name ? [item.product_name] : [], manual_id: row.id, manual_only: true, created_date: row.created_date };
    byKey.set(key, part); out.push(part);
  }
  return out;
}

export async function loadParts() {
  const [items, manual] = await Promise.all([loadPurchaseHistory(), loadManualParts().catch(() => [])]);
  return mergeManualParts(buildParts(items), manual);
}

/** 매입 입력 자동완성 후보: 매입 기록 + 직접 만든 부품 */
export async function loadCandidateItems() {
  const [items, manual] = await Promise.all([loadPurchaseHistory(), loadManualParts().catch(() => [])]);
  return [...items, ...manual.map(manualAsItem)];
}

export function filterParts(parts, query) {
  const q = normalize(query);
  // 품번·제조사·정품(OEM) 번호 전체·OEM 제조사·제품명(예전 이름 포함)·닉네임·비고·거래처로 찾는다. 띄어쓰기·점·하이픈 차이는 무시한다.
  return parts.filter((part) => !q || matchesQuery([part.part_no, part.manufacturer, part.oem_part_no, ...(part.oem_numbers || part.item_oem_numbers || []), part.oem_manufacturer, part.product_name, part.memo, ...part.vendors, ...part.names, ...(part.nicknames || []), ...(part.fit_words || []), part.class_type, ...(part.class_systems || [])], query));
}
