import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';

// 부품별 정품(OEM) 부품 번호 여러 개. 맨 앞이 대표 번호로 목록·카드에 보인다.
// 사용자가 정한 순서(PartOem)가 먼저이고, 매입 기록에만 있는 번호는 뒤에 붙는다.
export const PART_OEM_QUERY = ['part-oem'];
const EMPTY = new Map();

export function cleanOemList(values) {
  const seen = new Set(), out = [];
  for (const raw of values || []) {
    const value = String(raw ?? '').trim().slice(0, 120);
    const key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out.slice(0, 30);
}

export function moveItem(list, index, delta) {
  const next = [...list], target = index + delta;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** part_key → { id, numbers, removed } */
export async function loadPartOems() {
  const rows = await loadAll('PartOem');
  const map = new Map();
  for (const row of rows) if (row.part_key && !map.has(row.part_key)) map.set(row.part_key, { id: row.id, numbers: cleanOemList(row.numbers), removed: cleanOemList(row.removed) });
  return map;
}

export function usePartOems() {
  const query = useQuery({ queryKey: PART_OEM_QUERY, queryFn: loadPartOems, staleTime: 60_000 });
  return query.data || EMPTY;
}

/** 부품에 정한 순서를 반영: oem_numbers 전체, oem_part_no 는 대표 번호 */
export function withOem(part, stored) {
  const fromItems = part.item_oem_numbers || (part.oem_part_no ? [part.oem_part_no] : []);
  const removed = new Set((stored?.removed || []).map((v) => v.toLowerCase()));
  const numbers = cleanOemList([...(stored?.numbers || []), ...fromItems.filter((v) => !removed.has(String(v).trim().toLowerCase()))]);
  return { ...part, oem_numbers: numbers, oem_part_no: numbers[0] || '' };
}

// itemNumbers: 매입 기록에 있는 번호. 목록에서 뺀 번호는 removed 로 기억해 다시 나타나지 않게 한다.
export async function savePartOem(partKey, numbers, existing, itemNumbers = []) {
  const list = cleanOemList(numbers);
  const keep = new Set(list.map((v) => v.toLowerCase()));
  const removed = cleanOemList([...(existing?.removed || []), ...itemNumbers]).filter((v) => !keep.has(v.toLowerCase()));
  if (existing?.id) await base44.entities.PartOem.update(existing.id, { numbers: list, removed });
  else await base44.entities.PartOem.create({ part_key: partKey, numbers: list, removed });
  await queryClientInstance.invalidateQueries({ queryKey: PART_OEM_QUERY });
  return list;
}
