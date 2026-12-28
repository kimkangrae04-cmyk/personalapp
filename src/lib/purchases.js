import { alertDialog } from '@/lib/confirm-dialog';
import { loadPurchaseHistory, partKey } from '@/lib/parts';
import { attachPartImages } from '@/lib/part-images';
import { itemOemNumbers } from '@/lib/search';
import { statusForDate } from '@/lib/purchase-status';
import { ensureManufacturers } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';
import { base44 } from '@/api/base44Client';
import { purchaseLedgerExport } from '@/functions/purchaseLedgerExport';
import { readColorInk, readShowUnitPrice } from '@/lib/print-ink';
import { collectItemLinks, saveItemLinks } from '@/lib/item-links';
import { resolveNames } from '@/lib/name-conflicts';
import { formItemKey } from '@/lib/item-links';
import { loadPartSpecs, savePartSpecs } from '@/lib/part-spec-store';
import { specsKey } from '@/lib/part-specs';
import { saveChangedFitments } from '@/lib/part-fitment-store';
import { HAZARD_MESSAGE, findHazardItems } from '@/lib/part-flags';
import { cleanNicknames, loadPartNicknames, savePartNicknames } from '@/lib/part-nicknames';
import { fetchPartBadges, hasOemBadge, setOemBadge } from '@/lib/part-badges';

const toNum = (v) => {
  const n = Number(v);
  return isFinite(n) ? n : 0;
};

export const keyOf = () => Math.random().toString(36).slice(2, 10);

// 거래처 '미정': 미리 매입을 등록할 때 거래처가 아직 정해지지 않았다는 뜻. 거래처 목록(Vendor)에는 추가하지 않는다.
export const UNDECIDED_VENDOR = '미정';
// '미정' 거래처는 미래 날짜(매입 예정)에만 쓸 수 있다.
export const UNDECIDED_ONLY_FUTURE_MESSAGE = "거래처 '미정'은 미래 날짜(매입 예정)에만 쓸 수 있습니다. 거래처를 입력해 주세요.";
export const hasUndecidedVendor = (blocks) => (blocks || []).some((block) => String(block.vendor || '').trim() === UNDECIDED_VENDOR);

export const emptyItem = () => ({
  key: keyOf(),
  part_no: '',
  oem_part_no: '',
  oem_part_nos: [],
  oem_manufacturer: '',
  manufacturer: '',
  product_name: '',
  quantity: '',
  unit_price: '',
  memo: '',
  image_url: '',
});

export const emptyBlock = () => ({ key: keyOf(), vendor: '', items: [emptyItem()] });

export const itemAmount = (item) => toNum(item?.quantity) * toNum(item?.unit_price);

export const blocksTotal = (blocks) =>
  (blocks || []).reduce((sum, b) => sum + (b.items || []).reduce((s, it) => s + itemAmount(it), 0), 0);

export async function listVendors() {
  const page = await base44.entities.Vendor.list({ sort: 'name', limit: 500 });
  return page.items || [];
}

export async function listDates() {
  const res = await base44.entities.PurchaseItem.list({ distinct: 'purchase_date' });
  return (res.items || []).filter(Boolean).sort().reverse();
}

export function monthRange(month) {
  const [year, mon] = String(month).split('-').map(Number);
  const lastDay = new Date(year, mon, 0).getDate();
  return { $gte: `${month}-01`, $lte: `${month}-${String(lastDay).padStart(2, '0')}` };
}

export async function listMonthItems(month) {
  return { items: await loadPurchaseHistory({ purchase_date: monthRange(month) }), hasMore: false };
}

export async function listDateItems(date) {
  return loadPurchaseHistory({ purchase_date: date });
}

export async function ensureVendors(names) {
  const clean = [...new Set((names || []).map((n) => String(n || '').trim()).filter((n) => n && n !== UNDECIDED_VENDOR))];
  if (!clean.length) return;
  const existing = await listVendors();
  const have = new Set(existing.map((v) => v.name));
  const missing = clean.filter((n) => !have.has(n));
  if (missing.length) await base44.entities.Vendor.bulkCreate(missing.map((name) => ({ name })));
}

export function collectItems(date, blocks) {
  const rows = [];
  (blocks || []).forEach((block) => {
    const vendor = String(block.vendor || '').trim();
    if (!vendor) return;
    (block.items || []).forEach((item) => {
      const product = String(item.product_name || '').trim();
      const part = String(item.part_no || '').trim();
      if (!product && !part) return;
      rows.push({
        purchase_date: date,
        purchase_status: statusForDate(date),
        vendor_name: vendor,
        part_no: part,
        manufacturer: String(item.manufacturer || '').trim(),
        ...(itemOemNumbers(item).length?{oem_part_no:itemOemNumbers(item)[0],oem_part_nos:itemOemNumbers(item)}:{}),
        ...(String(item.oem_manufacturer || '').trim()?{oem_manufacturer:String(item.oem_manufacturer).trim()}:{}),
        product_name: product,
        quantity: toNum(item.quantity),
        unit_price: toNum(item.unit_price),
        memo: String(item.memo || '').trim(),
      });
    });
  });
  return rows;
}

