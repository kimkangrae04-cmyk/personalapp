// 데이터 가져오기 · 백업
// - 가져오기: 예전 Base44 거래 관리자의 "전체 내보내기" 파일(또는 이 프로그램의 백업 파일)을 읽어 저장소를 통째로 바꾼다.
//   파일 안의 사진은 PC 폴더에 저장하고, 기록 속 사진 주소를 PC 사진 주소(tmfile://)로 바꾼다.
//   파일에 사진이 없고 주소만 있으면 인터넷에서 내려받아 본다(예전 서버가 살아 있을 때만 된다).
// - 백업: 지금 저장소 + 사진 전체를 같은 형식의 파일 하나로 쓴다.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FILE_SCHEME = 'tmfile://local/';
// Garage Flow 연동 · 회원 관리용 표는 가져오지 않는다(로컬 프로그램에서는 쓰지 않음)
const SKIP = new Set(['GFPartLink', 'GFSyncSetting', 'GFVendorMap', 'InviteLog', 'User', 'PartExport']);
// 예전 기록에 남아 있는 Garage Flow 연동 칸은 지운다
const GF_FIELDS = ['gf_purchase_id', 'gf_part_id', 'gf_synced_at', 'gf_sync_error', 'gf_vendor_id'];

const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'image/svg+xml': '.svg', 'image/bmp': '.bmp' };

function fileNameFor(url, mime) {
  const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 16);
  const fromUrl = (String(url).split('?')[0].match(/\.(png|jpe?g|webp|gif|svg|bmp)$/i) || [])[0];
  return hash + (fromUrl ? fromUrl.toLowerCase().replace('.jpeg', '.jpg') : EXT[mime] || '.bin');
}

function decodeDataUrl(dataUrl) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl || '');
  if (!m) return null;
  return { mime: m[1] || 'application/octet-stream', bytes: m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3])) };
}

function rewrite(value, map) {
  if (typeof value === 'string') return map.has(value) ? map.get(value) : value;
  if (Array.isArray(value)) return value.map((v) => rewrite(v, map));
  if (value && typeof value === 'object') { const o = {}; for (const [k, v] of Object.entries(value)) o[k] = rewrite(v, map); return o; }
  return value;
}

/**
 * data: 내보내기 파일 내용(객체) · store · filesDir · fetchFn(url) → { mime, bytes } (없으면 내려받기 안 함)
 * onProgress(text)
 * 반환: { counts, images: { saved, downloaded, failed }, settings }
 */
async function importData(data, { store, filesDir, fetchFn, onProgress = () => {} }) {
  if (!data || data.format !== 'trade-manager-export' || !data.entities) throw new Error('거래 관리자 내보내기(백업) 파일이 아닙니다.');
  fs.mkdirSync(filesDir, { recursive: true });
  const urlMap = new Map();
  const images = { saved: 0, downloaded: 0, failed: 0, failedUrls: [] };

  // 1) 파일 안에 들어 있는 사진
  const files = data.files || {};
  for (const [url, dataUrl] of Object.entries(files)) {
    const d = decodeDataUrl(dataUrl);
    if (!d) continue;
    const name = fileNameFor(url, d.mime);
    fs.writeFileSync(path.join(filesDir, name), d.bytes);
    urlMap.set(url, FILE_SCHEME + name);
    images.saved += 1;
  }
  // 2) 주소만 있는 사진은 내려받아 본다
  const missing = (data.file_urls || []).filter((u) => !urlMap.has(u) && /^https?:\/\//.test(u));
  for (let i = 0; i < missing.length; i += 1) {
    const url = missing[i];
    onProgress(`사진 내려받는 중… ${i + 1} / ${missing.length}`);
    try {
      if (!fetchFn) throw new Error('no fetch');
      const { mime, bytes } = await fetchFn(url);
      const name = fileNameFor(url, mime);
      fs.writeFileSync(path.join(filesDir, name), bytes);
      urlMap.set(url, FILE_SCHEME + name);
      images.downloaded += 1;
    } catch { images.failed += 1; images.failedUrls.push(url); }
  }

  // 3) 기록 저장(표마다 통째로 바꾼다)
  const counts = {};
  for (const [name, rows] of Object.entries(data.entities)) {
    if (SKIP.has(name) || !Array.isArray(rows)) continue;
    onProgress(`기록 넣는 중… ${name}`);
    const clean = rows.map((r) => {
      const o = rewrite(r, urlMap);
      for (const f of GF_FIELDS) delete o[f];
      delete o.created_by_id; delete o.created_by; delete o.is_sample;
      return o;
    });
    store.replaceAll(name, clean);
    counts[name] = clean.length;
  }
  store.flush();
  return { counts, images, settings: data.settings || {} };
}

/** 백업 파일 내용 만들기(사진은 파일째 담는다) */
function buildBackup({ store, filesDir, settings = {} }) {
  const entities = store.dump();
  const files = {};
  const urls = new Set(JSON.stringify(entities).match(/tmfile:\/\/local\/[A-Za-z0-9._-]+/g) || []);
  for (const u of urls) {
    const name = u.slice(FILE_SCHEME.length);
    const p = path.join(filesDir, name);
    if (!fs.existsSync(p)) continue;
    const ext = path.extname(name).toLowerCase();
    const mime = Object.entries(EXT).find(([, e]) => e === ext)?.[0] || 'application/octet-stream';
    files[u] = `data:${mime};base64,` + fs.readFileSync(p).toString('base64');
  }
  const counts = Object.fromEntries(Object.entries(entities).map(([k, v]) => [k, v.length]));
  return { format: 'trade-manager-export', version: 1, source: 'local', exported_at: new Date().toISOString(), counts, entities, settings, files, file_urls: [...urls] };
}

module.exports = { importData, buildBackup, fileNameFor, FILE_SCHEME };
