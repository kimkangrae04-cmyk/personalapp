// 회사 엑셀 양식(정비서·정기 재고 점검). 코드(공개 저장소)에는 넣지 않고 이 PC의 templates 폴더에만 둔다.
const path = require('path');
const fs = require('fs');
const { unzipSync } = require('fflate');

const KINDS = {
  A: { file: '정비서_양식.xlsx', label: '정비서 양식', use: '정비서 · 재고 조사' },
  B: { file: '정기재고점검_양식.xlsx', label: '정기 재고 점검 양식', use: '정기 재고 점검' },
};

function createTemplates(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = (key) => {
    if (!KINDS[key]) throw new Error('알 수 없는 양식: ' + key);
    return path.join(dir, KINDS[key].file);
  };
  const read = (key) => {
    try { return new Uint8Array(fs.readFileSync(fileOf(key))); } catch { return null; }
  };
  const check = (bytes) => {
    let files;
    try { files = unzipSync(new Uint8Array(bytes)); } catch { throw new Error('엑셀(.xlsx) 파일이 아닙니다.'); }
    if (!files['xl/worksheets/sheet1.xml'] || !files['xl/workbook.xml']) throw new Error('엑셀 양식 파일이 아닙니다(첫 시트를 찾지 못함).');
  };
  const save = (key, bytes) => {
    check(bytes);
    fs.writeFileSync(fileOf(key), Buffer.from(bytes));
  };
  const remove = (key) => fs.rmSync(fileOf(key), { force: true });
  const info = () => Object.fromEntries(Object.entries(KINDS).map(([key, k]) => {
    let st = null;
    try { st = fs.statSync(fileOf(key)); } catch { /* 없음 */ }
    return [key, { ...k, exists: !!st, updated: st ? st.mtime.toISOString() : null }];
  }));
  // 백업 파일에 같이 담고, 가져올 때 되살린다
  const toBackup = () => Object.fromEntries(Object.keys(KINDS).map((key) => [key, read(key)]).filter(([, b]) => b).map(([key, b]) => [key, Buffer.from(b).toString('base64')]));
  const restore = (obj) => {
    let n = 0;
    for (const [key, b64] of Object.entries(obj || {})) {
      if (!KINDS[key] || typeof b64 !== 'string') continue;
      try { save(key, Buffer.from(b64, 'base64')); n += 1; } catch { /* 깨진 양식은 건너뜀 */ }
    }
    return n;
  };
  return { read, save, remove, info, toBackup, restore, KINDS };
}

module.exports = { createTemplates, KINDS };
