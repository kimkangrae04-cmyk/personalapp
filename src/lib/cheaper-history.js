import { loadCandidateItems, partKey, skipsMinCompare } from '@/lib/parts';
import { formItemKey } from '@/lib/item-links';
import { isPlanned } from '@/lib/purchase-status';
import { queryClientInstance } from '@/lib/query-client';
import { fetchQuotes } from '@/lib/price-quotes';

const price = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/**
 * 지금 입력한 단가보다 더 싸게 들여온 기록(매입 완료 기준) + 단가 문의로 받은 제시가(quote: true).
 * 거래처마다 가장 싼 기록 하나씩, 싼 순서로 돌려준다.
 * 역대 최고 매입가의 부가세가 200원 이하인 부품(잘못 넣은 1원·0원 등)은 비교하지 않는다.
 */
export function cheaperRecords(rows, key, unitPrice) {
  const current = price(unitPrice);
  if (!key || current <= 0) return [];
  const done = (rows || []).filter((r) => !r.manual && !isPlanned(r) && partKey(r) === key && price(r.unit_price) > 0);
  if (!done.length || skipsMinCompare(Math.max(...done.map((r) => price(r.unit_price))))) return [];
  const best = new Map();
  for (const r of done) {
    const p = price(r.unit_price);
    if (p >= current) continue;
    const vendor = String(r.vendor_name || '').trim() || '거래처 없음';
    const prev = best.get(vendor);
    if (!prev || p < price(prev.unit_price) || (p === price(prev.unit_price) && String(r.purchase_date) > String(prev.purchase_date))) best.set(vendor, r);
  }
  return [...best.values()].sort((a, b) => price(a.unit_price) - price(b.unit_price) || String(b.purchase_date).localeCompare(String(a.purchase_date)));
}

/** 저장 전에 확인할 품목들: [{ id, name, current, best }] (더 싸게 산 기록이 있는 품목만) */
export async function cheaperWarnings(blocks) {
  const [bought, quotes] = await Promise.all([
    queryClientInstance.fetchQuery({ queryKey: ['purchase-candidates'], queryFn: loadCandidateItems, staleTime: 30_000 }),
    fetchQuotes().catch(() => []),
  ]);
  const rows = [...bought, ...quotes];
  const out = [];
  for (const block of blocks || []) for (const item of block.items || []) {
    const found = cheaperRecords(rows, formItemKey(item), item.unit_price);
    if (!found.length) continue;
    out.push({ id: item.key, name: [item.part_no, item.product_name].filter(Boolean).join(' '), current: price(item.unit_price), best: { ...found[0], unit_price: price(found[0].unit_price) } });
  }
  return out;
}
