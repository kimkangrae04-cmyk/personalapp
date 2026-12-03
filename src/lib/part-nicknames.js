import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';

// 부품 닉네임(PartNickname): 현장에서 부르는 이름(은어). 여러 개 넣을 수 있고, 검색에 걸리며 부품 카드·후보 목록에 보인다.
export const PART_NICKNAMES_QUERY = ['part-nicknames'];
const EMPTY = new Map();

export function cleanNicknames(values) {
  const seen = new Set(), out = [];
  for (const raw of values || []) {
    const value = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out.slice(0, 20);
}

/** part_key → { id, nicknames } */
export async function loadPartNicknames() {
  const rows = await loadAll('PartNickname');
  const map = new Map();
  for (const row of rows) if (row.part_key && !map.has(row.part_key)) map.set(row.part_key, { id: row.id, nicknames: cleanNicknames(row.nicknames) });
  return map;
}

export function usePartNicknames() {
  const query = useQuery({ queryKey: PART_NICKNAMES_QUERY, queryFn: loadPartNicknames, staleTime: 60_000 });
  return query.data || EMPTY;
}

/** 부품에 닉네임 붙이기(목록·검색용) */
export const withNicknames = (part, stored) => ({ ...part, nicknames: stored?.nicknames || [] });

/** 저장. 목록이 비면 기록을 지운다. */
export async function savePartNicknames(partKey, list, existing) {
  const nicknames = cleanNicknames(list);
  if (!nicknames.length) { if (existing?.id) await base44.entities.PartNickname.delete(existing.id); }
  else if (existing?.id) await base44.entities.PartNickname.update(existing.id, { nicknames, updated_at: new Date().toISOString() });
  else await base44.entities.PartNickname.create({ part_key: partKey, nicknames, updated_at: new Date().toISOString() });
  await queryClientInstance.invalidateQueries({ queryKey: PART_NICKNAMES_QUERY });
  return nicknames;
}
