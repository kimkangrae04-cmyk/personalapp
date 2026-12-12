// 상비 재고: 부품군(부품 종류)마다 늘 갖춰 둘 대표 품번(StockGroup).
// 상비 수량은 대표 부품의 필요 수량(PartStockNeed)을 같이 쓴다(정기 재고 점검 양식의 '필요 재고'와 같은 값).
// 같은 부품군의 다른 품번은 부품 분류(PartClass 의 부품 종류)가 같은 부품이다.
import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { loadParts, partKey } from '@/lib/parts';
import { loadPartClasses, loadFacetList, savePartClasses } from '@/lib/part-class';
import { loadPartNeeds, savePartNeeds } from '@/lib/part-stock-need';
import { facetKey } from '@/lib/part-facets';

const clean = (v) => String(v ?? '').trim();
const same = (a, b) => facetKey(a) === facetKey(b);

/**
 * 위젯 '상비 재고' 탭에 필요한 것 한 번에.
 * groups: [{ id, type, rep(부품|null), repKey, need, members(같은 부품군 다른 품번, 최근 매입 순) }]
 * types: 고를 수 있는 부품군 이름(부품 종류 목록 + 분류에 쓰인 이름)
 */
export async function loadStockView() {
  const [rows, parts, classes, needs, facets] = await Promise.all([
    loadAll('StockGroup', {}, 'sort_order'), loadParts(), loadPartClasses(), loadPartNeeds(), loadFacetList().catch(() => []),
  ]);
  const byKey = new Map(parts.map((p) => [p.key, p]));
  const typeOf = (key) => clean(classes.get(key)?.type);
  const groups = rows
    .filter((r) => clean(r.type_name))
    .map((r) => {
      const repKey = clean(r.rep_part_key);
      const stored = repKey ? byKey.get(repKey) : null;
      // 매입 기록이 없어진 대표(이름만 남은 경우)도 사본으로 보여 준다
      const rep = stored || (repKey ? { key: repKey, part_no: r.rep_part_no || '', manufacturer: r.rep_manufacturer || '', product_name: r.rep_product_name || '', vendors: [], count: 0, missing: true } : null);
      const members = parts
        .filter((p) => p.key !== repKey && same(typeOf(p.key), r.type_name))
        .sort((a, b) => String(b.last_date || '').localeCompare(String(a.last_date || '')));
      return { id: r.id, type: clean(r.type_name), sort: Number(r.sort_order) || 0, rep, repKey, need: repKey ? needs.get(repKey)?.quantity ?? null : null, members };
    })
    .sort((a, b) => a.sort - b.sort || a.type.localeCompare(b.type, 'ko'));
  const typeNames = new Map();
  for (const f of facets) if (f.kind === 'type' && clean(f.name)) typeNames.set(facetKey(f.name), clean(f.name));
  for (const c of classes.values()) if (clean(c.type) && !typeNames.has(facetKey(c.type))) typeNames.set(facetKey(c.type), clean(c.type));
  // 부품군마다 분류된 품번 수(추가할 때 많이 쓰는 부품군을 먼저 보이게)
  const counts = new Map();
  for (const c of classes.values()) if (clean(c.type)) counts.set(facetKey(c.type), (counts.get(facetKey(c.type)) || 0) + 1);
  const types = [...typeNames.entries()].map(([k, name]) => ({ name, count: counts.get(k) || 0, used: groups.some((g) => same(g.type, name)) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
  return { groups, types, parts, classes };
}

/** 같은 부품군에 들어갈 후보(그 부품군으로 분류된 부품, 최근 매입 순) */
export function membersOfType(view, type) {
  return view.parts.filter((p) => same(view.classes.get(p.key)?.type, type))
    .sort((a, b) => String(b.last_date || '').localeCompare(String(a.last_date || '')));
}

const snapshot = (part) => ({ rep_part_key: part ? (part.key || partKey(part)) : '', rep_part_no: clean(part?.part_no), rep_manufacturer: clean(part?.manufacturer), rep_product_name: clean(part?.product_name) });

/** 부품군 추가. part: 대표 부품(자동완성 후보나 부품 목록의 부품). need: 상비 수량('' 이면 비움) */
export async function addStockGroup({ type, part, need, view }) {
  const name = clean(type);
  if (!name) throw new Error('부품군 이름을 적어 주세요.');
  if (view.groups.some((g) => same(g.type, name))) throw new Error(`'${name}'은(는) 이미 상비 재고에 있습니다.`);
  const max = Math.max(-1, ...view.groups.map((g) => g.sort));
  const row = await base44.entities.StockGroup.create({ type_name: name, ...snapshot(part), sort_order: max + 1, updated_at: new Date().toISOString() });
  if (part) await afterRepChange(part, name, need, view);
  return row;
}

/** 대표 품번 바꾸기(같은 부품군의 다른 품번이나 새로 찾은 부품) */
export async function setRepresentative(group, part, view, need) {
  await base44.entities.StockGroup.update(group.id, { ...snapshot(part), updated_at: new Date().toISOString() });
  await afterRepChange(part, group.type, need === undefined ? group.need ?? '' : need, view);
}

// 대표가 된 부품: 분류가 비어 있으면 이 부품군으로 분류해 두고, 상비 수량을 저장한다
async function afterRepChange(part, type, need, view) {
  const key = part.key || partKey(part);
  const cls = view.classes.get(key);
  if (!clean(cls?.type)) {
    try { await savePartClasses([{ key, type, systems: cls?.systems || [] }], view.classes); } catch { /* 분류 저장 실패는 상비 재고에 영향 없음 */ }
  }
  if (need !== undefined && need !== null) await savePartNeeds([{ key, quantity: need }]);
}

export const saveStockNeed = (group, quantity) => group.repKey ? savePartNeeds([{ key: group.repKey, quantity }]) : Promise.resolve(0);

export const removeStockGroup = (group) => base44.entities.StockGroup.delete(group.id);

/** 위로/아래로 옮기기 */
export async function moveStockGroup(view, group, dir) {
  const list = [...view.groups];
  const i = list.findIndex((g) => g.id === group.id), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  for (let k = 0; k < list.length; k++) if (list[k].sort !== k) await base44.entities.StockGroup.update(list[k].id, { sort_order: k });
}
