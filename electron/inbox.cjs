// 매입 받기 함: PhotoDrop(카톡 품번 카드)처럼 PC의 다른 프로그램이 매입을 넣어 달라고 할 때 쓰는 입구.
//
// 다른 프로그램은 거래 관리자의 data\*.json 에 직접 쓰면 안 된다(거래 관리자가 메모리의 내용으로 다시 써서 지워진다).
// 대신 %APPDATA%\거래 관리자\inbox\ 에 요청 파일 하나(<요청 번호>.json)를 놓으면, 거래 관리자가 읽어서
// 보통 매입과 똑같이 저장소에 넣고, 결과를 inbox\done\<요청 번호>.json 에 남긴 뒤 요청 파일을 치운다.
//
// 요청 파일 모양:
//   { "v": 1, "request_id": "pd-…", "source": "PhotoDrop", "items": [
//       { "purchase_date": "2026-12-10", "vendor_name": "원오토", "part_no": "81.27120-6198", "product_name": "ABS 센서(긴)",
//         "manufacturer": "WABCO", "oem_part_nos": [], "quantity": 3, "unit_price": 140000, "memo": "" } ],
//     "vendors": [ { "name": "디디엠 대덕", "memo": "사업자 101-01-84836" } ],   ← 거래처만 더할 때 (items 없이도 됨)
//     "nicknames": [ { "part_key": "[\"part\",\"81.27421-0264\",\"hella\"]" (또는 part_no·manufacturer·product_name),
//                      "add": ["일자 센서"], "remove": ["옛 이름"] } ] }   ← 부품 닉네임 더하기·빼기 (items 없이도 됨)
//     "photos": [ { "part_key": "[\"part\",…]", "ref": "사진마다 하나뿐인 이름", "type": "image/jpeg", "base64": "…" } ]   ← 부품 사진 더하기
//     "vendor_changes": [ { "id": "매입 기록 id", "from": "지금 거래처", "to": "새 거래처" } ]   ← 매입 기록의 거래처만 바꾸기
//   거래처 바꾸기: vendor_name 하나만 고친다(품번·이름·제조사·수량·단가는 그대로). 지금 거래처가 from과 다르면
//   그사이 다른 사람이 고친 것이므로 바꾸지 않는다. '미정'으로는 미래 날짜만. (features.txt: purchase-vendor)
//   부품 사진: 그 부품에 대표 사진이 없으면 대표로, 있으면 추가 사진(extra)으로만 넣는다. 기존 사진은 바꾸거나 지우지 않는다.
//   한 번 넣은 ref는 InboxPhoto 표에 적어 두어, 여러 PC가 같은 사진을 보내거나 나중에 사람이 지운 뒤에도 다시 들어가지 않는다.
//   이 기능이 있는 거래 관리자는 inbox\features.txt 에 part-photos 라고 적어 둔다(위젯은 이것을 보고 보낸다).
//     "fitments": [ { "part_key": "…" (또는 part_no·manufacturer·product_name), "add": [ { "models": ["TGX"], "powers": ["480"], "emissions": ["유로 6"] } ], "remove": [ …같은 모양 ] } ]
//   적용 차량(모델·마력·배기 규제) 더하기·빼기. 한 줄 = 함께 맞는 조합, 비운 칸은 정하지 않음. 뺄 것은 값이 모두 같은 줄만 뺀다. (features.txt: part-fitment)
//     "returns": [ { "job": "반품 목록의 번호", "ref": "확인할 때마다 하나뿐인 이름", "return_date": "2026-12-30", "quantity": 1, "memo": "불량",
//                    "source_purchase_id": "매입 기록 id" (없으면 part_key·vendor_name·purchase_date로 찾는다) },
//                  { "job": "…", "cancel": true } ]   ← 반품 내역에 적기 · 적은 것 되돌리기 (features.txt: part-return)
//   반품: '새 반품일 등록' 화면(src/lib/catalog.js collectReturns)과 같은 규칙. 매입 기록이 있어야 하고, 남은 수량보다 많이 반품할 수 없다.
//   같은 job은 늘 한 줄이다(고치면 바꿔 적는다). 한 번 다룬 ref는 InboxReturn 표에 적어 두어 여러 PC가 보내도 한 번만 들어간다.
//   사람이 화면에서 적은 반품은 바꾸거나 지우지 않는다. 같은 매입·같은 날·같은 수량이 이미 있으면 그것으로 친다.
//   닉네임은 거래 관리자 화면과 같은 곳(PartNickname, 부품 키마다 한 줄)에 저장한다. 목록을 통째로 바꾸지 않고
//   더할 것·뺄 것만 받으므로, 그사이 거래 관리자에서 고친 닉네임이 지워지지 않는다.
//
// 지키는 것
//  - 덮어쓰지 않는다: 새 기록만 더한다(store.create). 기존 매입에서 바꾸는 것은 vendor_changes의 거래처뿐이다.
//    지우는 것은 이 받기 함이 넣은 반품(inbox_job)뿐이다.
//  - 두 번 들어가지 않는다: 들어간 기록마다 inbox_ref(요청 번호#순서)를 남기고, 같은 inbox_ref가 이미 있으면 넣지 않는다.
//    같은 요청 파일을 다시 놓거나, 넣는 도중 꺼졌다 켜져도 한 번만 들어간다.
//  - 화면의 매입 저장과 같은 규칙: 거래처 '미정'은 미래 날짜만, 위험 품목은 넣지 않음,
//    품번이 있는 부품의 이름이 등록된 이름과 다르면 등록된 이름으로(비어 있으면 등록된 이름으로 채움),
//    없는 거래처·제조사는 목록에 더함. (이름 자체를 바꾸는 것은 거래 관리자 화면에서만)
const fs = require('fs');
const path = require('path');

