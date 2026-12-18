// 단가 문의(PriceQuote): 매입하지 않고 거래처에 단가만 물어본 기록(제시가).
// 더 싸게 들여온 기록 확인(매입 입력·저장)에 매입 기록과 함께 들어가고,
// 이미 주문·매입한 품목보다 싼 제시가가 있으면 그 품목에 알린다.
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll, ensureManufacturers } from '@/lib/catalog';
import { ensureVendors } from '@/lib/purchases';
import { partKey } from '@/lib/parts';
import { queryClientInstance } from '@/lib/query-client';

export const QUOTES_QUERY = ['price-quotes'];
const EMPTY = [];
const clean = (v) => String(v ?? '').trim();
const toNum = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };

/** 매입 기록과 같은 모양으로(비교용): quote: true, purchase_date = 물어본 날 */
export async function loadQuotes() {
  const rows = await loadAll('PriceQuote');
  return rows.map((q) => ({ ...q, quote: true, purchase_date: q.quote_date, unit_price: toNum(q.unit_price) }));
}
export function useQuotes() {
  const q = useQuery({ queryKey: QUOTES_QUERY, queryFn: loadQuotes, staleTime: 30_000 });
  return q.data || EMPTY;
}
export const fetchQuotes = () => queryClientInstance.fetchQuery({ queryKey: QUOTES_QUERY, queryFn: loadQuotes, staleTime: 10_000 });

export const emptyQuoteRow = () => ({ key: Math.random().toString(36).slice(2), part_no: '', manufacturer: '', product_name: '', unit_price: '', memo: '' });

/** 저장할 행들(품번이나 제품명, 단가가 있는 행만) */
export function quoteRows(date, vendor, rows) {
  const v = clean(vendor);
  return (rows || [])
    .map((r) => ({ quote_date: date, vendor_name: v, part_no: clean(r.part_no), manufacturer: clean(r.manufacturer), product_name: clean(r.product_name), unit_price: toNum(r.unit_price), memo: clean(r.memo) }))
    .filter((r) => (r.part_no || r.product_name) && r.unit_price > 0);
}

export async function saveQuotes(rows) {
  if (!rows.length) return 0;
  await ensureVendors([...new Set(rows.map((r) => r.vendor_name))]);
  await ensureManufacturers(rows.map((r) => r.manufacturer));
  await base44.entities.PriceQuote.bulkCreate(rows);
  await queryClientInstance.invalidateQueries({ queryKey: QUOTES_QUERY });
  return rows.length;
}

export async function deleteQuote(id) {
  await base44.entities.PriceQuote.delete(id);
  await queryClientInstance.invalidateQueries({ queryKey: QUOTES_QUERY });
}

/** 이 품목(주문·매입)보다 싼 제시가: 거래처마다 가장 싼 것, 싼 순서 */
export function cheaperQuotes(quotes, item) {
  const price = toNum(item?.unit_price);
  if (!price) return [];
  const key = partKey(item);
  const best = new Map();
  for (const q of quotes) {
    if (q.unit_price <= 0 || q.unit_price >= price || partKey(q) !== key) continue;
    if (clean(q.vendor_name) === clean(item.vendor_name) && q.quote_date <= String(item.purchase_date || '')) continue; // 같은 거래처가 그 전에 부른 값은 넘어간다
    const prev = best.get(q.vendor_name);
    if (!prev || q.unit_price < prev.unit_price) best.set(q.vendor_name, q);
  }
  return [...best.values()].sort((a, b) => a.unit_price - b.unit_price);
}
