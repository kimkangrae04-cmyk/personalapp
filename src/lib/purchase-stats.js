// 매입 통계: 기간(월·분기·직접 지정) 계산과 거래처별 합계. 화면과 떨어진 순수 함수라 시험하기 쉽다.

const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1~12

function parse(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
const fmt = (dt) => dt.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return fmt(d); };
export const daysBetween = (from, to) => Math.round((parse(to) - parse(from)) / 86400000) + 1;

/** 월 기간. m: 1~12 (넘치면 해를 넘긴다) */
export function monthPeriod(y, m) {
  const t = new Date(Date.UTC(y, m - 1, 1));
  const Y = t.getUTCFullYear(), M = t.getUTCMonth() + 1;
  return { kind: 'month', y: Y, m: M, from: ymd(Y, M, 1), to: ymd(Y, M, lastDay(Y, M)), label: `${Y}년 ${M}월`, short: `${M}월` };
}

/** 분기 기간. q: 1~4 (넘치면 해를 넘긴다) */
export function quarterPeriod(y, q) {
  const i = (y * 4 + (q - 1));
  const Y = Math.floor(i / 4), Q = (i % 4) + 1;
  const m1 = (Q - 1) * 3 + 1, m3 = m1 + 2;
  return { kind: 'quarter', y: Y, q: Q, from: ymd(Y, m1, 1), to: ymd(Y, m3, lastDay(Y, m3)), label: `${Y}년 ${Q}분기`, short: `${Q}분기`, months: `${m1}~${m3}월` };
}

/** 직접 지정 기간 */
export function customPeriod(from, to) {
  const [a, b] = from <= to ? [from, to] : [to, from];
  return { kind: 'custom', from: a, to: b, label: `${a.replaceAll('-', '.')} ~ ${b.replaceAll('-', '.')}`, short: '이 기간' };
}

/** 하나 앞 기간(비교용): 지난달, 지난 분기, 직접 지정은 바로 앞 같은 길이 */
export function previousPeriod(p) {
  if (p.kind === 'month') return { ...monthPeriod(p.y, p.m - 1), compare: '지난달' };
  if (p.kind === 'quarter') return { ...quarterPeriod(p.y, p.q - 1), compare: '지난 분기' };
  const n = daysBetween(p.from, p.to);
  return { ...customPeriod(addDays(p.from, -n), addDays(p.from, -1)), compare: '앞 같은 기간' };
}

/** 오늘이 든 달·분기 */
export function currentMonth(today) { const [y, m] = today.split('-').map(Number); return monthPeriod(y, m); }
export function currentQuarter(today) { const [y, m] = today.split('-').map(Number); return quarterPeriod(y, Math.floor((m - 1) / 3) + 1); }

export const UNKNOWN_VENDOR = '거래처 미정';

/**
 * 기간 안 품목을 거래처별로 묶는다. amountOf(item): 금액(VAT 설정 반영).
 * 반환: { total, lines, vendors: [{ vendor, amount, lines, qty, share, items }] 금액 큰 순 }
 */
export function summarize(items, period, amountOf) {
  const map = new Map();
  let total = 0, lines = 0;
  for (const it of items) {
    const d = it.purchase_date;
    if (!d || d < period.from || d > period.to) continue;
    const vendor = String(it.vendor_name || '').trim() || UNKNOWN_VENDOR;
    const amount = amountOf(it);
    if (!map.has(vendor)) map.set(vendor, { vendor, amount: 0, lines: 0, qty: 0, items: [] });
    const g = map.get(vendor);
    g.amount += amount; g.lines += 1; g.qty += Number(it.quantity) || 0; g.items.push(it);
    total += amount; lines += 1;
  }
  const vendors = [...map.values()]
    .map((g) => ({ ...g, share: total ? g.amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount || a.vendor.localeCompare(b.vendor, 'ko'));
  return { total, lines, vendors };
}

/** 막대가 너무 많으면 뒤쪽을 '기타 N곳' 하나로 접는다 */
export function foldOthers(vendors, max) {
  if (vendors.length <= max) return vendors;
  const head = vendors.slice(0, max - 1), rest = vendors.slice(max - 1);
  const other = rest.reduce((o, v) => ({ ...o, amount: o.amount + v.amount, lines: o.lines + v.lines, qty: o.qty + v.qty, share: o.share + v.share }),
    { vendor: `기타 ${rest.length}곳`, amount: 0, lines: 0, qty: 0, share: 0, items: [], other: rest.map((v) => v.vendor) });
  return [...head, other];
}

/** 증감률(%) — 앞 기간이 0이면 null */
export const changeRate = (now, before) => (before > 0 ? ((now - before) / before) * 100 : null);

/** 짧은 금액: 1억 2,300만 / 312만 / 8,500 */
export function compactWon(n) {
  const v = Math.round(Number(n) || 0), a = Math.abs(v), sign = v < 0 ? '-' : '';
  if (a >= 1e8) { const eok = Math.floor(a / 1e8), man = Math.round((a % 1e8) / 1e4); return `${sign}${eok}억${man ? ` ${man.toLocaleString('ko-KR')}만` : ''}`; }
  if (a >= 1e4) { const man = a / 1e4; return `${sign}${man >= 100 ? Math.round(man).toLocaleString('ko-KR') : (Math.round(man * 10) / 10).toLocaleString('ko-KR')}만`; }
  return sign + a.toLocaleString('ko-KR');
}

/** 축 눈금: 0부터 보기 좋은 간격으로 4칸 */
export function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0];
  const raw = max / count, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  return ticks;
}
