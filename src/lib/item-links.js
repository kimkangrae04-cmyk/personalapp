import { base44 } from '@/api/base44Client';
import { loadAll } from '@/lib/catalog';
import { partKey } from '@/lib/parts';
import { refreshPartLinks, relatedParts } from '@/lib/part-workspace';

// 매입 입력에서 품목마다 고르는 부품 연결. 저장은 PartCompatibility(부품 목록의 연결과 같은 데이터).
export const ITEM_LINK_KINDS = {
  compatible: { label: '상호 호환', short: '호환', hint: '서로 바꿔 쓸 수 있는 부품입니다.' },
  sibling: { label: '형제(자매)', short: '형제', hint: '좌측·우측처럼 짝이 되는 부품입니다. 서로 바꿔 쓰는 부품은 아닙니다.' },
  needs: { label: '함께 필요한 부품', short: '필요', hint: '이 부품을 교체할 때 같이 필요한 부품입니다 (예: 가스켓 → 고정 볼트).' },
  usedBy: { label: '이 부품이 필요한 부품', short: '사용처', hint: '이 부품을 함께 쓰는 주 부품입니다 (예: 볼트 → 터보 가스켓).' },
};

const clean = (v) => String(v ?? '').trim();
export const formItemKey = (item) => (clean(item.part_no) || clean(item.product_name))
  ? partKey({ part_no: clean(item.part_no), product_name: clean(item.product_name), manufacturer: clean(item.manufacturer) }) : '';

/** 매입 화면의 모든 품목(다른 품목과 연결할 때 고를 수 있게) */
export function formItemOptions(blocks) {
  const out = [];
  for (const block of blocks || []) for (const item of block.items || []) {
    const key = formItemKey(item);
    if (!key) continue;
    out.push({ key, formRef: item.key, label: [clean(item.part_no) || '품번 없음', clean(item.manufacturer), clean(item.product_name)].filter(Boolean).join(' · '), search: [item.part_no, item.product_name, item.manufacturer], links: item.links || [] });
  }
  return out;
}

/** 매입 블록에서 저장할 연결 목록: [{ a, b, relation }] (dependency 는 a 가 b 를 필요로 한다) */
export function collectItemLinks(blocks) {
  const all = (blocks || []).flatMap((b) => (clean(b.vendor) ? b.items || [] : []));
  const byRef = new Map(all.map((it) => [it.key, it]));
  const out = [];
  for (const item of all) {
    const self = formItemKey(item);
    if (!self) continue;
    for (const link of item.links || []) {
      const target = link.formRef && byRef.has(link.formRef) ? formItemKey(byRef.get(link.formRef)) : link.key;
      if (!target || target === self || !ITEM_LINK_KINDS[link.relation]) continue;
      if (link.relation === 'needs') out.push({ a: self, b: target, relation: 'dependency' });
      else if (link.relation === 'usedBy') out.push({ a: target, b: self, relation: 'dependency' });
      else out.push({ a: self, b: target, relation: link.relation });
    }
  }
  return out;
}

const edgeId = (rel, a, b) => JSON.stringify([rel, ...(rel === 'dependency' ? [a, b] : [a, b].sort())]);

/** 이미 있는 연결은 건너뛰고 저장한다. 만든 연결 수를 돌려준다. */
export async function saveItemLinks(links) {
  if (!links.length) return 0;
  const existing = await loadAll('PartCompatibility');
  const have = new Set(existing.map((e) => edgeId(e.relation === 'sibling' || e.relation === 'dependency' ? e.relation : 'compatible', e.part_key_a, e.part_key_b)));
  const rows = [];
  for (const { a, b, relation } of links) {
    const id = edgeId(relation, a, b);
    if (have.has(id)) continue;
    have.add(id);
    rows.push({ part_key_a: a, part_key_b: b, ...(relation === 'compatible' ? {} : { relation }) });
  }
  for (let i = 0; i < rows.length; i += 100) await base44.entities.PartCompatibility.bulkCreate(rows.slice(i, i + 100));
  if (rows.length) refreshPartLinks();
  return rows.length;
}

const REVERSE = { compatible: 'compatible', sibling: 'sibling', needs: 'usedBy', usedBy: 'needs' };

/**
 * 이 품목(selfKey)에 이미 걸린 연결을 양방향으로 모은다.
 * - saved: 저장된 연결(부품 목록·전에 한 매입 등에서 만든 것). 상대 쪽에서 건 연결도 포함.
 * - incoming: 같은 매입 화면의 다른 품목에서 이 품목으로 건 연결(아직 저장 전).
 */
export function existingItemLinks({ edges = [], selfKey = '', selfRef = '', formItems = [] }) {
  const saved = [];
  if (selfKey) {
    const rel = relatedParts(edges, selfKey);
    for (const kind of Object.keys(ITEM_LINK_KINDS)) for (const row of rel[kind] || []) saved.push({ relation: kind, key: row.key, edgeId: row.edge.id });
  }
  const incoming = [];
  for (const f of formItems) {
    if (!f.formRef || f.formRef === selfRef) continue;
    for (const link of f.links || []) {
      const pointsHere = (link.formRef && link.formRef === selfRef) || (!link.formRef && selfKey && link.key === selfKey);
      if (pointsHere && ITEM_LINK_KINDS[link.relation]) incoming.push({ relation: REVERSE[link.relation], key: f.key, label: f.label });
    }
  }
  return { saved, incoming };
}
