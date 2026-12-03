import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';

// 부품별 필요 수량(PartStockNeed): 정기 재고 점검 양식의 '필요 재고' 칸에 들어간다. 부품 상세에서도 보이고 고칠 수 있다.
export const PART_NEEDS_QUERY = ['part-stock-needs'];
const EMPTY = new Map();

/** 입력 값 정리: 0 이상 숫자면 숫자, 아니면 '' */
export const cleanNeed = (v) => {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1000) / 1000 : '';
};

/** part_key → { id, quantity } */
export async function loadPartNeeds() {
  const rows = await loadAll('PartStockNeed');
  const map = new Map();
  for (const row of rows) if (row.part_key && !map.has(row.part_key) && Number.isFinite(Number(row.quantity))) map.set(row.part_key, { id: row.id, quantity: Number(row.quantity) });
  return map;
}
export function usePartNeeds() {
  const query = useQuery({ queryKey: PART_NEEDS_QUERY, queryFn: loadPartNeeds, staleTime: 60_000 });
  return query.data || EMPTY;
}

/** 여러 부품 한 번에 저장. entries: [{ key, quantity('' 이면 지움) }] · 반환: 바꾼 개수 */
export async function savePartNeeds(entries) {
  const stored = await queryClientInstance.fetchQuery({ queryKey: PART_NEEDS_QUERY, queryFn: loadPartNeeds, staleTime: 0 });
  let n = 0;
  for (const { key, quantity } of entries) {
    if (!key) continue;
    const q = cleanNeed(quantity), cur = stored.get(key);
    if (q === '' ? !cur : cur && cur.quantity === q) continue;
    if (q === '') await base44.entities.PartStockNeed.delete(cur.id);
    else if (cur) await base44.entities.PartStockNeed.update(cur.id, { quantity: q, updated_at: new Date().toISOString() });
    else await base44.entities.PartStockNeed.create({ part_key: key, quantity: q, updated_at: new Date().toISOString() });
    n += 1;
  }
  if (n) await queryClientInstance.invalidateQueries({ queryKey: PART_NEEDS_QUERY });
  return n;
}