export async function savePurchase(date, blocks) {
  const rows = collectItems(date, blocks);
  if (!rows.length) return 0;
  // 위험 품목은 매입(주문)할 수 없다(화면에서 먼저 막지만, 저장 직전에도 한 번 더 확인한다).
  const hazards = await findHazardItems(blocks);
  if (hazards.length) throw new Error(HAZARD_MESSAGE + ' (' + hazards.map((h) => h.name).join(', ') + ')');
  // 같은 부품(품번+제조사)인데 부품명이 전과 다르면 물어본다(이름 바꾸기 / 기존 이름 유지). 비어 있으면 등록된 이름으로 채운다.
  await resolveNames(rows);
  const images = [];
  (blocks || []).forEach((block) => {
    if (!String(block.vendor || '').trim()) return;
    (block.items || []).forEach((item) => {
      if (!item.image_url) return;
      if (!String(item.product_name || '').trim() && !String(item.part_no || '').trim()) return;
      images.push({ part_key: partKey({ part_no: String(item.part_no || '').trim(), product_name: String(item.product_name || '').trim(), manufacturer: String(item.manufacturer || '').trim() }), file_url: item.image_url });
    });
  });
  await ensureVendors((blocks || []).map((b) => b.vendor));
  await ensureManufacturers(rows.flatMap(item => [item.manufacturer,item.oem_manufacturer]));
  await base44.entities.PurchaseItem.bulkCreate(rows);
  if (images.length) await attachPartImages(images);
  // 품목마다 넣은 스펙(방향·발전기 정격 등). 손댄 품목만, 저장된 스펙과 다를 때만 저장한다.
  const specItems = (blocks || []).filter((b) => String(b.vendor || '').trim()).flatMap((b) => b.items || []).filter((it) => it.specs !== undefined && formItemKey(it));
  if (specItems.length) {
    try {
      const stored = await loadPartSpecs();
      const done = new Set();
      for (const it of specItems) {
        const key = formItemKey(it);
        if (done.has(key)) continue;
        done.add(key);
        if (specsKey(it.specs) !== specsKey(stored.get(key)?.specs || [])) await savePartSpecs(key, it.specs, stored.get(key));
      }
    } catch (err) { alertDialog({ title: '매입은 저장했지만 스펙을 저장하지 못했습니다', description: '부품 상세에서 다시 넣어 주세요. ' + (err?.message || '') }); }
  }
  // 품목마다 넣은 적용 차량(모델·마력·배기 규제). 손댄 품목만 저장한다.
  try { await saveChangedFitments((blocks || []).filter((b) => String(b.vendor || '').trim()).flatMap((b) => b.items || []).map((it) => ({ key: formItemKey(it), fitments: it.fitments }))); }
  catch (err) { alertDialog({ title: '매입은 저장했지만 적용 차량을 저장하지 못했습니다', description: '부품 상세 → 편집에서 다시 넣어 주세요. ' + (err?.message || '') }); }
  // 품목마다 넣은 닉네임. 손댄 품목만, 저장된 닉네임과 다를 때만 저장한다.
  const nickItems = (blocks || []).filter((b) => String(b.vendor || '').trim()).flatMap((b) => b.items || []).filter((it) => it.nicknames !== undefined && formItemKey(it));
  if (nickItems.length) {
    try {
      const stored = await loadPartNicknames();
      const merged = new Map();
      for (const it of nickItems) { const key = formItemKey(it); merged.set(key, cleanNicknames([...(merged.get(key) || []), ...it.nicknames])); }
      for (const [key, list] of merged) if (JSON.stringify(list) !== JSON.stringify(stored.get(key)?.nicknames || [])) await savePartNicknames(key, list, stored.get(key));
    } catch (err) { alertDialog({ title: '매입은 저장했지만 닉네임을 저장하지 못했습니다', description: '부품 상세 → 편집에서 다시 넣어 주세요. ' + (err?.message || '') }); }
  }
  // 품목마다 켠/끈 OEM 배지(1티어 · 정품급). 손댄 품목만, 저장된 값과 다를 때만 저장한다.
  const badgeItems = (blocks || []).filter((b) => String(b.vendor || '').trim()).flatMap((b) => b.items || []).filter((it) => it.oem_badge !== undefined && formItemKey(it));
  if (badgeItems.length) {
    try {
      const stored = await fetchPartBadges();
      const want = new Map();
      for (const it of badgeItems) want.set(formItemKey(it), Boolean(it.oem_badge));
      for (const [key, on] of want) if (on !== hasOemBadge(stored.get(key))) await setOemBadge(key, on, stored.get(key));
    } catch (err) { alertDialog({ title: '매입은 저장했지만 OEM 배지를 저장하지 못했습니다', description: '부품 상세 → 편집에서 다시 넣어 주세요. ' + (err?.message || '') }); }
  }
  // 품목마다 고른 부품 연결(호환·형제·의존). 매입은 이미 저장됐으므로 실패해도 매입을 되돌리지 않는다.
  try { const n = await saveItemLinks(collectItemLinks(blocks)); if (n) queryClientInstance.invalidateQueries({ queryKey: ['parts-for-links'] }); }
  catch (err) { alertDialog({ title: '매입은 저장했지만 부품 연결을 저장하지 못했습니다', description: '부품 목록 → 고급 작업에서 다시 연결해 주세요. ' + (err?.message || '') }); }
  queryClientInstance.invalidateQueries({ queryKey: ['purchase-candidates'] });
  return rows.length;
}

export function groupByDate(items) {
  const map = new Map();
  (items || []).forEach((item) => {
    const key = item.purchase_date;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  });
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, list]) => ({ date, items: list }));
}

export async function downloadLedger(params) {
  const res = await purchaseLedgerExport({ ...params, colorInk: readColorInk(), showUnitPrice: readShowUnitPrice() });
  const data = res?.data || res;
  if (data?.empty) return { empty: true };
  if (!data?.base64) throw new Error(data?.error || '엑셀 파일을 만들지 못했습니다.');
  const binary = atob(data.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = data.filename || '매입내역.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { count: data.count, filename: data.filename };
}