import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { loadParts } from '@/lib/parts';
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';
import { defaultFacetRows, facetKey, findFacet, parseKeywords, sortFacets, suggestFacets, suggestFromSimilar } from '@/lib/part-facets';

// 부품 분류: 목록(PartFacet) + 부품별 분류(PartClass, 이름으로 저장).
export const FACETS_QUERY = ['part-facets'];
export const CLASSES_QUERY = ['part-classes'];
const EMPTY_LIST = [];
const EMPTY_MAP = new Map();
const rowsOf = (res) => (Array.isArray(res) ? res : res?.items || []);
let seeding = null;

function dedupe(rows) {
  const seen = new Set(), out = [];
  for (const row of sortFacets(rows)) {
    const k = row.kind + '|' + facetKey(row.name);
    if (!row.name || seen.has(k)) continue;
    seen.add(k); out.push({ ...row, keywords: parseKeywords(row.keywords || []) });
  }
  return out;
}

export async function loadFacetList() {
  let rows = await loadAll('PartFacet', {}, 'sort_order');
  if (!rows.length) {
    seeding ||= base44.entities.PartFacet.bulkCreate(defaultFacetRows()).then(rowsOf).catch(() => []);
    rows = await seeding;
  }
  return dedupe(rows);
}

export function useFacetList() {
  const query = useQuery({ queryKey: FACETS_QUERY, queryFn: loadFacetList, staleTime: 60_000 });
  return query.data || EMPTY_LIST;
}

/** part_key → { id, type, systems, updated_at } */
export async function loadPartClasses() {
  const rows = await loadAll('PartClass');
  const map = new Map();
  for (const row of rows) if (row.part_key && !map.has(row.part_key)) map.set(row.part_key, { id: row.id, type: String(row.type_name || ''), systems: (row.system_names || []).filter(Boolean), updated_at: row.updated_at || '' });
  return map;
}

export function usePartClasses() {
  const query = useQuery({ queryKey: CLASSES_QUERY, queryFn: loadPartClasses, staleTime: 60_000 });
  return query.data || EMPTY_MAP;
}

export const refreshFacets = () => queryClientInstance.invalidateQueries({ queryKey: FACETS_QUERY });
export const refreshClasses = () => queryClientInstance.invalidateQueries({ queryKey: CLASSES_QUERY });

/** 목록에 맞춘 이름(대소문자·구분자 차이 정리). 목록에 없는 이름은 그대로 둔다. */
export function classValue(stored, facets) {
  const fix = (kind, name) => findFacet(facets, kind, name)?.name || name;
  return { type: stored?.type ? fix('type', stored.type) : '', systems: [...new Set((stored?.systems || []).map((n) => fix('system', n)))] };
}

export async function ensureFacet(kind, name) {
  const clean = String(name ?? '').trim().slice(0, 40);
  if (!clean) return null;
  const list = await queryClientInstance.fetchQuery({ queryKey: FACETS_QUERY, queryFn: loadFacetList, staleTime: 60_000 });
  const hit = findFacet(list, kind, clean);
  if (hit) return hit;
  const max = Math.max(-1, ...list.filter((f) => f.kind === kind).map((f) => Number(f.sort_order) || 0));
  const created = await base44.entities.PartFacet.create({ kind, name: clean, keywords: [], sort_order: max + 1 });
  queryClientInstance.setQueryData(FACETS_QUERY, dedupe([...list, created]));
  return created;
}

/**
 * 분류 저장. entries: [{ key, type, systems }]
 * 반환: { saved }
 */
export async function savePartClasses(entries, classes) {
  const now = new Date().toISOString();
  const keys = [];
  for (const { key, type, systems } of entries) {
    if (!key) continue;
    const data = { type_name: String(type || '').trim().slice(0, 40), system_names: [...new Set((systems || []).map((s) => String(s).trim().slice(0, 40)).filter(Boolean))], updated_at: now };
    const prev = classes?.get(key);
    if (prev?.id) await base44.entities.PartClass.update(prev.id, data);
    else await base44.entities.PartClass.create({ part_key: key, ...data });
    keys.push(key);
  }
  await refreshClasses();
  return { saved: keys.length };
}

