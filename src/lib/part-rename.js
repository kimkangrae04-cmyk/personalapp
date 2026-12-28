import { base44 } from '@/api/base44Client';
import { ensureManufacturers, loadAll, loadReturns } from '@/lib/catalog';
import { loadManualParts, loadPurchaseHistory, partKey } from '@/lib/parts';
import { queryClientInstance } from '@/lib/query-client';
import { migrateManualParts } from '@/lib/manuals';
import { migratePresetParts } from '@/lib/cart-presets';

// 부품 기본 정보(품번·제조사·품명) 일괄 수정: 이 부품의 모든 매입·반품 기록과 직접 만든 부품을 함께 바꾼다.
// 부품을 구분하는 키(품번·제조사, 품번이 없으면 품명)가 바뀌면 사진·정품 번호·분류·연결 기록도 새 키로 옮긴다.
const KEYED = ['PartOem', 'PartImage', 'PartClass', 'PartSpec', 'PartFitment', 'PartNote', 'PartNickname', 'PartHazard', 'PartBadge', 'PartStockNeed'];
const FIELDS = ['part_no', 'manufacturer', 'product_name'];
const clean = (v) => String(v ?? '').trim();

async function inBatches(list, fn, size = 6) {
  for (let i = 0; i < list.length; i += size) await Promise.all(list.slice(i, i + size).map(fn));
}

/** 바꾸기 전에 몇 건이 바뀌는지 알려 준다. next: { part_no?, manufacturer?, product_name? } (없으면 그대로) */
export async function renamePlan(part, next) {
  const values = Object.fromEntries(FIELDS.map((f) => [f, clean(next?.[f] ?? part[f])]));
  if (!values.part_no && !values.product_name) throw new Error('품번이나 품명 중 하나는 있어야 합니다.');
  const [purchases, returns, manual] = await Promise.all([loadPurchaseHistory(), loadReturns(), loadManualParts().catch(() => [])]);
  const mine = purchases.filter((item) => partKey(item) === part.key);
  const myReturns = returns.filter((item) => (item.part_key || partKey(item)) === part.key);
  const myManual = manual.filter((row) => partKey(row) === part.key);
  const newKey = partKey(values);
  const changed = FIELDS.filter((f) => values[f] !== clean(part[f]));
  return { values, name: values.product_name, oldKey: part.key, newKey, keyChanged: newKey !== part.key, changed, purchases: mine, returns: myReturns, manual: myManual };
}

export async function renamePart(plan, onProgress) {
  const { values, newKey, keyChanged } = plan;
  const patchFor = (row) => Object.fromEntries(FIELDS.filter((f) => clean(row[f]) !== values[f]).map((f) => [f, values[f]]));
  let done = 0;
  const total = plan.purchases.length + plan.returns.length + plan.manual.length;
  const tick = () => onProgress?.(++done, total);
  if (values.manufacturer) await ensureManufacturers([values.manufacturer]);
  await inBatches(plan.purchases, async (item) => { const p = patchFor(item); if (Object.keys(p).length) await base44.entities.PurchaseItem.update(item.id, p); tick(); });
  await inBatches(plan.returns, async (item) => { await base44.entities.ReturnItem.update(item.id, { ...patchFor(item), part_key: newKey }); tick(); });
  await inBatches(plan.manual, async (row) => { const p = patchFor(row); if (Object.keys(p).length) await base44.entities.ManualPart.update(row.id, p); tick(); });
  if (keyChanged) {
    for (const entity of KEYED) {
      const rows = await loadAll(entity, { part_key: plan.oldKey });
      await inBatches(rows, (row) => base44.entities[entity].update(row.id, { part_key: newKey }));
    }
    const [a, b] = await Promise.all([loadAll('PartCompatibility', { part_key_a: plan.oldKey }), loadAll('PartCompatibility', { part_key_b: plan.oldKey })]);
    await inBatches(a, (row) => base44.entities.PartCompatibility.update(row.id, { part_key_a: newKey }));
    await inBatches(b, (row) => base44.entities.PartCompatibility.update(row.id, { part_key_b: newKey }));
  }
  // 매뉴얼에 넣어 둔 이 부품도 새 이름·키로 따라가게 한다.
  try { await migrateManualParts(new Map([[plan.oldKey, { key: newKey, ...values }]])); } catch { /* 매뉴얼은 다음에 다시 맞춘다 */ }
  try { await migratePresetParts(new Map([[plan.oldKey, { key: newKey, ...values }]])); } catch { /* 카트 프리셋은 다음에 다시 맞춘다 */ }
  for (const key of [['purchase-candidates'], ['parts-for-links'], ['part-oem'], ['part-images'], ['part-classes'], ['part-specs'], ['part-fitments'], ['part-notes'], ['part-nicknames'], ['part-hazards'], ['part-badges'], ['part-stock-needs'], ['part-returns'], ['manufacturers']]) queryClientInstance.invalidateQueries({ queryKey: key });
  return { newKey, changed: total };
}
