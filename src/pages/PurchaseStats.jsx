// 첫 화면: 매입 통계. 거래처별 매입액을 막대로 키 재기(큰 순)하고, 월·분기·직접 지정 기간을 고른다.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, BarChart3, ChevronLeft, ChevronRight, ExternalLink, Loader2, Minus, Table2, X } from 'lucide-react';
import { loadAll } from '@/lib/catalog';
import { calendarToday, isPlanned } from '@/lib/purchase-status';
import { useVat } from '@/hooks/use-vat';
import { num, won } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  changeRate, compactWon, currentMonth, currentQuarter, customPeriod, foldOthers, monthPeriod, niceTicks,
  previousPeriod, quarterPeriod, summarize, UNKNOWN_VENDOR,
} from '@/lib/purchase-stats';

const BAR = '#13406E', BAR_HOVER = '#0B2E52', BAR_DIM = '#C9D6E4';
const MAX_BARS = 16;
const PREF = 'purchase-stats-view-v1';

const readPref = () => { try { return JSON.parse(localStorage.getItem(PREF) || '{}'); } catch { return {}; } };
const savePref = (v) => { try { localStorage.setItem(PREF, JSON.stringify(v)); } catch { /* 저장 못 해도 괜찮다 */ } };
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export default function PurchaseStats() {
  const today = calendarToday();
  const vat = useVat();
  const pref = useMemo(readPref, []);
  const [mode, setMode] = useState(pref.mode || 'month');
  const [month, setMonth] = useState(() => currentMonth(today));
  const [quarter, setQuarter] = useState(() => currentQuarter(today));
  const [range, setRange] = useState(() => pref.from && pref.to ? { from: pref.from, to: pref.to } : { from: addDays(today, -29), to: today });
  const [withPlanned, setWithPlanned] = useState(Boolean(pref.withPlanned));
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [hover, setHover] = useState(null);
  const [picked, setPicked] = useState(null);

  const period = mode === 'month' ? month : mode === 'quarter' ? quarter : customPeriod(range.from, range.to);
  const prev = previousPeriod(period);

  useEffect(() => { savePref({ mode, from: range.from, to: range.to, withPlanned }); }, [mode, range, withPlanned]);

  // 이번 기간과 비교할 앞 기간을 한 번에 불러온다
  useEffect(() => {
    let alive = true;
    setItems(null); setError('');
    loadAll('PurchaseItem', { purchase_date: { $gte: prev.from, $lte: period.to } }, 'purchase_date')
      .then((rows) => { if (alive) setItems(rows); })
      .catch((err) => { if (alive) setError(err?.message || '매입 기록을 불러오지 못했습니다.'); });
    return () => { alive = false; };
  }, [prev.from, period.to]);

  const amountOf = vat.lineAmount;
  const counted = useMemo(() => (items || []).filter((it) => withPlanned || !isPlanned(it)), [items, withPlanned]);
  const now = useMemo(() => summarize(counted, period, amountOf), [counted, period.from, period.to, amountOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const before = useMemo(() => summarize(counted, prev, amountOf), [counted, prev.from, prev.to, amountOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const beforeBy = useMemo(() => new Map(before.vendors.map((v) => [v.vendor, v.amount])), [before]);
  const plannedCount = useMemo(() => (items || []).filter((it) => isPlanned(it) && it.purchase_date >= period.from && it.purchase_date <= period.to).length, [items, period.from, period.to]);
  const bars = useMemo(() => foldOthers(now.vendors, MAX_BARS), [now]);
  useEffect(() => { setPicked(null); setHover(null); }, [period.from, period.to]);

  const step = (n) => mode === 'month' ? setMonth(monthPeriod(month.y, month.m + n)) : setQuarter(quarterPeriod(quarter.y, quarter.q + n));
  const isCurrent = mode === 'month' ? month.from === currentMonth(today).from : mode === 'quarter' ? quarter.from === currentQuarter(today).from : false;
  const presets = [
    ['최근 30일', addDays(today, -29), today],
    ['최근 3개월', monthPeriod(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2).from, today],
    ['올해', today.slice(0, 4) + '-01-01', today],
    ['작년', `${Number(today.slice(0, 4)) - 1}-01-01`, `${Number(today.slice(0, 4)) - 1}-12-31`],
  ];

  const top = now.vendors[0];
  const totalChange = changeRate(now.total, before.total);
  const pickedRow = picked ? now.vendors.find((v) => v.vendor === picked) : null;

  return <div className="space-y-5">
    {/* 제목 · 기간 종류 */}
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-[22px] font-bold tracking-[-0.02em]"><BarChart3 className="h-5 w-5 text-[#13406E]" />매입 통계</h1>
        <p className="mt-1 text-[13px] text-[#6B7684]">거래처별로 얼마나 매입했는지 기간을 골라 비교합니다. 금액은 {vat.label} 기준.</p>
      </div>
      <div role="tablist" aria-label="기간 종류" className="flex rounded-full border border-[#E3E8EF] bg-white p-0.5 shadow-sm">
        {[['month', '월별'], ['quarter', '분기별'], ['custom', '직접 지정']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
          className={cn('rounded-full px-4 py-1.5 text-[13px] font-medium transition', mode === k ? 'bg-[#13406E] text-white shadow-sm' : 'text-[#5C6672] hover:text-[#16202A]')}>{l}</button>)}
      </div>
    </div>

    {/* 기간 고르기 (필터는 한 줄) */}
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E6E8EC] bg-white px-4 py-3">
      {mode !== 'custom' ? <>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="앞 기간" onClick={() => step(-1)} className="rounded-lg p-1.5 text-[#5C6672] hover:bg-[#F3F5F8]"><ChevronLeft className="h-5 w-5" /></button>
          <span className="min-w-[132px] text-center text-[16px] font-semibold tabular-nums">{period.label}</span>
          <button type="button" aria-label="다음 기간" onClick={() => step(1)} className="rounded-lg p-1.5 text-[#5C6672] hover:bg-[#F3F5F8]"><ChevronRight className="h-5 w-5" /></button>
        </div>
        {period.months && <span className="text-[12.5px] text-[#8A93A0]">{period.months}</span>}
        {!isCurrent && <button type="button" onClick={() => mode === 'month' ? setMonth(currentMonth(today)) : setQuarter(currentQuarter(today))} className="rounded-full border border-[#DCE4EE] px-3 py-1 text-[12px] font-medium text-[#13406E] hover:bg-[#EEF3F9]">{mode === 'month' ? '이번 달' : '이번 분기'}</button>}
      </> : <>
        <div className="flex items-center gap-2 text-[13px]">
          <input type="date" aria-label="시작일" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} className="h-9 rounded-lg border border-[#DDE1E7] px-2.5 tabular-nums outline-none focus:border-[#13406E]" />
          <span className="text-[#8A93A0]">~</span>
          <input type="date" aria-label="끝일" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} className="h-9 rounded-lg border border-[#DDE1E7] px-2.5 tabular-nums outline-none focus:border-[#13406E]" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {presets.map(([l, f, t]) => <button key={l} type="button" onClick={() => setRange({ from: f, to: t })}
            className={cn('rounded-full border px-3 py-1 text-[12px] font-medium transition', range.from === f && range.to === t ? 'border-[#13406E] bg-[#EEF3F9] text-[#13406E]' : 'border-[#E3E6EB] text-[#5C6672] hover:border-[#13406E] hover:text-[#13406E]')}>{l}</button>)}
        </div>
      </>}
      <label className="ml-auto flex items-center gap-2 text-[12.5px] text-[#5C6672]">
        <input type="checkbox" checked={withPlanned} onChange={(e) => setWithPlanned(e.target.checked)} className="h-4 w-4 accent-[#13406E]" />
        매입 예정 포함{plannedCount > 0 && <span className="rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900">{plannedCount}건</span>}
      </label>
    </div>

    {error && <p role="alert" className="rounded-xl border border-[#F3D2CE] bg-[#FDF3F2] px-4 py-3 text-[13px] text-[#B23B2E]">{error}</p>}
    {!items && !error && <div className="flex h-64 items-center justify-center rounded-2xl border bg-white"><Loader2 className="h-6 w-6 animate-spin text-[#13406E]" /></div>}

    {items && <>
      {/* 숫자 요약 */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="총 매입액" value={won(now.total)} sub={<Change rate={totalChange} label={prev.compare} before={before.total} />} strong />
        <Tile label="거래한 거래처" value={`${num(now.vendors.length)}곳`} sub={<span>{prev.compare} {num(before.vendors.length)}곳</span>} />
        <Tile label="매입 품목" value={`${num(now.lines)}줄`} sub={<span>{prev.compare} {num(before.lines)}줄</span>} />
        <Tile label="가장 많이 산 거래처" value={top ? top.vendor : '-'} sub={top ? <span>{won(top.amount)} · {Math.round(top.share * 100)}%</span> : <span>기록 없음</span>} />
      </div>

      {/* 거래처별 키 재기 */}
      <section className="rounded-2xl border border-[#E6E8EC] bg-white p-5">
        <div className="mb-4 flex flex-wrap items-baseline gap-2">
          <h2 className="text-[15px] font-semibold">거래처별 매입액</h2>
          <span className="text-[12.5px] text-[#8A93A0]">{period.label} · 큰 순 · 막대를 누르면 그 거래처 품목을 봅니다</span>
        </div>
        {now.vendors.length === 0
          ? <p className="py-16 text-center text-[13.5px] text-[#8A93A0]">이 기간에 매입 기록이 없습니다.</p>
          : <BarRace bars={bars} total={now.total} beforeBy={beforeBy} compare={prev.compare} hover={hover} setHover={setHover} picked={picked}
            onPick={(v) => !v.other && setPicked((p) => (p === v.vendor ? null : v.vendor))} />}
      </section>

      {pickedRow && <VendorDetail row={pickedRow} period={period} amountOf={amountOf} before={beforeBy.get(pickedRow.vendor) || 0} compare={prev.compare} onClose={() => setPicked(null)} />}

      {/* 표로 보기 */}
      {now.vendors.length > 0 && <section className="overflow-hidden rounded-2xl border border-[#E6E8EC] bg-white">
        <div className="flex items-center gap-2 border-b border-[#EEF0F3] px-5 py-3"><Table2 className="h-4 w-4 text-[#13406E]" /><h2 className="text-[14px] font-semibold">순위표</h2><span className="text-[12px] text-[#8A93A0]">{now.vendors.length}곳</span></div>
        <table className="w-full text-[13px]">
          <thead className="bg-[#FAFBFC] text-[12px] text-[#6B7684]"><tr>
            <th className="w-14 whitespace-nowrap px-4 py-2.5 text-left font-medium">순위</th><th className="px-2 py-2.5 text-left font-medium">거래처</th>
            <th className="px-2 py-2.5 text-right font-medium">매입액</th><th className="w-[22%] px-4 py-2.5 text-left font-medium">비중</th>
            <th className="px-2 py-2.5 text-right font-medium">품목</th><th className="whitespace-nowrap px-4 py-2.5 text-right font-medium">{prev.compare} 대비</th>
          </tr></thead>
          <tbody>{now.vendors.map((v, i) => <tr key={v.vendor} onClick={() => setPicked((p) => (p === v.vendor ? null : v.vendor))}
            className={cn('cursor-pointer border-t border-[#F0F2F5] transition-colors hover:bg-[#F8FAFC]', picked === v.vendor && 'bg-[#F2F6FB]')}>
            <td className="px-4 py-2.5 tabular-nums text-[#8A93A0]">{i + 1}</td>
            <td className={cn('px-2 py-2.5 font-medium', v.vendor === UNKNOWN_VENDOR && 'text-[#8A93A0]')}>{v.vendor}</td>
            <td className="px-2 py-2.5 text-right font-semibold tabular-nums">{won(v.amount)}</td>
            <td className="px-4 py-2.5"><div className="flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EEF1F4]"><div className="h-full rounded-full" style={{ width: `${(v.amount / now.vendors[0].amount) * 100}%`, background: BAR }} /></div><span className="w-10 text-right tabular-nums text-[#5C6672]">{Math.round(v.share * 100)}%</span></div></td>
            <td className="px-2 py-2.5 text-right tabular-nums text-[#5C6672]">{num(v.lines)}</td>
            <td className="px-4 py-2.5 text-right"><Change rate={changeRate(v.amount, beforeBy.get(v.vendor) || 0)} before={beforeBy.get(v.vendor) || 0} compact /></td>
          </tr>)}</tbody>
          <tfoot><tr className="border-t border-[#E6E8EC] bg-[#FAFBFC] font-semibold"><td className="px-4 py-2.5" /><td className="px-2 py-2.5">합계</td><td className="px-2 py-2.5 text-right tabular-nums">{won(now.total)}</td><td className="px-4 py-2.5 text-[#5C6672]">100%</td><td className="px-2 py-2.5 text-right tabular-nums">{num(now.lines)}</td><td className="px-4 py-2.5 text-right"><Change rate={totalChange} before={before.total} compact /></td></tr></tfoot>
        </table>
        <p className="border-t border-[#F0F2F5] px-5 py-2.5 text-[11.5px] text-[#8A93A0]">매입 확인한 품목 기준{withPlanned ? '(매입 예정 포함)' : ''}. 반품은 빼지 않았습니다. 수량 × 단가{vat.enabled ? ` × (1 + ${vat.rate}%)` : ''}.</p>
      </section>}
    </>}
  </div>;
}

function Tile({ label, value, sub, strong }) {
  return <div className={cn('rounded-2xl border px-4 py-3.5', strong ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#E6E8EC] bg-white')}>
    <p className={cn('text-[12px] font-medium', strong ? 'text-white/75' : 'text-[#6B7684]')}>{label}</p>
    <p className="mt-1 truncate text-[20px] font-bold tracking-[-0.02em] tabular-nums" title={typeof value === 'string' ? value : undefined}>{value}</p>
    <div className={cn('mt-0.5 text-[12px]', strong ? 'text-white/80' : 'text-[#8A93A0]')}>{sub}</div>
  </div>;
}

// 증감: 색만으로 뜻을 전하지 않도록 화살표와 글자를 함께(매입이 늘었다고 나쁜 것은 아니므로 중립 잉크)
function Change({ rate, label, before, compact }) {
  if (rate === null) return <span className={compact ? 'text-[12px] text-[#8A93A0]' : ''}>{before > 0 ? '' : compact ? '새로' : `${label} 기록 없음`}</span>;
  const Icon = Math.abs(rate) < 0.5 ? Minus : rate > 0 ? ArrowUpRight : ArrowDownRight;
  const txt = `${rate > 0 ? '+' : ''}${Math.round(rate)}%`;
  return <span className={cn('inline-flex items-center gap-0.5 tabular-nums', compact && 'text-[12px] text-[#5C6672]')}>
    <Icon className="h-3.5 w-3.5" />{txt}{!compact && label && <span className="ml-1 opacity-80">{label} {won(before)}</span>}
  </span>;
}

// 막대 키 재기: 세로 막대, 큰 순. 위 5개만 값 글자, 나머지는 막대에 올리면 보인다.
function BarRace({ bars, total, beforeBy, compare, hover, setHover, picked, onPick }) {
  const max = Math.max(...bars.map((b) => b.amount));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const H = 260;
  const hv = hover !== null ? bars[hover] : null;
  return <div className="relative">
    <div className="relative ml-12" style={{ height: H }}>
      {/* 눈금(옅게) */}
      {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-dashed border-[#EDEFF2]" style={{ bottom: (t / top) * H }}>
        <span className="absolute -left-12 -translate-y-1/2 pr-2 text-right text-[11px] tabular-nums text-[#98A1AC]" style={{ width: 44 }}>{compactWon(t)}</span>
      </div>)}
      <div className="absolute inset-x-0 bottom-0 border-t border-[#C9CFD8]" />
      {/* 막대 */}
      <div className="absolute inset-0 flex items-end" onMouseLeave={() => setHover(null)}>
        {bars.map((b, i) => {
          const h = Math.max(2, (b.amount / top) * H);
          const on = hover === i, dim = (picked && picked !== b.vendor) || (hover !== null && !on);
          return <button key={b.vendor} type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} onClick={() => onPick(b)}
            aria-label={`${i + 1}위 ${b.vendor} ${won(b.amount)}`} className="group relative flex h-full flex-1 cursor-pointer items-end justify-center px-[1px] outline-none">
            {i < 5 && <span className="pointer-events-none absolute text-[11px] font-semibold tabular-nums text-[#3F4954] transition-opacity" style={{ bottom: h + 4, opacity: dim && !on ? 0.4 : 1 }}>{compactWon(b.amount)}</span>}
            <span className="block w-full max-w-[44px] rounded-t-[4px] transition-[height,background-color] duration-500 ease-out"
              style={{ height: h, background: on ? BAR_HOVER : dim ? BAR_DIM : b.other ? '#7F95AD' : BAR }} />
          </button>;
        })}
      </div>
      {/* 말풍선 */}
      {/* 말풍선은 막대 옆(위쪽)에 두어 다른 막대의 값 글자를 가리지 않는다. 오른쪽 절반의 막대면 왼쪽에 */}
      {hv && <div className="pointer-events-none absolute top-0 z-10 w-56 rounded-xl border border-[#E3E6EB] bg-white/95 px-3 py-2.5 text-[12px] shadow-[0_10px_28px_rgba(16,32,54,0.16)] backdrop-blur-sm"
        style={(hover + 0.5) / bars.length < 0.5
          ? { left: `calc(${((hover + 0.5) / bars.length) * 100}% + ${Math.min(26, 360 / bars.length)}px)` }
          : { right: `calc(${(1 - (hover + 0.5) / bars.length) * 100}% + ${Math.min(26, 360 / bars.length)}px)` }}>
        <p className="font-semibold text-[#16202A]">{hv.vendor}</p>
        <p className="mt-0.5 text-[15px] font-bold tabular-nums text-[#13406E]">{won(hv.amount)}</p>
        <p className="text-[#6B7684]">전체의 {Math.round((hv.amount / total) * 100)}% · 품목 {num(hv.lines)}줄</p>
        {!hv.other && <p className="text-[#6B7684]">{compare} {won(beforeBy.get(hv.vendor) || 0)} <Change rate={changeRate(hv.amount, beforeBy.get(hv.vendor) || 0)} before={beforeBy.get(hv.vendor) || 0} compact /></p>}
        {hv.other && <p className="mt-1 line-clamp-2 text-[#8A93A0]">{hv.other.join(', ')}</p>}
      </div>}
    </div>
    {/* 거래처 이름 */}
    <div className="ml-12 mt-2 flex">
      {bars.map((b, i) => <div key={b.vendor} className="flex-1 px-0.5 text-center">
        <span className={cn('line-clamp-2 break-keep text-[11.5px] leading-[14px]', hover === i || picked === b.vendor ? 'font-semibold text-[#13406E]' : 'text-[#5C6672]')}>{b.vendor}</span>
      </div>)}
    </div>
  </div>;
}

// 막대(또는 순위표 줄)를 누르면: 그 거래처에서 이 기간에 산 품목(금액 큰 순)
function VendorDetail({ row, period, amountOf, before, compare, onClose }) {
  const parts = useMemo(() => {
    const map = new Map();
    for (const it of row.items) {
      const k = [it.part_no || '', it.product_name || ''].join('|');
      if (!map.has(k)) map.set(k, { part_no: it.part_no, manufacturer: it.manufacturer, product_name: it.product_name, qty: 0, amount: 0, days: new Set() });
      const g = map.get(k); g.qty += Number(it.quantity) || 0; g.amount += amountOf(it); g.days.add(it.purchase_date);
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  }, [row, amountOf]);
  const days = new Set(row.items.map((i) => i.purchase_date)).size;
  return <section className="overflow-hidden rounded-2xl border border-[#13406E]/30 bg-white shadow-[0_6px_20px_rgba(19,64,110,0.08)] animate-in fade-in slide-in-from-top-1 duration-200">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#EEF0F3] bg-[#F6F9FC] px-5 py-3">
      <h2 className="text-[15px] font-semibold text-[#13406E]">{row.vendor}</h2>
      <span className="text-[13px] font-semibold tabular-nums">{won(row.amount)}</span>
      <span className="text-[12px] text-[#6B7684]">{period.label} · {days}일 · 품목 {num(row.lines)}줄 · {compare} {won(before)}</span>
      <div className="ml-auto flex items-center gap-2">
        {row.vendor !== UNKNOWN_VENDOR && <Link to={'/vendors/history?name=' + encodeURIComponent(row.vendor)} className="inline-flex items-center gap-1 text-[12px] font-medium text-[#13406E] hover:underline">거래처 거래 내역<ExternalLink className="h-3 w-3" /></Link>}
        <button type="button" onClick={onClose} aria-label="닫기" className="rounded-lg p-1 text-[#8A93A0] hover:bg-white"><X className="h-4 w-4" /></button>
      </div>
    </div>
    <div className="max-h-[320px] overflow-y-auto">
      <table className="w-full text-[13px]">
        <thead className="sticky top-0 bg-white text-[12px] text-[#6B7684]"><tr><th className="px-5 py-2 text-left font-medium">품번</th><th className="px-2 py-2 text-left font-medium">제품명</th><th className="px-2 py-2 text-right font-medium">수량</th><th className="px-2 py-2 text-right font-medium">산 날</th><th className="px-5 py-2 text-right font-medium">금액</th></tr></thead>
        <tbody>{parts.map((p, i) => <tr key={i} className="border-t border-[#F0F2F5]">
          <td className="px-5 py-2 font-medium tabular-nums">{p.part_no || '-'}{p.manufacturer && <span className="ml-1.5 text-[11.5px] font-normal text-[#8A93A0]">{p.manufacturer}</span>}</td>
          <td className="px-2 py-2 text-[#3F4954]">{p.product_name || '-'}</td>
          <td className="px-2 py-2 text-right tabular-nums">{num(p.qty)}</td>
          <td className="px-2 py-2 text-right tabular-nums text-[#6B7684]">{p.days.size}일</td>
          <td className="px-5 py-2 text-right font-semibold tabular-nums">{won(p.amount)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