const clean = (v) => String(v ?? '').trim();
const lower = (v) => clean(v).toLocaleLowerCase();
const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const partKey = (it) => { const no = clean(it.part_no); return JSON.stringify([no ? 'part' : 'name', lower(no || it.product_name), lower(it.manufacturer)]); };
const FEATURES = ['part-photos', 'purchase-vendor', 'part-fitment', 'part-return'];
const MAX_PHOTO = 8 * 1024 * 1024;
// 내용 첫머리로 사진 종류 확인 (적어 온 종류는 믿지 않는다)
function photoType(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['image/jpeg', '.jpg'];
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return ['image/png', '.png'];
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return ['image/webp', '.webp'];
  return null;
}
function readKey(text) {
  try { const k = JSON.parse(String(text || '')); if (Array.isArray(k) && k.length === 3 && (k[0] === 'part' || k[0] === 'name') && k.every((x) => typeof x === 'string') && k[1]) return JSON.stringify(k); } catch { /* 아래 */ }
  return null;
}
// 요청으로 바뀐 표 이름 (화면·다른 PC에 알릴 것)
function changedEntities(r) {
  const out = [];
  if ((r?.created || []).length || (r?.vendor_changes || []).some((c) => c.changed)) out.push('PurchaseItem');
  if ((r?.vendors || []).some((v) => !v.existed) || (r?.vendor_changes || []).some((c) => c.new_vendor)) out.push('Vendor');
  if ((r?.nicknames || []).some((n) => n.changed)) out.push('PartNickname');
  if ((r?.photos || []).some((p) => p.added)) out.push('PartImage');
  if ((r?.fitments || []).some((f) => f.changed)) out.push('PartFitment');
  if ((r?.returns || []).some((x) => x.changed)) out.push('ReturnItem');
  return out;
}
// 적용 차량 정리: 화면(src/lib/part-fitment.js)의 cleanFitments와 같은 규칙 (test/fitment.test.mjs 가 둘이 같은지 확인)
const FIT_KEYS = ['models', 'powers', 'emissions'];
function cleanFitValue(field, raw) {
  const v = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!v) return '';
  if (field === 'powers') { const m = v.replace(/,/g, '').match(/^(\d{2,4})\s*(마력|hp|ps)?$/i); return m ? String(Number(m[1])) : ''; }
  if (field === 'emissions') {
    const m = v.match(/^(?:euro|유로)\s*[-.]?\s*(\d)\s*(.*)$/i) || v.match(/^(\d)()$/);
    if (m) return '유로 ' + m[1] + (m[2] ? ' ' + m[2].toUpperCase() : '');
    return /^상관\s*없음$/.test(v) ? '상관 없음' : v;
  }
  return /^[\x20-\x7e]+$/.test(v) ? v.toUpperCase() : v;
}
const fitKey = (f) => JSON.stringify(FIT_KEYS.map((k) => [...(f?.[k] || [])].map((v) => v.toLowerCase()).sort()));
function cleanFitments(list) {
  const out = [], seen = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    const f = {};
    for (const key of FIT_KEYS) {
      const vals = [], have = new Set(), src = raw?.[key];
      for (const x of Array.isArray(src) ? src : src == null ? [] : [src]) { const v = cleanFitValue(key, x), k = v.toLowerCase(); if (v && !have.has(k)) { have.add(k); vals.push(v); } }
      if (key === 'powers') vals.sort((a, b) => Number(a) - Number(b));
      f[key] = key === 'emissions' && vals.includes('상관 없음') ? ['상관 없음'] : vals.slice(0, 20);
    }
    const k = fitKey(f);
    if (!FIT_KEYS.some((x) => f[x].length) || seen.has(k)) continue;
    seen.add(k); out.push(f);
  }
  return out.slice(0, 30);
}
const HAZARD = '이 품목은 위험 품목으로 등록되었습니다. 주문이 불가합니다.';

function calendarToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return get('year') + '-' + get('month') + '-' + get('day');
}

// 요청 하나를 저장소에 넣는다. 결과: { ok, created: [...ids], skipped: [...], errors: [...] }
// save({ name, type, bytes }) → { file_url }: 사진 파일을 저장하는 함수 (없으면 사진은 넣지 못한다)
function applyRequest(store, req, today = calendarToday(), { save = null } = {}) {
  const out = { request_id: req.request_id, ok: true, created: [], skipped: [], errors: [], at: new Date().toISOString() };
  const id = clean(req.request_id);
  if (!/^[A-Za-z0-9_.-]{6,80}$/.test(id)) return { ...out, ok: false, errors: ['요청 번호가 올바르지 않습니다'] };
  const items = Array.isArray(req.items) ? req.items.slice(0, 50) : [];
  const newVendors = Array.isArray(req.vendors) ? req.vendors.slice(0, 20) : [];
  const nickChanges = Array.isArray(req.nicknames) ? req.nicknames.slice(0, 50) : [];
  const newPhotos = Array.isArray(req.photos) ? req.photos.slice(0, 10) : [];
  const moves = Array.isArray(req.vendor_changes) ? req.vendor_changes.slice(0, 300) : [];
  const fitChanges = Array.isArray(req.fitments) ? req.fitments.slice(0, 50) : [];
  const returns = Array.isArray(req.returns) ? req.returns.slice(0, 50) : [];
  if (!items.length && !newVendors.length && !nickChanges.length && !newPhotos.length && !moves.length && !fitChanges.length && !returns.length) return { ...out, ok: false, errors: ['넣을 매입이 없습니다'] };
  out.nicknames = [];
  // 부품 닉네임: 화면(part-nicknames.js)의 cleanNicknames와 같은 규칙 (공백 정리, 60자, 대소문자 무시 중복 제거, 20개까지)
  const cleanNicks = (values) => {
    const seen = new Set(), list = [];
    for (const raw of values || []) {
      const v = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const k = v.toLocaleLowerCase();
      if (!v || seen.has(k)) continue;
      seen.add(k); list.push(v);
    }
    return list.slice(0, 20);
  };
  for (const n of nickChanges) {
    // part_key(거래 관리자 부품 키 그대로)가 있으면 그것을, 없으면 품번·제조사(품번이 없으면 제품명)로 만든다
    let key = readKey(n && n.part_key);
    if (!key && n && (clean(n.part_no) || clean(n.product_name))) key = partKey(n);
    if (!key) { out.errors.push({ nickname: true, reason: '닉네임을 붙일 부품(품번 또는 제품명)을 확인하세요' }); continue; }
    const add = cleanNicks(Array.isArray(n.add) ? n.add : []);
    const remove = new Set(cleanNicks(Array.isArray(n.remove) ? n.remove : []).map((v) => v.toLocaleLowerCase()));
    const row = store.table('PartNickname').find((r) => r.part_key === key);
    const now = cleanNicks(row ? row.nicknames : []);
    const next = cleanNicks([...now.filter((v) => !remove.has(v.toLocaleLowerCase())), ...add]);
    const same = JSON.stringify(next) === JSON.stringify(now);
    if (!same) {
      if (!next.length) { if (row) store.delete('PartNickname', row.id); }
      else if (row) store.update('PartNickname', row.id, { nicknames: next, updated_at: new Date().toISOString() });
      else store.create('PartNickname', { part_key: key, nicknames: next, updated_at: new Date().toISOString() });
    }
    out.nicknames.push({ part_key: key, nicknames: next, changed: !same });
  }
  if (fitChanges.length) out.fitments = [];
  for (const c of fitChanges) {
    let key = readKey(c && c.part_key);
    if (!key && c && (clean(c.part_no) || clean(c.product_name))) key = partKey(c);
    if (!key) { out.errors.push({ fitment: true, reason: '적용 차량을 붙일 부품(품번 또는 제품명)을 확인하세요' }); continue; }
    const drop = new Set(cleanFitments(c.remove).map(fitKey));
    const row = store.table('PartFitment').find((r) => r.part_key === key);
    const now = cleanFitments(row ? row.fitments : []);
    const next = cleanFitments([...now.filter((f) => !drop.has(fitKey(f))), ...cleanFitments(c.add)]);
    const same = JSON.stringify(next) === JSON.stringify(now);
    if (!same) {
      if (!next.length) { if (row) store.delete('PartFitment', row.id); }
      else if (row) store.update('PartFitment', row.id, { fitments: next, updated_at: new Date().toISOString() });
      else store.create('PartFitment', { part_key: key, fitments: next, updated_at: new Date().toISOString() });
    }
    out.fitments.push({ part_key: key, fitments: next, changed: !same });
  }
  out.vendors = [];
  // 거래처만 더하기: 거래처 화면과 같게 같은 이름(대소문자 무시)이 있으면 더하지 않는다
  for (const v of newVendors) {
    const name = clean(v && v.name).slice(0, 80);
    if (!name || name === '미정') { out.errors.push({ vendor: name, reason: '거래처 이름을 확인하세요' }); continue; }
    const same = store.table('Vendor').find((row) => clean(row.name).toLocaleLowerCase() === name.toLocaleLowerCase());
    if (same) { out.vendors.push({ name: same.name, id: same.id, existed: true }); continue; }
    const row = store.create('Vendor', { name, memo: clean(v.memo).slice(0, 200) });
    out.vendors.push({ name, id: row.id, existed: false });
  }
  if (newPhotos.length) out.photos = [];
  for (const p of newPhotos) {
    const key = readKey(p && p.part_key), ref = clean(p && p.ref).slice(0, 400);
    if (!key || !ref) { out.errors.push({ photo: ref, reason: '사진을 붙일 부품을 확인하세요' }); continue; }
    if (store.table('InboxPhoto').some((r) => r.ref === ref)) { out.photos.push({ ref, part_key: key, added: false }); continue; }
    const bytes = Buffer.from(String(p.base64 || ''), 'base64');
    const kind = photoType(bytes);
    if (!kind || bytes.length > MAX_PHOTO || !save) { out.errors.push({ photo: ref, reason: !save ? '사진을 저장할 수 없습니다' : kind ? '사진이 너무 큽니다' : '사진 파일이 아닙니다' }); continue; }
    const { file_url } = save({ name: 'photodrop' + kind[1], type: kind[0], bytes });
    const extra = store.table('PartImage').some((r) => r.part_key === key && r.file_url && !r.extra);
    store.create('PartImage', { part_key: key, file_url, ...(extra ? { extra: true } : {}), inbox_ref: ref, source: clean(req.source).slice(0, 40) || '다른 프로그램' });
    store.create('InboxPhoto', { ref, part_key: key });
    out.photos.push({ ref, part_key: key, added: true, extra });
  }
  if (moves.length) out.vendor_changes = [];
  for (const c of moves) {
    const rid = clean(c && c.id), from = clean(c && c.from), asked = clean(c && c.to).slice(0, 80);
    const row = store.table('PurchaseItem').find((r) => r.id === rid);
    const fail = (reason) => out.errors.push({ id: rid, reason });
    if (!row) { fail('거래 관리자에서 이미 지워진 매입입니다'); continue; }
    if (!asked) { fail('바꿀 거래처를 확인하세요'); continue; }
    if (asked === '미정' && !(clean(row.purchase_date) > today)) { fail("거래처 '미정'은 미래 날짜(매입 예정)에만 쓸 수 있습니다"); continue; }
    const known = asked === '미정' ? null : store.table('Vendor').find((v) => lower(v.name) === lower(asked));
    const to = known ? clean(known.name) : asked;
    if (clean(row.vendor_name) === to) { out.vendor_changes.push({ id: rid, vendor_name: to, changed: false }); continue; }
    if (clean(row.vendor_name) !== from) { fail("그사이 거래 관리자에서 거래처가 '" + (clean(row.vendor_name) || '없음') + "'(으)로 바뀌어 고치지 않았습니다"); continue; }
    const isNew = !known && asked !== '미정';
    if (isNew) store.create('Vendor', { name: to });
    store.update('PurchaseItem', rid, { vendor_name: to });
    out.vendor_changes.push({ id: rid, vendor_name: to, changed: true, ...(isNew ? { new_vendor: true } : {}) });
  }
  if (returns.length) out.returns = [];
  for (const c of returns) {
    const job = clean(c && c.job), ref = clean(c && c.ref).slice(0, 200);
    const fail = (reason) => out.errors.push({ job, reason });
    if (!/^[A-Za-z0-9_-]{4,60}$/.test(job)) { fail('반품 번호를 확인하세요'); continue; }
    const mine = store.table('ReturnItem').filter((r) => r.inbox_job === job);
    if (c.cancel) {
      for (const r of mine) store.delete('ReturnItem', r.id);
      out.returns.push({ job, cancelled: mine.length, changed: mine.length > 0 });
      continue;
    }
    if (!ref) { fail('반품 번호를 확인하세요'); continue; }
    if (store.table('InboxReturn').some((r) => r.ref === ref)) { out.returns.push({ job, ref, changed: false }); continue; }
    const date = clean(c.return_date), qty = num(c.quantity);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) { fail('반품 날짜를 확인하세요'); continue; }
    if (!(qty > 0)) { fail('반품 수량을 확인하세요'); continue; }
    // 이 매입에서 아직 반품하지 않은 수량 (이 반품이 전에 적어 둔 것은 빼고 센다)
    const left = (p) => (Number(p.quantity) || 0) - store.table('ReturnItem').filter((r) => r.source_purchase_id === p.id && r.inbox_job !== job).reduce((n, r) => n + (Number(r.quantity) || 0), 0);
    const bought = store.table('PurchaseItem').filter((p) => p.purchase_status !== 'planned');
    const wanted = clean(c.source_purchase_id);
    let source = wanted ? bought.find((p) => p.id === wanted) : null;
    if (!wanted) {
      const key = readKey(c.part_key) || (clean(c.part_no) || clean(c.product_name) ? partKey(c) : null);
      const same = bought.filter((p) => partKey(p) === key && clean(p.vendor_name) === clean(c.vendor_name) && clean(p.purchase_date) === clean(c.purchase_date));
      source = same.find((p) => left(p) + 1e-9 >= qty) || same[0] || null;
    }
    if (!source) { fail('원래 매입 기록을 찾지 못했습니다'); continue; }
    if (date < clean(source.purchase_date)) { fail('매입일(' + clean(source.purchase_date) + ')보다 앞선 날짜로 반품할 수 없습니다'); continue; }
    const hand = store.table('ReturnItem').find((r) => !r.inbox_job && r.source_purchase_id === source.id && clean(r.return_date) === date && Number(r.quantity) === qty);
    if (!hand && qty > left(source) + 1e-9) { fail('매입 ' + (Number(source.quantity) || 0) + '개 가운데 반품할 수 있는 수량은 ' + Math.max(0, left(source)) + '개입니다'); continue; }
    for (const r of mine) store.delete('ReturnItem', r.id);
    if (!hand) {
      store.create('ReturnItem', {
        return_date: date, source_purchase_id: source.id, source_purchase_date: source.purchase_date, part_key: partKey(source),
        vendor_name: source.vendor_name, part_no: source.part_no || '', manufacturer: source.manufacturer || '', product_name: source.product_name || '',
        quantity: qty, unit_price: Number(source.unit_price) || 0, memo: clean(c.memo).slice(0, 500),
        inbox_job: job, inbox_ref: ref, source: clean(req.source).slice(0, 40) || '다른 프로그램',
      });
    }
    store.create('InboxReturn', { ref, job });
    out.returns.push({ job, ref, changed: !hand || mine.length > 0, ...(hand ? { existed: true } : {}) });
  }
  if (out.errors.length) out.ok = false;

  const existingRefs = new Set(store.table('PurchaseItem').map((r) => r.inbox_ref).filter(Boolean));
  // 등록된 부품 이름: 같은 부품(품번+제조사)의 가장 최근 매입 기록 → 직접 만든 부품
  const names = new Map();
  const byDate = [...store.table('PurchaseItem')].sort((a, b) => String(b.purchase_date || '').localeCompare(String(a.purchase_date || '')) || String(b.updated_date || b.created_date || '').localeCompare(String(a.updated_date || a.created_date || '')));
  for (const r of byDate) { if (!clean(r.part_no) || !clean(r.product_name)) continue; const k = partKey(r); if (!names.has(k)) names.set(k, clean(r.product_name)); }
  for (const m of store.table('ManualPart')) { if (!clean(m.part_no) || !clean(m.product_name)) continue; const k = partKey(m); if (!names.has(k)) names.set(k, clean(m.product_name)); }
  out.names = [];
  const hazards = new Set(store.table('PartHazard').map((h) => h.part_key));
  const rows = [];
  items.forEach((it, i) => {
    const ref = id + '#' + i;
    if (existingRefs.has(ref)) { out.skipped.push({ index: i, reason: '이미 들어간 매입' }); return; }
    const date = clean(it.purchase_date);
    const vendor = clean(it.vendor_name);
    const part = clean(it.part_no), name = clean(it.product_name);
    const qty = num(it.quantity), price = num(it.unit_price);
    const bad = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) bad.push('날짜');
    if (!vendor) bad.push('거래처');
    else if (vendor === '미정' && !(date > today)) { out.errors.push({ index: i, reason: "거래처 '미정'은 미래 날짜(매입 예정)에만 쓸 수 있습니다" }); return; }
    if (!part && !name) bad.push('품번 또는 제품명');
    if (!(qty > 0)) bad.push('수량');
    if (price < 0) bad.push('단가');
    if (bad.length) { out.errors.push({ index: i, reason: bad.join(', ') + '을(를) 확인하세요' }); return; }
    if (hazards.has(partKey(it))) { out.errors.push({ index: i, reason: HAZARD }); return; }
    const oems = (Array.isArray(it.oem_part_nos) ? it.oem_part_nos : []).map(clean).filter(Boolean);
    let productName = name;
    const registered = part ? names.get(partKey(it)) : null;
    if (registered && registered.toLocaleLowerCase() !== name.toLocaleLowerCase()) {
      if (name) out.names.push({ index: i, kept: registered, asked: name });
      productName = registered;
    }
    rows.push({
      purchase_date: date,
      purchase_status: date > today ? 'planned' : 'confirmed',
      vendor_name: vendor,
      part_no: part,
      manufacturer: clean(it.manufacturer),
      ...(oems.length ? { oem_part_no: oems[0], oem_part_nos: oems } : {}),
      ...(clean(it.oem_manufacturer) ? { oem_manufacturer: clean(it.oem_manufacturer) } : {}),
      product_name: productName,
      quantity: qty,
      unit_price: price,
      memo: clean(it.memo),
      inbox_ref: ref,
      source: clean(req.source).slice(0, 40) || '다른 프로그램',
    });
  });
  if (out.errors.length) out.ok = false;
  if (!rows.length) return out;

  // 거래처·제조사가 목록에 없으면 더한다(화면의 매입 저장과 같은 규칙)
  const vendors = new Set(store.table('Vendor').map((v) => clean(v.name)));
  for (const v of new Set(rows.map((r) => r.vendor_name))) if (v !== '미정' && !vendors.has(v)) store.create('Vendor', { name: v });
  const mfrs = new Set(store.table('Manufacturer').map((m) => lower(m.name)));
  for (const r of rows) for (const m of [r.manufacturer, r.oem_manufacturer]) {
    if (clean(m) && !mfrs.has(lower(m))) { store.create('Manufacturer', { name: clean(m) }); mfrs.add(lower(m)); }
  }
  for (const r of rows) out.created.push(store.create('PurchaseItem', r).id);
  return out;
}

