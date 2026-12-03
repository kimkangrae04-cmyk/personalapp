import { buildParts, loadManualParts, loadPurchaseHistory, mergeManualParts, partKey } from '@/lib/parts';
import { renamePart, renamePlan } from '@/lib/part-rename';

// 같은 부품 = 품번 + 제조사가 같은 부품(거래처는 상관없음). 품번이 있는 부품에 전과 다른 부품명을 넣으면
// 사용자에게 물어서 (1) 부품 이름 자체를 바꾸거나(과거 기록 전부) (2) 기존 이름으로 저장한다.
const clean = (v) => String(v ?? '').trim();
const same = (a, b) => clean(a).toLocaleLowerCase() === clean(b).toLocaleLowerCase();

let host = null;
/** 화면(NameConflictHost)이 등록한다. ask(conflicts) → Promise<{ [key]: 'rename'|'keep' } | null(취소)> */
export function registerNameConflictHost(fn) { host = fn; return () => { if (host === fn) host = null; }; }

/** rows: [{ part_no, manufacturer, product_name }] (바꿀 수 있는 객체). excludeIds: 비교에서 뺄 매입 기록(수정 중인 품목) */
export async function findNameConflicts(rows, { excludeIds = [] } = {}) {
  const withNo = rows.filter((r) => clean(r.part_no));
  if (!withNo.length) return { conflicts: [], registered: new Map() };
  const [items, manual] = await Promise.all([loadPurchaseHistory(), loadManualParts().catch(() => [])]);
  const skip = new Set(excludeIds);
  const parts = mergeManualParts(buildParts(items.filter((i) => !skip.has(i.id))), manual);
  const registered = new Map(parts.map((p) => [p.key, p]));
  const conflicts = [], seen = new Set();
  for (const row of withNo) {
    const key = partKey(row), part = registered.get(key);
    if (!part || !clean(part.product_name)) continue;
    if (!clean(row.product_name)) continue; // 비어 있으면 기존 이름으로 채운다(아래 applyNameDecisions)
    if (same(row.product_name, part.product_name) || seen.has(key)) continue;
    seen.add(key);
    conflicts.push({ key, part, part_no: clean(row.part_no), manufacturer: clean(row.manufacturer), oldName: part.product_name, newName: clean(row.product_name) });
  }
  return { conflicts, registered };
}

/**
 * 이름 확인 후 rows 를 고친다. 'rename' 이면 과거 기록까지 새 이름으로 바꾸고, 'keep' 이면 이번 입력을 기존 이름으로 바꾼다.
 * 취소하면 Error 를 던진다. 반환: 바꾼 부품 수
 */
export async function resolveNames(rows, options = {}) {
  const { conflicts, registered } = await findNameConflicts(rows, options);
  // 부품명을 비워 둔 품목은 등록된 이름으로 채운다
  for (const row of rows) if (clean(row.part_no) && !clean(row.product_name)) { const p = registered.get(partKey(row)); if (p?.product_name) row.product_name = p.product_name; }
  if (!conflicts.length) return 0;
  const decisions = host ? await host(conflicts) : Object.fromEntries(conflicts.map((c) => [c.key, 'keep']));
  if (!decisions) throw new Error('저장을 취소했습니다. 부품명을 확인한 뒤 다시 저장해 주세요.');
  let renamed = 0;
  for (const c of conflicts) {
    if (decisions[c.key] === 'rename') {
      await renamePart(await renamePlan(c.part, { product_name: c.newName }));
      renamed++;
    } else {
      for (const row of rows) if (partKey(row) === c.key) row.product_name = c.oldName;
    }
  }
  return renamed;
}
