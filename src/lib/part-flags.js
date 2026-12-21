import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll, loadReturns } from '@/lib/catalog';
import { partKey } from '@/lib/parts';
import { queryClientInstance } from '@/lib/query-client';
import { hasOemBadge, usePartBadges } from '@/lib/part-badges';
import { useCautionGroups } from '@/lib/caution-groups';

// 부품 경고 표시
// · 노란 테두리(반품 주의): 서로 다른 날짜에 2번 이상 반품한 부품. 자동으로 붙는다.
// · 빨간 테두리(위험 품목): 사용자가 부품 편집에서 사유(20자 이상)를 적어 등록한다. 위험 품목은 매입(주문)을 막는다.
export const PART_HAZARDS_QUERY = ['part-hazards'];
export const PART_RETURNS_QUERY = ['part-returns'];
export const HAZARD_NAME = '위험 품목';
export const HAZARD_MESSAGE = '이 품목은 위험 품목으로 등록되었습니다. 주문이 불가합니다.';
export const HAZARD_MIN_REASON = 20;
export const RETURN_WARN_COUNT = 2;
const EMPTY = new Map();

/** 사유 글자 수(공백 빼고 세지 않고, 앞뒤 공백만 뺀다) */
export const reasonLength = (text) => [...String(text || '').trim()].length;

/** part_key → { id, reason, reason_at, registered_at, history } */
export async function loadPartHazards() {
  const rows = await loadAll('PartHazard');
  const map = new Map();
  for (const row of rows) if (row.part_key && !map.has(row.part_key)) map.set(row.part_key, {
    id: row.id, reason: row.reason || '', reason_at: row.reason_at || row.created_date || '', registered_at: row.registered_at || row.created_date || '',
    history: Array.isArray(row.history) ? row.history : [],
  });
  return map;
}
export function usePartHazards() {
  const query = useQuery({ queryKey: PART_HAZARDS_QUERY, queryFn: loadPartHazards, staleTime: 60_000 });
  return query.data || EMPTY;
}
/** 저장할 때 바로 확인하려고 최신 목록을 가져온다 */
export const fetchPartHazards = () => queryClientInstance.fetchQuery({ queryKey: PART_HAZARDS_QUERY, queryFn: loadPartHazards, staleTime: 5_000 });

/** 등록하거나 사유를 고친다. 사유는 20자 이상이어야 한다. */
export async function savePartHazard(key, reason, existing) {
  const text = String(reason || '').trim().slice(0, 2000);
  if (reasonLength(text) < HAZARD_MIN_REASON) throw new Error(`사유를 ${HAZARD_MIN_REASON}자 이상 적어 주세요. (지금 ${reasonLength(text)}자)`);
  const now = new Date().toISOString();
  if (existing?.id) {
    if (text === existing.reason) return;
    const history = [...(existing.history || []), { reason: existing.reason, at: existing.reason_at }].slice(-30);
    await base44.entities.PartHazard.update(existing.id, { reason: text, reason_at: now, history });
  } else await base44.entities.PartHazard.create({ part_key: key, reason: text, reason_at: now, registered_at: now, history: [] });
  await queryClientInstance.invalidateQueries({ queryKey: PART_HAZARDS_QUERY });
}
export async function removePartHazard(existing) {
  if (existing?.id) await base44.entities.PartHazard.delete(existing.id);
  await queryClientInstance.invalidateQueries({ queryKey: PART_HAZARDS_QUERY });
}

/** part_key → 반품한 날짜들(최근 순, 같은 날은 한 번) */
export async function loadPartReturnDates() {
  const rows = await loadReturns();
  const map = new Map();
  for (const row of rows) {
    const key = row.part_key || partKey(row);
    const day = String(row.return_date || '').slice(0, 10);
    if (!key || !day) continue;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(day);
  }
  return new Map([...map].map(([k, set]) => [k, [...set].sort().reverse()]));
}
export function usePartReturnDates() {
  const query = useQuery({ queryKey: PART_RETURNS_QUERY, queryFn: loadPartReturnDates, staleTime: 60_000 });
  return query.data || EMPTY;
}

/** 부품 표시 한 번에: (key) → { hazard, returns, level: 'red' | 'yellow' | '', oem } */
export function usePartFlags() {
  const hazards = usePartHazards();
  const returns = usePartReturnDates();
  const badges = usePartBadges();
  const cautionGroups = useCautionGroups();
  const cautionByKey = useMemo(() => {
    const m = new Map();
    for (const g of cautionGroups) for (const p of g.parts) if (p.key) { if (!m.has(p.key)) m.set(p.key, []); m.get(p.key).push({ group: g, label: p.label || '' }); }
    return m;
  }, [cautionGroups]);
  return useMemo(() => (key) => {
    const hazard = hazards.get(key) || null;
    const dates = returns.get(key) || [];
    const warnReturns = dates.length >= RETURN_WARN_COUNT ? dates : [];
    return { hazard, returns: warnReturns, level: hazard ? 'red' : warnReturns.length ? 'yellow' : '', oem: hasOemBadge(badges.get(key)), cautions: cautionByKey.get(key) || [] };
  }, [hazards, returns, badges, cautionByKey]);
}

/** 테두리 색(카드 · 미리보기) */
export function flagBorder(level, fallback = 'border-[#E6E8EC]') {
  if (level === 'red') return 'border-[#D93025] ring-1 ring-[#D93025]';
  if (level === 'yellow') return 'border-[#E8A600] ring-1 ring-[#E8A600]';
  return fallback;
}
/** 표의 행 · 목록 줄: 왼쪽 색 띠 */
export function flagStripe(level) {
  if (level === 'red') return 'shadow-[inset_4px_0_0_#D93025] bg-[#FFF6F5]';
  if (level === 'yellow') return 'shadow-[inset_4px_0_0_#E8A600] bg-[#FFFBEF]';
  return '';
}

/** 매입 품목(블록) 중 위험 품목 찾기. 반환: [{ name, hazard }] */
export async function findHazardItems(blocks) {
  const hazards = await fetchPartHazards();
  if (!hazards.size) return [];
  const out = [], seen = new Set();
  for (const block of blocks || []) for (const item of block.items || []) {
    const part_no = String(item.part_no || '').trim(), product_name = String(item.product_name || '').trim(), manufacturer = String(item.manufacturer || '').trim();
    if (!part_no && !product_name) continue;
    const key = partKey({ part_no, product_name, manufacturer });
    const hazard = hazards.get(key);
    if (hazard && !seen.has(key)) { seen.add(key); out.push({ key, name: [part_no, manufacturer, product_name].filter(Boolean).join(' · '), hazard }); }
  }
  return out;
}
