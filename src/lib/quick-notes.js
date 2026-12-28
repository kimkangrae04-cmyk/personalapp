// 빠른 매입 노트: 위젯에서 바로 적어 두는 매입 메모(QuickNote 표). 골라서 "매입 반영"하면 새 매입일 등록과 같은 과정
// (위험 품목 확인 → 더 싸게 산 기록 확인 → 부품명 확인 → 저장)으로 매입 내역(PurchaseItem)에 들어가고, 노트는 지워진다.
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { itemOemNumbers } from '@/lib/search';
import { keyOf, savePurchase, UNDECIDED_VENDOR, UNDECIDED_ONLY_FUTURE_MESSAGE } from '@/lib/purchases';
import { statusForDate } from '@/lib/purchase-status';
import { blockHazards } from '@/lib/hazard-guard';
import { confirmCheaper } from '@/lib/cheaper-confirm';
import { cleanFitments } from '@/lib/part-fitment';

const clean = (v) => String(v ?? '').trim();
const toNum = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return isFinite(n) ? n : 0; };

export const emptyNote = (vendor = '') => ({ vendor_name: vendor, part_no: '', manufacturer: '', product_name: '', oem_part_no: '', oem_part_nos: [], oem_manufacturer: '', quantity: '1', unit_price: '', memo: '' });

/** 저장할 모양으로 다듬는다 */
export function cleanNote(n) {
  const oems = itemOemNumbers(n);
  return {
    vendor_name: clean(n.vendor_name), part_no: clean(n.part_no), manufacturer: clean(n.manufacturer), product_name: clean(n.product_name),
    oem_part_no: oems[0] || '', oem_part_nos: oems, oem_manufacturer: clean(n.oem_manufacturer),
    quantity: toNum(n.quantity), unit_price: toNum(n.unit_price), memo: clean(n.memo),
    fitments: Array.isArray(n.fitments) ? cleanFitments(n.fitments) : null, // 적용 차량(손댄 노트만, 아니면 null)
    // 실무자 모드: 현장 주의 확인을 다 체크하지 않고 적은 노트
    caution_unchecked: Boolean(n.caution_unchecked), caution_groups: Array.isArray(n.caution_groups) ? n.caution_groups.slice(0, 5) : [],
  };
}

/** 노트에 무엇이든 적혀 있으면 true (빈 노트는 저장하지 않는다) */
export const noteHasContent = (n) => Boolean(clean(n.part_no) || clean(n.product_name) || clean(n.memo));

/** 매입 반영에 모자란 것. 없으면 빈 배열 */
export function noteProblems(n, date) {
  const out = [];
  const vendor = clean(n.vendor_name);
  if (!vendor) out.push('거래처');
  else if (vendor === UNDECIDED_VENDOR && statusForDate(date) !== 'planned') out.push('거래처(미정은 미래 날짜만)');
  if (!clean(n.part_no) && !clean(n.product_name)) out.push('품번 또는 제품명');
  if (!(toNum(n.quantity) > 0)) out.push('수량');
  return out;
}

export const noteAmount = (n) => toNum(n.quantity) * toNum(n.unit_price);

export async function listNotes() {
  const rows = await loadAll('QuickNote', {}, 'created_date');
  return rows;
}

export const addNote = (n) => base44.entities.QuickNote.create(cleanNote(n));
export const updateNote = (id, n) => base44.entities.QuickNote.update(id, cleanNote(n));
export const deleteNote = (id) => base44.entities.QuickNote.delete(id);

/** 노트 → 새 매입일 등록 화면과 같은 거래처 묶음(blocks) */
export function notesToBlocks(notes) {
  const map = new Map();
  for (const n of notes) {
    const vendor = clean(n.vendor_name);
    if (!map.has(vendor)) map.set(vendor, { key: keyOf(), vendor, items: [] });
    map.get(vendor).items.push({
      key: keyOf(), part_no: clean(n.part_no), manufacturer: clean(n.manufacturer), product_name: clean(n.product_name),
      oem_part_no: clean(n.oem_part_no), oem_part_nos: itemOemNumbers(n), oem_manufacturer: clean(n.oem_manufacturer),
      quantity: String(n.quantity ?? ''), unit_price: String(n.unit_price ?? ''), memo: clean(n.memo), image_url: '',
      fitments: Array.isArray(n.fitments) ? n.fitments : undefined,
    });
  }
  return [...map.values()];
}

/**
 * 고른 노트를 date 매입으로 반영한다. 확인 창에서 취소하면 { canceled: true }.
 * 반영한 노트는 지운다. 반환: { count, date, planned }
 */
export async function reflectNotes(notes, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw new Error('매입 날짜를 확인해 주세요.');
  if (!notes.length) throw new Error('반영할 노트를 골라 주세요.');
  const bad = notes.map((n) => noteProblems(n, date)).find((p) => p.length);
  if (bad) {
    if (bad.some((p) => p.startsWith('거래처(미정'))) throw new Error(UNDECIDED_ONLY_FUTURE_MESSAGE);
    throw new Error('채워야 할 칸이 있는 노트가 있습니다: ' + bad.join(', '));
  }
  const blocks = notesToBlocks(notes);
  if (await blockHazards(blocks)) return { canceled: true };
  if (!(await confirmCheaper(blocks))) return { canceled: true };
  const count = await savePurchase(date, blocks);
  // 매입은 저장됐다. 노트 지우기가 실패해도 매입을 되돌리지 않는다(남은 노트는 사용자가 지울 수 있다).
  const failed = [];
  for (const n of notes) { try { await deleteNote(n.id); } catch { failed.push(n.id); } }
  return { count, date, planned: statusForDate(date) === 'planned', leftover: failed.length };
}

/** 매입 예정(아직 매입 확인 전) 품목 */
export async function listPlanned() {
  const page = await base44.entities.PurchaseItem.filter({ purchase_status: 'planned' }, { sort: 'purchase_date', limit: 1000 });
  return page.items || [];
}

export const confirmPlanned = (item) => base44.entities.PurchaseItem.update(item.id, { purchase_status: 'confirmed', confirmed_at: new Date().toISOString() });

/** 날짜별 매입 건수(양식 뽑기 목록용). 최근 날짜 먼저 */
export async function listPurchaseDays() {
  const res = await base44.entities.PurchaseItem.aggregate({ groupBy: 'purchase_date' });
  return (res.rows || []).filter((r) => r.purchase_date).map((r) => ({ date: r.purchase_date, count: r.count })).sort((a, b) => (a.date < b.date ? 1 : -1));
}

