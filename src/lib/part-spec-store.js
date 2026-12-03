import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';
import { cleanSpecs, specHistory } from '@/lib/part-specs';
import { useMemo } from 'react';

// 부품별 스펙(PartSpec).
export const PART_SPECS_QUERY = ['part-specs'];
const EMPTY = new Map();

export async function loadPartSpecs() {
  const rows = await loadAll('PartSpec');
  const map = new Map();
  for (const row of rows) if (row.part_key && !map.has(row.part_key)) map.set(row.part_key, { id: row.id, specs: cleanSpecs(row.specs), updated_at: row.updated_at || '' });
  return map;
}

export function usePartSpecs() {
  const query = useQuery({ queryKey: PART_SPECS_QUERY, queryFn: loadPartSpecs, staleTime: 60_000 });
  return query.data || EMPTY;
}

/** 저장 */
export async function savePartSpecs(partKey, specs, existing) {
  const data = { specs: cleanSpecs(specs), updated_at: new Date().toISOString() };
  if (existing?.id) await base44.entities.PartSpec.update(existing.id, data);
  else await base44.entities.PartSpec.create({ part_key: partKey, ...data });
  await queryClientInstance.invalidateQueries({ queryKey: PART_SPECS_QUERY });
}

/** 지금까지 직접 이름을 정해 쓴 스펙 이름(많이 쓴 순). '스펙 추가'에서 바로 고를 수 있게 한다. */
export function useCustomSpecLabels() {
  const all = usePartSpecs();
  return useMemo(() => {
    const count = new Map();
    for (const row of all.values()) for (const s of row.specs) {
      if (s.key !== 'custom') continue;
      const id = s.label.toLowerCase();
      const prev = count.get(id);
      count.set(id, { label: prev?.label || s.label, n: (prev?.n || 0) + 1 });
    }
    return [...count.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'ko')).map((x) => x.label).slice(0, 60);
  }, [all]);
}

/** 지금까지 저장된 스펙 값(종류별, 자동완성 미리보기용) */
export function useSpecHistory() {
  const all = usePartSpecs();
  return useMemo(() => specHistory([...all.values()].map((r) => r.specs)), [all]);
}
