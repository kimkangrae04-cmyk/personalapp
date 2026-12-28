import { base44 } from '@/api/base44Client';
import { loadAll, loadReturns, normalizeName } from '@/lib/catalog';
import { loadManualParts, loadPurchaseHistory, partKey } from '@/lib/parts';
import { queryClientInstance } from '@/lib/query-client';
import { migrateManualParts } from '@/lib/manuals';
import { migratePresetParts } from '@/lib/cart-presets';

// 제조사 이름 일괄 수정: 이 제조사로 적힌 모든 매입·반품·직접 만든 부품(제조사 칸, 정품(OEM) 제조사 칸)을 바꾼다.
// 부품은 품번+제조사로 구분하므로, 제조사가 바뀐 부품의 사진·정품 번호·분류·스펙·연결·연동 기록도 새 부품 키로 옮긴다.
const KEYED = ['PartOem', 'PartImage', 'PartClass', 'PartSpec', 'PartFitment', 'PartNote', 'PartNickname', 'PartHazard', 'PartBadge', 'PartStockNeed'];
const clean = (v) => String(v ?? '').trim();

async function inBatches(list, fn, size = 6, onDone) {
  for (let i = 0; i < list.length; i += size) { await Promise.all(list.slice(i, i + size).map(fn)); onDone?.(Math.min(i + size, list.length)); }
}

/** 바꾸기 전에 몇 건이 바뀌는지 알려 준다. */
export async function manufacturerRenamePlan(oldName, newName) {
  const from = normalizeName(oldName), to = clean(newName);
  if (!from) throw new Error('바꿀 제조사를 확인해 주세요.');
  if (!to) throw new Error('새 제조사 이름을 입력해 주세요.');
  const [purchases, returns, manual, saved] = await Promise.all([loadPurchaseHistory(), loadReturns(), loadManualParts().catch(() => []), loadAll('Manufacturer')]);
  const hit = (v) => normalizeName(v) === from;
  const items = purchases.filter((i) => hit(i.manufacturer) || hit(i.oem_manufacturer));
  const rets = returns.filter((r) => hit(r.manufacturer));
  const man = manual.filter((m) => hit(m.manufacturer) || hit(m.oem_manufacturer));
  // 부품 키가 바뀌는 부품(제조사 칸)
  const keyMap = new Map();
  for (const r of [...purchases.filter((i) => hit(i.manufacturer)), ...manual.filter((m) => hit(m.manufacturer))]) {
    const oldKey = partKey(r), newKey = partKey({ ...r, manufacturer: to });
    if (oldKey !== newKey) keyMap.set(oldKey, newKey);
  }
  const target = saved.find((m) => normalizeName(m.name) === normalizeName(to)) || null;
  const source = saved.filter((m) => normalizeName(m.name) === from);
  return { from: clean(oldName), to, items, returns: rets, manual: man, keyMap, target, source,
    parts: new Set(items.filter((i) => hit(i.manufacturer)).map((i) => partKey(i))).size, merged: !!target && normalizeName(to) !== from };
}

export async function renameManufacturer(plan, onProgress) {
  const from = normalizeName(plan.from), to = plan.to;
  const hit = (v) => normalizeName(v) === from;
  const total = plan.items.length + plan.returns.length + plan.manual.length;
  let done = 0;
  const tick = () => onProgress?.(++done, total);
  // 1) 제조사 목록: 새 이름이 이미 있으면 그쪽으로 합치고, 없으면 기존 항목 이름을 바꾼다
  if (plan.target && normalizeName(plan.target.name) !== from) { for (const m of plan.source) await base44.entities.Manufacturer.delete(m.id); }
  else if (plan.source.length) { await base44.entities.Manufacturer.update(plan.source[0].id, { name: to }); for (const m of plan.source.slice(1)) await base44.entities.Manufacturer.delete(m.id); }
  else await base44.entities.Manufacturer.create({ name: to });
  // 2) 매입·반품·직접 만든 부품
  await inBatches(plan.items, async (i) => {
    const patch = { ...(hit(i.manufacturer) ? { manufacturer: to } : {}), ...(hit(i.oem_manufacturer) ? { oem_manufacturer: to } : {}) };
    if (Object.keys(patch).length) await base44.entities.PurchaseItem.update(i.id, patch); tick();
  });
  await inBatches(plan.returns, async (r) => {
    const newKey = plan.keyMap.get(r.part_key || partKey(r));
    await base44.entities.ReturnItem.update(r.id, { manufacturer: to, ...(newKey ? { part_key: newKey } : {}) }); tick();
  });
  await inBatches(plan.manual, async (m) => {
    const patch = { ...(hit(m.manufacturer) ? { manufacturer: to } : {}), ...(hit(m.oem_manufacturer) ? { oem_manufacturer: to } : {}) };
    if (Object.keys(patch).length) await base44.entities.ManualPart.update(m.id, patch); tick();
  });
  // 3) 부품 키 옮기기
  if (plan.keyMap.size) {
    for (const entity of KEYED) {
      const rows = (await loadAll(entity)).filter((r) => plan.keyMap.has(r.part_key));
      await inBatches(rows, (r) => base44.entities[entity].update(r.id, { part_key: plan.keyMap.get(r.part_key) }));
    }
    const edges = (await loadAll('PartCompatibility')).filter((e) => plan.keyMap.has(e.part_key_a) || plan.keyMap.has(e.part_key_b));
    await inBatches(edges, (e) => base44.entities.PartCompatibility.update(e.id, {
      ...(plan.keyMap.has(e.part_key_a) ? { part_key_a: plan.keyMap.get(e.part_key_a) } : {}),
      ...(plan.keyMap.has(e.part_key_b) ? { part_key_b: plan.keyMap.get(e.part_key_b) } : {}),
    }));
  }
  // 매뉴얼에 넣어 둔 부품도 새 제조사 이름·키로 따라가게 한다.
  try { await migrateManualParts(new Map([...plan.keyMap].map(([oldKey, newKey]) => [oldKey, { key: newKey, manufacturer: to }]))); } catch { /* 매뉴얼은 다음에 다시 맞춘다 */ }
  try { await migratePresetParts(new Map([...plan.keyMap].map(([oldKey, newKey]) => [oldKey, { key: newKey, manufacturer: to }]))); } catch { /* 카트 프리셋은 다음에 다시 맞춘다 */ }
  for (const key of [['manufacturers'], ['purchase-candidates'], ['parts-for-links'], ['part-oem'], ['part-images'], ['part-classes'], ['part-specs'], ['part-fitments'], ['part-notes'], ['part-nicknames'], ['part-hazards'], ['part-badges'], ['part-stock-needs'], ['part-returns']]) queryClientInstance.invalidateQueries({ queryKey: key });
  // 4) 확인: 예전 이름이 남아 있는지 다시 센다
  const [after, afterReturns, afterManual] = await Promise.all([loadPurchaseHistory(), loadReturns(), loadManualParts().catch(() => [])]);
  const left = after.filter((i) => hit(i.manufacturer) || hit(i.oem_manufacturer)).length + afterReturns.filter((r) => hit(r.manufacturer)).length + afterManual.filter((m) => hit(m.manufacturer) || hit(m.oem_manufacturer)).length;
  return { changed: total, left };
}
