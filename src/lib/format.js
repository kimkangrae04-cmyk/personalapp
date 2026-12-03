const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

export function parseDateStr(s) {
  const [y, m, d] = String(s || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function weekdayKo(s) {
  const dt = parseDateStr(s);
  return dt ? WEEK[dt.getDay()] : '';
}

export function formatDateKo(s) {
  const dt = parseDateStr(s);
  if (!dt) return s || '';
  return `${dt.getFullYear()}년 ${dt.getMonth() + 1}월 ${dt.getDate()}일`;
}

export function formatDayKo(s) {
  const dt = parseDateStr(s);
  if (!dt) return s || '';
  return `${dt.getMonth() + 1}/${dt.getDate()} (${WEEK[dt.getDay()]})`;
}

export function monthKey(s) {
  return String(s || '').slice(0, 7);
}

export function formatMonthKo(key) {
  const [y, m] = String(key || '').split('-');
  if (!y || !m) return key || '';
  return `${y}년 ${Number(m)}월`;
}

export const won = (n) => `₩${Math.round(Number(n) || 0).toLocaleString('ko-KR')}`;

export const num = (n) => (Number(n) || 0).toLocaleString('ko-KR');

export const lineAmount = (item) => (Number(item?.quantity) || 0) * (Number(item?.unit_price) || 0);
// Server permission errors arrive in English ("Permission denied for update operation on X entity").
// Turn them into a sentence that says why and what to do.
export function friendlyError(err) {
  const raw = String(err?.response?.data?.error || err?.data?.message || err?.message || '');
  const m = raw.match(/Permission denied for (\w+) operation/i);
  if (m) {
    const verb = { update: '수정', delete: '삭제', create: '등록', read: '조회' }[m[1].toLowerCase()] || '변경';
    return `이 기록은 다른 계정이 등록해서 ${verb}할 수 없습니다. 작업장 관리자에게 관리자 권한을 요청하거나, 관리자라면 설정 → 작업장 멤버에서 권한을 확인하세요.`;
  }
  return raw;
}
