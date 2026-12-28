import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';
import { allFitments, cleanFitments, fitmentHistory, fitmentsKey, fitmentWords } from '@/lib/part-fitment';

// 부품별 적용 차량(PartFitment).
export const PART_FITMENTS_QUERY = ['part-fitments'];
const EMPTY = new Map();

export async function loadPartFitments() {
  const map = new Map();
  for (const row of await loadAll('PartFitment')) if (row.part_key && !map.has(row.part_key)) map.set(row.part_key, { id: row.id, fitments: cleanFitments(row.fitments) });
  return map;
}

export function usePartFitments() {
  return useQuery({ queryKey: PART_FITMENTS_QUERY, queryFn: loadPartFitments, staleTime: 60_000 }).data || EMPTY;
}

/** 부품에 적용 차량과 찾기용 글자를 붙인다 */
export function withFitments(part, stored, specs) {
  const fitments = allFitments(stored?.fitments, specs);
  return { ...part, fitments, fit_words: fitmentWords(fitments) };
}

/** 저장. 목록이 비면 기록을 지운다. */
export async function savePartFitments(partKey, list, existing) {
  const fitments = cleanFitments(list);
  if (!fitments.length) { if (existing?.id) await base44.entities.PartFitment.delete(existing.id); }
  else if (existing?.id) await base44.entities.PartFitment.update(existing.id, { fitments, updated_at: new Date().toISOString() });
  else await base44.entities.PartFitment.create({ part_key: partKey, fitments, updated_at: new Date().toISOString() });
  await queryClientInstance.invalidateQueries({ queryKey: PART_FITMENTS_QUERY });
}

/** 매입 저장 때: 손댄 품목만([{ key, fitments }]), 저장된 것과 다를 때만 저장한다. 같은 부품을 두 줄 적었으면 합친다. */
export async function saveChangedFitments(entries) {
  const want = new Map();
  for (const { key, fitments } of entries) if (key && fitments !== undefined) want.set(key, want.has(key) ? [...want.get(key), ...fitments] : fitments);
  if (!want.size) return;
  const stored = await loadPartFitments();
  for (const [key, list] of want) if (fitmentsKey(list) !== fitmentsKey(stored.get(key)?.fitments)) await savePartFitments(key, list, stored.get(key));
}

export function useFitmentHistory() {
  const all = usePartFitments();
  return useMemo(() => fitmentHistory([...all.values()].map((r) => r.fitments)), [all]);
}
