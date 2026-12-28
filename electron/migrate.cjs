// 예전에 스펙으로 적은 '적용 배기 규제'를 적용 차량(PartFitment)으로 옮긴다. 켤 때마다·데이터를 가져온 뒤에 부르며, 옮길 것이 없으면 아무 일도 하지 않는다.
//  - 이미 적은 차량 줄이 있으면 배기 규제를 비워 둔 줄에 채우고, 모든 줄에 규제가 적혀 있는데 빠진 값이 있으면 새 줄로 더한다.
//  - 적용 차량을 먼저 저장한 뒤 스펙에서 뺀다(중간에 꺼져도 값이 사라지지 않고, 다시 해도 결과가 같다).
const { cleanFitments } = require('./inbox.cjs');

const isEmission = (s) => s?.key === 'emission';

function migrateEmissionSpecs(store, { before = () => {} } = {}) {
  const rows = store.table('PartSpec').filter((r) => r.part_key && Array.isArray(r.specs) && r.specs.some(isEmission));
  if (!rows.length) return 0;
  before(rows);
  let moved = 0;
  for (const row of [...rows]) {
    const [old] = cleanFitments([{ emissions: row.specs.filter(isEmission).flatMap((s) => s.values || []) }]);
    if (old) {
      const fit = store.table('PartFitment').find((r) => r.part_key === row.part_key);
      const now = cleanFitments(fit?.fitments);
      let next = now.map((f) => (f.emissions.length ? f : { ...f, emissions: old.emissions }));
      const have = new Set(next.flatMap((f) => f.emissions));
      const missing = have.has('상관 없음') ? [] : old.emissions.filter((v) => !have.has(v));
      if (missing.length) next.push({ emissions: missing });
      next = cleanFitments(next);
      const updated_at = new Date().toISOString();
      if (!fit) store.create('PartFitment', { part_key: row.part_key, fitments: next, updated_at });
      else if (JSON.stringify(next) !== JSON.stringify(now)) store.update('PartFitment', fit.id, { fitments: next, updated_at });
      moved += 1;
    }
    const specs = row.specs.filter((s) => !isEmission(s));
    if (specs.length) store.update('PartSpec', row.id, { specs, updated_at: new Date().toISOString() });
    else store.delete('PartSpec', row.id);
  }
  store.flush();
  return moved;
}

module.exports = { migrateEmissionSpecs };
