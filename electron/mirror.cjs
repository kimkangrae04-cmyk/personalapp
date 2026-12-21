// 지점 PC의 '위젯용 복사본': 본점 데이터 중 PhotoDrop 위젯이 읽는 표를 이 PC의 data-mirror 폴더에 내려받아 둔다.
//
// 지점 PC의 data 폴더에는 본점 데이터가 없다(본점에 붙어서 쓰므로). PhotoDrop 위젯은 거래 관리자 파일을 직접 읽으므로
// 지점에서도 가격 카드·부품 후보·발주 목록이 되도록, 본점에서 바뀔 때마다 해당 표만 다시 받아 같은 모양(JSON 배열)으로 쓴다.
//  - 읽기 전용 복사본이다. 거래 관리자는 이 폴더를 읽지 않는다(진짜 데이터는 늘 본점).
//  - 폴더의 .mirror.json 에 { active, host, updated } 를 적는다. 지점 연결을 끊으면 active:false 로 바꿔
//    위젯이 오래된 복사본을 쓰지 않게 한다.
const fs = require('fs');
const path = require('path');

// PhotoDrop 위젯이 읽는 표
const MIRROR_ENTITIES = [
  'PurchaseItem', 'Vendor', 'Manufacturer', 'ManualPart', 'PartClass', 'PartCompatibility',
  'PartHazard', 'PartNickname', 'PartOem', 'PartSpec', 'PartStockNeed', 'PriceQuote', 'CautionGroup',
];

function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

// list(entity) → Promise<rows[]> : 본점에서 표 전체를 받아 오는 함수
function createMirror({ dir, list, host = () => '', entities = MIRROR_ENTITIES, log = () => {}, delay = 1200, every = 10 * 60 * 1000 }) {
  fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, '.mirror.json');
  const pending = new Set();
  let timer = null, periodic = null, busy = false, stopped = false;

  function mark(active) {
    try { writeAtomic(marker, JSON.stringify({ active, host: host(), updated: Date.now(), entities })); } catch (e) { log('mirror marker', e); }
  }

  async function pull(names) {
    let ok = 0;
    for (const name of names) {
      if (stopped) return ok;
      try {
        const rows = await list(name);
        // 목록이 아니면 받은 것이 잘못된 것: 이미 있는 복사본을 빈 것으로 덮어쓰지 않는다
        if (!Array.isArray(rows)) throw new Error(name + ': 목록이 아닌 답');
        writeAtomic(path.join(dir, name + '.json'), JSON.stringify(rows));
        ok++;
      } catch (e) { log('mirror ' + name, e); pending.add(name); }   // 본점이 꺼져 있으면 다음에 다시
    }
    if (ok) mark(true);
    return ok;
  }

  async function flush() {
    timer = null;
    if (busy) { schedule(); return; }
    const names = [...pending]; pending.clear();
    if (!names.length) return;
    busy = true;
    try { await pull(names); } finally { busy = false; }
  }

  function schedule() { if (!timer && !stopped) timer = setTimeout(flush, delay); }

  // 본점에서 어떤 표가 바뀌었다는 알림 (표 이름이 위젯과 상관없으면 무시)
  function changed(entity) {
    if (!entities.includes(entity)) return;
    pending.add(entity);
    schedule();
  }

  function refreshAll() { for (const e of entities) pending.add(e); schedule(); }

  function start() {
    stopped = false;
    refreshAll();
    periodic = setInterval(refreshAll, every);   // 알림을 놓쳤을 때를 대비해 가끔 전체
  }

  function stop() { stopped = true; clearTimeout(timer); clearInterval(periodic); timer = periodic = null; }

  // 지점이 아니게 되면: 위젯이 이 복사본을 쓰지 않게 표시만 바꾼다
  function deactivate() { stop(); try { if (fs.existsSync(marker)) mark(false); } catch { /* 무시 */ } }

  return { start, stop, changed, refreshAll, deactivate, flush, _pending: pending };
}

// 표 전체 받기: store.filter는 한 번에 최대 5000줄(기본 50줄)씩 { items, next_cursor } 로 준다 → 끝까지 이어 받는다
// fetchPage({ limit, cursor }) → Promise<{ items, next_cursor }>
async function pageAll(fetchPage, pageSize = 5000) {
  const all = [];
  let cursor = null;
  for (let guard = 0; guard < 1000; guard++) {
    const r = await fetchPage({ limit: pageSize, cursor, sort: 'created_date' });
    if (!r || !Array.isArray(r.items)) throw new Error('목록을 받지 못했습니다');
    all.push(...r.items);
    if (!r.next_cursor || !r.items.length) return all;
    cursor = r.next_cursor;
  }
  throw new Error('목록이 너무 깁니다');
}

// 지점이 아닌 PC에서 예전에 만든 복사본이 있으면 쓰지 않게 표시 (createMirror 없이)
function deactivateMirror(dir) {
  const marker = path.join(dir, '.mirror.json');
  try {
    if (!fs.existsSync(marker)) return;
    const m = JSON.parse(fs.readFileSync(marker, 'utf8'));
    if (m.active) writeAtomic(marker, JSON.stringify({ ...m, active: false, updated: Date.now() }));
  } catch { /* 무시 */ }
}

module.exports = { createMirror, deactivateMirror, pageAll, MIRROR_ENTITIES };
