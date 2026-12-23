import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';

export const PART_IMAGES_QUERY = ['part-images'];
const MAX_EDGE = 1280;
const MAX_BYTES = 20 * 1024 * 1024;

function loadBitmap(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('사진을 읽지 못했습니다. 다른 파일로 시도해 주세요.')); };
    img.src = url;
  });
}

// 휴대폰 원본 사진은 수 MB라 목록이 무거워지므로, 긴 변 1280px JPEG로 줄여서 올립니다.
async function shrink(file) {
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
  try {
    const img = await loadBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    if (scale === 1 && file.size < 600 * 1024) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) return file;
    const name = String(file.name || 'part').replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export async function uploadPartPhoto(file) {
  if (!file) throw new Error('사진을 선택해 주세요.');
  if (!String(file.type || '').startsWith('image/')) throw new Error('사진(이미지) 파일만 첨부할 수 있습니다.');
  if (file.size > MAX_BYTES) throw new Error('20MB 이하 사진만 첨부할 수 있습니다.');
  const ready = await shrink(file);
  const res = await base44.integrations.Core.UploadFile({ file: ready });
  const url = res?.file_url || res?.data?.file_url;
  if (!url) throw new Error('사진을 올리지 못했습니다. 다시 시도해 주세요.');
  return url;
}

export const PART_PHOTO_LIST_QUERY = ['part-photo-list'];

async function loadImageRows() {
  const rows = [];
  const seen = new Set();
  let cursor;
  for (;;) {
    const page = await base44.entities.PartImage.filter({}, { sort: '-created_date', limit: 500, ...(cursor ? { cursor } : {}) });
    rows.push(...(page?.items || []));
    if (!page?.has_more || !page.next_cursor || seen.has(page.next_cursor)) break;
    cursor = page.next_cursor;
    seen.add(cursor);
  }
  return rows;
}

/** part_key → 대표 사진 URL (가장 최근에 등록한 사진. 매뉴얼 등에서 따로 올린 추가 사진(extra)은 대표가 되지 않는다) */
export async function loadPartImages() {
  const rows = await loadImageRows();
  const map = new Map();
  for (const row of rows) if (row.part_key && row.file_url && !row.extra && !map.has(row.part_key)) map.set(row.part_key, row.file_url);
  return map;
}

/** part_key → 그 부품의 모든 사진 [{ url, extra }] (최근 순, 같은 사진은 한 번) */
export async function loadPartPhotoLists() {
  const rows = await loadImageRows();
  const map = new Map();
  for (const row of rows) {
    if (!row.part_key || !row.file_url) continue;
    const list = map.get(row.part_key) || [];
    if (!list.some((p) => p.url === row.file_url)) list.push({ url: row.file_url, extra: Boolean(row.extra) });
    map.set(row.part_key, list);
  }
  return map;
}

export function invalidatePartImages() {
  queryClientInstance.invalidateQueries({ queryKey: PART_IMAGES_QUERY });
  queryClientInstance.invalidateQueries({ queryKey: PART_PHOTO_LIST_QUERY });
}

/** 대표 사진은 바꾸지 않고 사진 목록에만 더한다(매뉴얼에서 올린 사진). */
export async function addExtraPartImage(partKey, fileUrl) {
  await base44.entities.PartImage.create({ part_key: partKey, file_url: fileUrl, extra: true });
  invalidatePartImages();
}

/** 추가 사진을 대표로 정한다. 지금 대표 사진은 사라지지 않고 추가 사진으로 남는다. */
export async function promotePartImage(partKey, fileUrl, cover) {
  if (cover && cover !== fileUrl) {
    const page = await base44.entities.PartImage.filter({ part_key: partKey }, { limit: 500 });
    if (!(page?.items || []).some((r) => r.extra && r.file_url === cover)) await base44.entities.PartImage.create({ part_key: partKey, file_url: cover, extra: true });
  }
  await setPartImage(partKey, fileUrl);
}

/** 추가 사진 하나를 목록에서 뺀다(대표 사진은 그대로). */
export async function removeExtraPartImage(partKey, fileUrl) {
  const page = await base44.entities.PartImage.filter({ part_key: partKey }, { limit: 500 });
  for (const row of (page?.items || []).filter((r) => r.extra && r.file_url === fileUrl)) await base44.entities.PartImage.delete(row.id);
  invalidatePartImages();
}

export async function attachPartImages(entries) {
  const latest = new Map();
  for (const { part_key, file_url } of entries || []) if (part_key && file_url) latest.set(part_key, file_url);
  if (!latest.size) return 0;
  await base44.entities.PartImage.bulkCreate([...latest].map(([part_key, file_url]) => ({ part_key, file_url })));
  invalidatePartImages();
  return latest.size;
}

export async function setPartImage(partKey, fileUrl) {
  await base44.entities.PartImage.create({ part_key: partKey, file_url: fileUrl });
  invalidatePartImages();
}

export async function removePartImage(partKey) {
  const page = await base44.entities.PartImage.filter({ part_key: partKey }, { limit: 500 });
  // 대표 사진(과 그 이전 대표 사진)만 지운다. 매뉴얼 등에서 올린 추가 사진은 남긴다.
  const rows = (page?.items || []).filter((row) => !row.extra);
  for (const row of rows) await base44.entities.PartImage.delete(row.id);
  invalidatePartImages();
}
