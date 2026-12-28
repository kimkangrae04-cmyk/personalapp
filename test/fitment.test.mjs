import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { allFitments, cleanFitments, fitmentCounts, fitmentWords, formatFitment, matchesFitment } from '../src/lib/part-fitment.js';
const require = createRequire(import.meta.url);
const inbox = require('../electron/inbox.cjs');
const { Store } = require('../electron/store.cjs');

const messy = [
  { models: ['tgx', 'TGX ', '메가트럭'], powers: ['500마력', '480hp', '480', 'abc'], emissions: ['euro6', 'EURO 6', '6'] },
  { models: ['TGX', '메가트럭'], powers: ['480', '500'], emissions: ['유로 6'] },
  { models: [], powers: [], emissions: [] }, { emissions: ['상관없음', '유로 5'] }, { emissions: 'Euro 6d' }, { powers: ['440 PS'] }, null,
];
const clean = cleanFitments(messy);
assert.deepEqual(clean, [
  { models: ['TGX', '메가트럭'], powers: ['480', '500'], emissions: ['유로 6'] },
  { models: [], powers: [], emissions: ['상관 없음'] }, { models: [], powers: [], emissions: ['유로 6 D'] }, { models: [], powers: ['440'], emissions: [] },
]);
assert.deepEqual(inbox.cleanFitments(messy), clean, '받기 함과 화면의 정리 규칙이 같다');
assert.equal(formatFitment(clean[0]), 'TGX/메가트럭 · 480/500마력 · 유로 6');

// 거르기: 한 줄 안에서 함께 맞아야 하고, 비운 칸은 막지 않지만 고른 것 하나는 적혀 있어야 한다
const f = (models, powers = [], emissions = []) => ({ models, powers, emissions });
const sel = (models = [], powers = [], emissions = []) => ({ models, powers, emissions });
const two = [f(['TGX'], ['480'], ['유로 6']), f(['TGS'], ['440'], ['유로 5'])];
assert.ok(matchesFitment(two, sel(['TGX'], ['480'])) && !matchesFitment(two, sel(['TGX'], ['440'])));
assert.ok(matchesFitment([f(['TGX'])], sel(['TGX'], ['480'])) && !matchesFitment([f(['TGX'])], sel([], ['480'])));
assert.ok(matchesFitment([f([], [], ['상관 없음'])], sel([], [], ['유로 5'])) && matchesFitment([], sel()) && !matchesFitment([], sel(['TGX'])));
const counts = fitmentCounts([two, [f(['TGX'])], []], sel(['TGX']));
assert.deepEqual(counts.models, [{ value: 'TGS', n: 1 }, { value: 'TGX', n: 2 }]);
assert.deepEqual(counts.powers, [{ value: '440', n: 1 }, { value: '480', n: 2 }]);
assert.ok(fitmentWords(two).includes('TGX 480마력 유로 6') && fitmentWords(two).includes('euro 6'));
assert.equal(allFitments([], [{ key: 'emission', values: ['Euro 6'] }])[0].emissions[0], '유로 6');

// PhotoDrop 받기 함: 더하기·빼기
const s = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-fit-')));
const key = JSON.stringify(['part', 'a-1', 'man']);
const send = (c) => inbox.applyRequest(s, { request_id: 'pd-fit-0001', fitments: [c] });
let r = send({ part_no: 'A-1', manufacturer: 'MAN', add: [{ models: ['tgx'], powers: ['480'] }] });
assert.ok(r.ok); assert.deepEqual(inbox.changedEntities(r), ['PartFitment']); assert.equal(s.table('PartFitment')[0].part_key, key);
r = send({ part_key: key, add: [{ models: ['TGX'], powers: ['480마력'] }] }); assert.equal(r.fitments[0].changed, false);
send({ part_key: key, add: [{ emissions: ['유로 5'] }], remove: [{ models: ['TGX'], powers: ['480'] }] });
assert.deepEqual(s.table('PartFitment')[0].fitments, [f([], [], ['유로 5'])]);
send({ part_key: key, remove: [{ emissions: ['euro5'] }] }); assert.equal(s.table('PartFitment').length, 0);
assert.equal(send({ add: [{ models: ['TGX'] }] }).ok, false);

// 예전 스펙의 배기 규제 옮기기
{
  const { migrateEmissionSpecs } = require('../electron/migrate.cjs');
  const m = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-mig-')));
  const em = (...values) => ({ key: 'emission', label: '적용 배기 규제', values }), dir = { key: 'direction', label: '방향', values: ['L'] };
  for (const [k, specs] of [['a', [em('Euro 6')]], ['b', [dir, em('유로5', 'EURO 6')]], ['c', [em('Euro 6')]], ['d', [dir]], ['e', [em()]]]) m.create('PartSpec', { part_key: k, specs });
  m.create('PartFitment', { part_key: 'b', fitments: [f(['TGX'], ['480']), f(['TGS'], [], ['유로 5'])] });
  m.create('PartFitment', { part_key: 'c', fitments: [f(['TGS'], [], ['유로 5'])] });
  let saved = 0;
  assert.equal(migrateEmissionSpecs(m, { before: (r) => { saved = r.length; } }), 3); assert.equal(saved, 4);
  const fit = (k) => m.table('PartFitment').find((r) => r.part_key === k)?.fitments;
  assert.deepEqual(fit('a'), [f([], [], ['유로 6'])]);
  assert.deepEqual(fit('b'), [f(['TGX'], ['480'], ['유로 5', '유로 6']), f(['TGS'], [], ['유로 5'])]);
  assert.deepEqual(fit('c'), [f(['TGS'], [], ['유로 5']), f([], [], ['유로 6'])]);
  assert.equal(fit('e'), undefined);
  assert.deepEqual(m.table('PartSpec').map((r) => [r.part_key, r.specs]).sort(), [['b', [dir]], ['d', [dir]]]);
  assert.equal(migrateEmissionSpecs(m, { before: () => assert.fail('두 번째는 할 일이 없다') }), 0);
}
console.log('fitment ok');
