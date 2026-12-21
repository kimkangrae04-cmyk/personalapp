// 현장 주의 묶음(CautionGroup): 카탈로그에선 대응품이지만 실물이 다른 부품처럼, 현장에서 조달할 때 조심할 부품만 묶는다.
// 주의사항·확인 항목·사진은 묶음마다 한 번 적고, 위젯의 실무자 모드에서 그 부품 품번을 치면 보여 준다.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';
import { getMyProfile } from '@/lib/user-profile';
import { loadParts } from '@/lib/parts';
import { matchesQuery } from '@/lib/search';
import { usePartClasses } from '@/lib/part-class';
import { usePartNicknames } from '@/lib/part-nicknames';

export const CAUTION_QUERY = ['caution-groups'];
const EMPTY = [];

// 품번 비교: 대소문자·띄어쓰기·점·대시 차이는 같은 것으로 본다 (51.06304-5461 = 51063045461)
export const looseNo = (v) => String(v ?? '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '');

export async function loadCautionGroups() {
  const rows = await loadAll('CautionGroup');
  return rows
    .map((g) => ({ ...g, checks: Array.isArray(g.checks) ? g.checks : [], parts: Array.isArray(g.parts) ? g.parts : [], images: Array.isArray(g.images) ? g.images : [] }))
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || String(a.name).localeCompare(String(b.name), 'ko'));
}
export function useCautionGroups() {
  const q = useQuery({ queryKey: CAUTION_QUERY, queryFn: loadCautionGroups, staleTime: 30_000 });
  return q.data || EMPTY;
}

/** 부품(키 또는 품번)이 들어 있는 묶음들 */
export function groupsForPart(groups, { key, part_no } = {}) {
  const no = looseNo(part_no);
  return groups.filter((g) => g.parts.some((p) => (key && p.key === key) || (no && no.length >= 4 && looseNo(p.part_no) === no)));
}

/** 묶음 안에서 이 부품 자리(구분 글자를 보려고) */
export function selfInGroup(group, { key, part_no } = {}) {
  const no = looseNo(part_no);
  return group.parts.find((p) => key && p.key === key) || group.parts.find((p) => no && looseNo(p.part_no) === no) || null;
}

export async function saveCautionGroup(group) {
  const me = await getMyProfile().catch(() => null);
  const data = {
    name: String(group.name || '').trim().slice(0, 60),
    note: String(group.note || '').trim().slice(0, 2000),
    checks: (group.checks || []).map((c) => String(c).trim()).filter(Boolean).slice(0, 10),
    parts: (group.parts || []).map((p) => ({ key: p.key, part_no: p.part_no || '', manufacturer: p.manufacturer || '', product_name: p.product_name || '', label: String(p.label || '').trim().slice(0, 40) })),
    images: (group.images || []).filter((i) => i?.url).map((i) => ({ url: i.url, caption: String(i.caption || '').slice(0, 80) })).slice(0, 12),
    sort_order: Number(group.sort_order) || 0,
    updated_at: new Date().toISOString(),
    updated_by_name: me?.nickname || '',
    updated_by_color: me?.color || '',
  };
  if (!data.name) throw new Error('묶음 이름을 적어 주세요.');
  if (!data.note) throw new Error('주의사항을 적어 주세요.');
  if (!data.parts.length) throw new Error('주의사항을 붙일 부품을 하나 이상 넣어 주세요.');
  const saved = group.id ? await base44.entities.CautionGroup.update(group.id, data) : await base44.entities.CautionGroup.create(data);
  await queryClientInstance.invalidateQueries({ queryKey: CAUTION_QUERY });
  return saved;
}

export async function deleteCautionGroup(id) {
  await base44.entities.CautionGroup.delete(id);
  await queryClientInstance.invalidateQueries({ queryKey: CAUTION_QUERY });
}

// 실무자 모드: PC마다 따로 켜고 끈다(이 PC에만 저장)
const MODE_KEY = 'tm-practitioner';
export const readPractitioner = () => { try { return localStorage.getItem(MODE_KEY) === '1'; } catch { return false; } };
export function savePractitioner(on) {
  try { localStorage.setItem(MODE_KEY, on ? '1' : '0'); } catch { /* 무시 */ }
  window.dispatchEvent(new Event('tm-practitioner-change'));
}

// ── 검색: 묶음 이름·주의사항·확인 항목·사진 설명, 묶은 부품의 품번·제품명·제조사·거래처·부품 종류·장착 부위·정품 번호·부품 닉네임 ──
/** groupId → 찾을 글자들 */
export function useCautionSearch(groups) {
  const { data: parts = [] } = useQuery({ queryKey: ['parts-for-links'], queryFn: loadParts, staleTime: 120_000 });
  const classes = usePartClasses();
  const nicks = usePartNicknames();
  return useMemo(() => {
    const byKey = new Map(parts.map((p) => [p.key, p]));
    const index = new Map();
    for (const g of groups) {
      const values = [g.name, g.note, ...g.checks, ...g.images.map((i) => i.caption)];
      for (const p of g.parts) {
        const full = byKey.get(p.key) || {};
        const cls = classes.get?.(p.key);
        values.push(p.part_no, p.product_name, p.manufacturer, ...(full.vendors || []), ...(full.names || []), full.oem_part_no, full.oem_manufacturer, ...(full.item_oem_numbers || []),
          cls?.type, ...(cls?.systems || []), ...((nicks.get?.(p.key)?.nicknames) || []));
      }
      index.set(g.id, values.filter(Boolean));
    }
    return index;
  }, [groups, parts, classes, nicks]);
}

/** 여러 낱말이면 낱말마다 어딘가에 맞아야 한다(예: "MAN 센서") */
export function cautionMatches(values, query) {
  const q = String(query || '').trim();
  if (!q) return true;
  if (matchesQuery(values, q)) return true;
  const words = q.split(/\s+/).filter(Boolean);
  return words.length > 1 && words.every((w) => matchesQuery(values, w));
}