// inbox 폴더를 지켜보다가 요청이 오면 넣는다. onChanged([바뀐 표 이름]): 화면을 새로 고치게 알리는 함수
// apply(req) → 결과 (또는 Promise). 없으면 이 PC의 store에 바로 넣는다.
// 지점 PC는 apply로 본점에 보내 본점에서 넣게 한다. 본점에 닿지 못하면(err.retry) 요청 파일을 그대로 두고 나중에 다시 한다.
function createInbox({ store, dir, onChanged, apply = null, save = null, log = () => {} }) {
  const doneDir = path.join(dir, 'done');
  fs.mkdirSync(doneDir, { recursive: true });
  try { fs.writeFileSync(path.join(dir, 'features.txt'), FEATURES.join('\n')); } catch (e) { log('inbox features', e); }
  let busy = false, again = false, watcher = null, timer = null;

  function writeResult(id, result) {
    // 결과 파일도 덮어쓰지 않는다: 같은 이름이 있으면 번호를 붙인다
    let target = path.join(doneDir, id + '.json');
    for (let n = 2; fs.existsSync(target); n++) target = path.join(doneDir, id + '-' + n + '.json');
    const tmp = target + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(result, null, 1));
    fs.renameSync(tmp, target);
  }

  async function run() {
    if (busy) { again = true; return; }
    busy = true;
    const changed = new Set();
    try {
      const files = fs.readdirSync(dir).filter((f) => /^[A-Za-z0-9_.-]+\.json$/.test(f)).sort();
      for (const f of files) {
        const full = path.join(dir, f);
        let req;
        try { req = JSON.parse(fs.readFileSync(full, 'utf8')); } catch (e) {
          // 아직 쓰는 중일 수 있다: 잠시 뒤 다시 본다(1분 넘게 못 읽으면 결과에 남기고 치운다)
          try { if (Date.now() - fs.statSync(full).mtimeMs < 60000) continue; } catch { continue; }
          req = { request_id: f.replace(/\.json$/, ''), items: [] };
        }
        const id = clean(req.request_id) || f.replace(/\.json$/, '');
        let result;
        try { result = apply ? await apply(req) : applyRequest(store, req, undefined, { save }); } catch (e) {
          if (e && e.retry) { log('inbox later', e); break; }   // 본점이 꺼져 있음: 파일을 두고 나중에
          result = { request_id: id, ok: false, created: [], skipped: [], errors: [String(e && e.message || e)] };
        }
        result = result || { request_id: id, ok: false, created: [], skipped: [], errors: ['결과 없음'] };
        result.created = result.created || []; result.skipped = result.skipped || [];
        if (changedEntities(result).length) { changedEntities(result).forEach((e) => changed.add(e)); if (!apply) store.flush(); }   // 결과를 알리기 전에 디스크에 먼저 저장
        try { writeResult(/^[A-Za-z0-9_.-]{1,80}$/.test(id) ? id : 'request', result); } catch (e) { log('inbox result', e); }
        try { fs.unlinkSync(full); } catch (e) { log('inbox remove', e); }
      }
    } catch (e) { log('inbox', e); }
    busy = false;
    if (changed.size) { try { onChanged && onChanged([...changed]); } catch { /* 무시 */ } }
    if (again) { again = false; setTimeout(run, 200); }
  }

  function start() {
    run();
    try { watcher = fs.watch(dir, () => { clearTimeout(timer); timer = setTimeout(run, 250); }); } catch (e) { log('inbox watch', e); }
    // 감시가 놓치는 경우를 대비해 가끔 한 번씩 본다
    const poll = setInterval(run, 15000);
    return () => { clearInterval(poll); clearTimeout(timer); try { watcher && watcher.close(); } catch { /* 무시 */ } };
  }

  return { start, run };
}

module.exports = { applyRequest, createInbox, changedEntities, calendarToday, cleanFitments };
