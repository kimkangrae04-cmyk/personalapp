import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';

// 부품 메모(PartNote): 부품 상세의 '보기' 화면에서 바로 쓰고 고치는 글.
// purpose: 이 부품이 왜(어디에) 필요한지 · description: 부품 설명
export const PART_NOTES_QUERY = ['part-notes'];
export const NOTE_FIELDS = ['purpose', 'description'];
const EMPTY = new Map();

export async function loadPartNotes() {
  const rows = await loadAll('PartNote');
  const map = new Map();
  for (const row of rows) if (row.part_key && !map.has(row.part_key)) map.set(row.part_key, { id: row.id, description: row.description || '', purpose: row.purpose || '', updated_at: row.updated_at || '' });
  return map;
}

export function usePartNotes() {
  const query = useQuery({ queryKey: PART_NOTES_QUERY, queryFn: loadPartNotes, staleTime: 60_000 });
  return query.data || EMPTY;
}

/** 한 칸 저장(field: 'purpose' | 'description'). 모든 칸이 비면 기록을 지운다. */
export async function savePartNote(partKey, text, existing, field = 'description') {
  const value = String(text || '').trim().slice(0, 4000);
  const next = { description: existing?.description || '', purpose: existing?.purpose || '', [field]: value };
  const empty = NOTE_FIELDS.every((f) => !next[f]);
  if (empty) { if (existing?.id) await base44.entities.PartNote.delete(existing.id); }
  else if (existing?.id) await base44.entities.PartNote.update(existing.id, { [field]: value, updated_at: new Date().toISOString() });
  else await base44.entities.PartNote.create({ part_key: partKey, [field]: value, updated_at: new Date().toISOString() });
  await queryClientInstance.invalidateQueries({ queryKey: PART_NOTES_QUERY });
}