/** 분류 이름을 바꾸면 그 이름을 쓰던 부품도 함께 바꾼다. */
export async function renameFacet(facet, nextName) {
  const name = String(nextName || '').trim().slice(0, 40);
  if (!name || name === facet.name) return;
  await base44.entities.PartFacet.update(facet.id, { name });
  const rows = await loadAll('PartClass');
  const old = facetKey(facet.name), now = new Date().toISOString();
  const touched = [];
  for (const row of rows) {
    if (facet.kind === 'type' && facetKey(row.type_name) === old) { await base44.entities.PartClass.update(row.id, { type_name: name, updated_at: now }); touched.push(row.part_key); }
    if (facet.kind === 'system' && (row.system_names || []).some((n) => facetKey(n) === old)) {
      await base44.entities.PartClass.update(row.id, { system_names: (row.system_names || []).map((n) => (facetKey(n) === old ? name : n)), updated_at: now });
      touched.push(row.part_key);
    }
  }
  await Promise.all([refreshFacets(), refreshClasses()]);
}

/** 분류를 지우면 그 분류를 쓰던 부품에서도 뺀다. */
export async function deleteFacet(facet) {
  const rows = await loadAll('PartClass');
  const old = facetKey(facet.name), now = new Date().toISOString();
  const touched = [];
  for (const row of rows) {
    if (facet.kind === 'type' && facetKey(row.type_name) === old) { await base44.entities.PartClass.update(row.id, { type_name: '', updated_at: now }); touched.push(row.part_key); }
    if (facet.kind === 'system' && (row.system_names || []).some((n) => facetKey(n) === old)) {
      await base44.entities.PartClass.update(row.id, { system_names: (row.system_names || []).filter((n) => facetKey(n) !== old), updated_at: now });
      touched.push(row.part_key);
    }
  }
  await base44.entities.PartFacet.delete(facet.id);
  await Promise.all([refreshFacets(), refreshClasses()]);
  return touched.length;
}

export async function updateFacet(id, patch) {
  await base44.entities.PartFacet.update(id, patch);
  await refreshFacets();
}

// ── 비슷한 부품에서 배우는 제안 ──
/** 이미 분류된 부품들(학습 예시): [{ key, name, number, manufacturer, type, systems }] */
export function useClassExamples() {
  const facets = useFacetList();
  const classes = usePartClasses();
  const { data: parts = EMPTY_LIST } = useQuery({ queryKey: ['parts-for-links'], queryFn: loadParts, staleTime: 120_000 });
  return useMemo(() => parts.map((p) => {
    const c = classes.get(p.key);
    if (!c) return null;
    const v = classValue(c, facets);
    if (!v.type && !v.systems.length) return null;
    return { key: p.key, name: p.product_name, number: p.part_no, manufacturer: p.manufacturer, type: v.type, systems: v.systems };
  }).filter(Boolean), [parts, classes, facets]);
}

/**
 * 키워드 제안 + 비슷한 부품 제안을 합친다(비슷한 부품 쪽 우선). 이름으로 돌려준다.
 * target: { key?, product_name, part_no, manufacturer }
 */
export function combinedSuggestion(target, facets, examples) {
  const sim = suggestFromSimilar({ key: target.key, name: target.product_name, number: target.part_no, manufacturer: target.manufacturer }, examples);
  const kw = suggestFacets([target.product_name, target.part_no], facets);
  const seen = new Set(), systems = [];
  for (const n of [...sim.systems.map((s) => s.value), ...kw.systems.map((f) => f.name)]) { const k = facetKey(n); if (k && !seen.has(k)) { seen.add(k); systems.push(n); } }
  return { type: sim.type?.value || kw.type?.name || '', systems: systems.slice(0, 4), basis: sim.basis, learned: !!(sim.type || sim.systems.length) };
}
