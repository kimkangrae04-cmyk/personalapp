import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';

// 부품 배지(PartBadge). 'oem' = OEM 배지: 1티어 부품(정품급 품질). 부품 카드·미리보기·표 어디서나 보인다.
export const PART_BADGES_QUERY = ['part-badges'];
export const OEM_BADGE = 'oem';
export const OEM_BADGE_HINT = 'OEM';
const EMPTY = new Map();

/** part_key → { id, badges } */
export async function loadPartBadges() {
  const rows = await loadAll('PartBadge');
  const map = new Map();
  for (const row of rows) if (row.part_key && !map.has(row.part_key)) map.set(row.part_key, { id: row.id, badges: Array.isArray(row.badges) ? row.badges.filter(Boolean) : [] });
  return map;
}
export function usePartBadges() {
  const query = useQuery({ queryKey: PART_BADGES_QUERY, queryFn: loadPartBadges, staleTime: 60_000 });
  return query.data || EMPTY;
}
export const hasOemBadge = (stored) => Boolean(stored?.badges?.includes(OEM_BADGE));

/** OEM 배지 켜기/끄기. existing: usePartBadges().get(key) */
export async function setOemBadge(key, on, existing) {
  if (!key) return;
  const others = (existing?.badges || []).filter((b) => b !== OEM_BADGE);
  const badges = on ? [OEM_BADGE, ...others] : others;
  if (!badges.length) { if (existing?.id) await base44.entities.PartBadge.delete(existing.id); }
  else if (existing?.id) await base44.entities.PartBadge.update(existing.id, { badges, updated_at: new Date().toISOString() });
  else await base44.entities.PartBadge.create({ part_key: key, badges, updated_at: new Date().toISOString() });
  await queryClientInstance.invalidateQueries({ queryKey: PART_BADGES_QUERY });
}
/** 저장 직전에 최신 목록 */
export const fetchPartBadges = () => queryClientInstance.fetchQuery({ queryKey: PART_BADGES_QUERY, queryFn: loadPartBadges, staleTime: 0 });
