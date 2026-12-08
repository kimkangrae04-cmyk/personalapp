// 빠른 매입 위젯 전용 거래처 번호. 위젯에서는 거래처를 이름 대신 번호로 넣는다.
// 번호는 거래처 기록(Vendor)의 widget_no 칸에 둔다(본 창 화면은 이 칸을 쓰지 않는다).
// 번호가 없는 거래처는 자주 매입한 순서대로 다음 번호를 붙이고, 한 번 붙은 번호는 그대로 둔다.
import { base44 } from '@/api/base44Client';
import { listVendors, UNDECIDED_VENDOR } from '@/lib/purchases';

export const UNDECIDED_NO = 0; // 0번 = 미정(미래 날짜 매입 예정에만)
export const MAX_NO = 999;

const validNo = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_NO;

/** [{ id, name, no }] 번호 순. 번호가 없는 거래처에는 번호를 붙여 저장한다. */
export async function loadNumberedVendors() {
  const vendors = (await listVendors()).filter((v) => String(v.name || '').trim() && v.name.trim() !== UNDECIDED_VENDOR);
  const missing = vendors.filter((v) => !validNo(Number(v.widget_no)) || isDuplicate(vendors, v));
  const used = new Set(vendors.filter((v) => !missing.includes(v)).map((v) => Number(v.widget_no)));
  if (missing.length) {
    // 자주 매입한 거래처가 작은 번호를 받는다
    let counts = new Map();
    try {
      const res = await base44.entities.PurchaseItem.aggregate({ groupBy: 'vendor_name' });
      counts = new Map((res.rows || []).map((r) => [r.vendor_name, r.count]));
    } catch { /* 건수를 못 세면 이름 순 */ }
    missing.sort((a, b) => (counts.get(b.name) || 0) - (counts.get(a.name) || 0) || a.name.localeCompare(b.name, 'ko'));
    let next = 1;
    for (const v of missing) {
      while (used.has(next)) next++;
      if (next > MAX_NO) break;
      used.add(next);
      v.widget_no = next;
      await base44.entities.Vendor.update(v.id, { widget_no: next });
    }
  }
  return vendors.filter((v) => validNo(Number(v.widget_no)))
    .map((v) => ({ id: v.id, name: v.name.trim(), no: Number(v.widget_no) }))
    .sort((a, b) => a.no - b.no);
}

// 같은 번호를 둘 이상이 갖고 있으면(예전 백업을 합친 경우 등) 먼저 만든 거래처만 그 번호를 쓴다
function isDuplicate(vendors, v) {
  const n = Number(v.widget_no);
  if (!validNo(n)) return false;
  const first = vendors.filter((x) => Number(x.widget_no) === n).sort((a, b) => String(a.created_date || '').localeCompare(String(b.created_date || '')) || String(a.id).localeCompare(String(b.id)))[0];
  return first.id !== v.id;
}

/** 번호를 바꾼다. 다른 거래처가 그 번호를 쓰고 있으면 서로 맞바꾼다. */
export async function setVendorNumber(list, vendor, no) {
  const n = Number(no);
  if (!validNo(n)) throw new Error(`번호는 1부터 ${MAX_NO}까지 쓸 수 있습니다.`);
  if (n === vendor.no) return;
  const other = list.find((v) => v.no === n && v.id !== vendor.id);
  if (other) await base44.entities.Vendor.update(other.id, { widget_no: vendor.no });
  await base44.entities.Vendor.update(vendor.id, { widget_no: n });
}

/** 새 거래처를 다음 번호로 추가한다. 같은 이름이 있으면 그 거래처를 돌려준다. */
export async function addNumberedVendor(list, name) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('거래처 이름을 적어 주세요.');
  if (clean === UNDECIDED_VENDOR) throw new Error("'미정'은 0번으로 이미 있습니다.");
  const same = list.find((v) => v.name.toLocaleLowerCase() === clean.toLocaleLowerCase());
  if (same) return same;
  const used = new Set(list.map((v) => v.no));
  let next = 1;
  while (used.has(next)) next++;
  if (next > MAX_NO) throw new Error('더 붙일 번호가 없습니다.');
  const row = await base44.entities.Vendor.create({ name: clean, widget_no: next });
  return { id: row.id, name: clean, no: next };
}

/** 위젯 입력 칸의 숫자 → 거래처 이름('' = 못 찾음) */
export function vendorForNo(list, text) {
  const t = String(text ?? '').trim();
  if (!/^\d+$/.test(t)) return '';
  const n = Number(t);
  if (n === UNDECIDED_NO) return UNDECIDED_VENDOR;
  return list.find((v) => v.no === n)?.name || '';
}

/** 거래처 이름 → 번호 문자열(노트 고칠 때) */
export function noForVendor(list, name) {
  const clean = String(name || '').trim();
  if (!clean) return '';
  if (clean === UNDECIDED_VENDOR) return String(UNDECIDED_NO);
  const v = list.find((x) => x.name === clean);
  return v ? String(v.no) : '';
}
