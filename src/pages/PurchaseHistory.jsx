import { friendlyError } from '@/lib/format';
import PurchaseStatus from '@/components/PurchaseStatus';
import { isPlanned } from '@/lib/purchase-status';
import { useVat } from '@/hooks/use-vat';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronRight, FileSpreadsheet, Loader2, Package, Plus, Tag, Wallet } from 'lucide-react';
import { useQuotes } from '@/lib/price-quotes';
import { useToast } from '@/components/ui/use-toast';
import { formatDateKo, formatMonthKo, monthKey, num, todayStr, weekdayKo, won } from '@/lib/format';
import { downloadLedger, groupByDate, listDates, listMonthItems } from '@/lib/purchases';

export default function PurchaseHistory() {
  const { lineAmount } = useVat();
  const { toast } = useToast();
  const [dates, setDates] = useState([]);
  const [month, setMonth] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    listDates()
      .then((list) => {
        setDates(list);
        setMonth((prev) => prev || monthKey(list[0] || todayStr()));
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!month) return undefined;
    let alive = true;
    listMonthItems(month).then((res) => {
      if (alive) setItems(res.items);
    });
    return () => {
      alive = false;
    };
  }, [month]);

  const months = useMemo(() => {
    const set = new Set([...dates.map(monthKey), monthKey(todayStr())]);
    return [...set].sort().reverse().slice(0, 12);
  }, [dates]);

  const grouped = useMemo(() => groupByDate(items), [items]);
  const total = items.filter(item=>!isPlanned(item)).reduce((sum, item) => sum + lineAmount(item), 0);

  const handleExportMonth = async () => {
    setExporting(true);
    try {
      const res = await downloadLedger({ mode: 'month', month });
      if (res?.empty) {
        toast({ title: '내보낼 내역이 없습니다', description: `${formatMonthKo(month)}에 등록된 매입 내역이 없습니다.` });
      } else {
        toast({ title: '엑셀 파일을 내려받았습니다', description: `${res.filename} (${res.count}건)` });
      }
    } catch (error) {
      toast({ title: '내려받지 못했습니다', description: friendlyError(error) || '잠시 후 다시 시도해 주세요.' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">매입 내역</h1>
          <p className="mt-1.5 text-[13.5px] text-[#6B7684]">
            매입 날짜별로 등록한 거래처와 품목을 확인하고, 엑셀 양식으로 정리해 내려받을 수 있습니다.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/history/${todayStr()}?quote=1`} className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8DEE6] bg-white px-4 py-2.5 text-[13.5px] font-medium text-[#5C6672] transition hover:border-[#13406E] hover:text-[#13406E]">
            <Tag className="h-4 w-4" /> 단가 추가
          </Link>
          <Link
            to="/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2.5 text-[13.5px] font-medium text-white shadow-[0_2px_10px_rgba(19,64,110,0.25)] transition hover:bg-[#0F3358]"
          >
            <Plus className="h-4 w-4" /> 새 매입일 등록
          </Link>
        </div>
      </div>
      <QuoteDays month={month} buyDays={grouped.map((d) => d.date)} />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard icon={CalendarDays} label="매입 날짜" value={`${num(grouped.length)}일`} />
        <StatCard icon={Package} label="등록 품목" value={`${num(items.length)}건`} />
        <StatCard icon={Wallet} label="매입 완료 합계" value={won(total)} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {months.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setMonth(item)}
            className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${
              item === month
                ? 'border-[#13406E] bg-[#13406E] text-white'
                : 'border-[#E0E3E8] bg-white text-[#5C6672] hover:border-[#C6CCD4]'
            }`}
          >
            {formatMonthKo(item)}
          </button>
        ))}
        <button
          type="button"
          onClick={handleExportMonth}
          disabled={exporting || !items.length}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-[#D8DEE6] bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#13406E] transition hover:border-[#13406E] disabled:opacity-40"
        >
          {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
          {formatMonthKo(month)} 엑셀
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#E6E8EC] bg-white py-20 text-[13.5px] text-[#8A93A0]">
          <Loader2 className="h-4 w-4 animate-spin" /> 불러오는 중입니다
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DDE1E6] bg-white px-6 py-16 text-center">
          <p className="text-[14.5px] font-medium">아직 등록된 매입 내역이 없습니다.</p>
          <p className="mt-1.5 text-[13px] text-[#8A93A0]">
            매입 날짜를 만들고 거래처와 품목을 등록하면 여기에 정리됩니다.
          </p>
          <Link
            to="/new"
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2.5 text-[13.5px] font-medium text-white transition hover:bg-[#0F3358]"
          >
            <Plus className="h-4 w-4" /> 새 매입일 등록
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {grouped.map((day) => (
            <DayCard key={day.date} day={day} onConfirmed={ids=>setItems(prev=>prev.map(item=>ids.includes(item.id)?{...item,purchase_status:'confirmed',confirmed_at:item.confirmed_at||new Date().toISOString()}:item))} onCancelled={ids=>setItems(prev=>prev.filter(item=>!ids.includes(item.id)))} />
          ))}
        </div>
      )}
    </div>
  );
}

function StatCard({ icon: Icon, label, value }) {
  return (
    <div className="rounded-2xl border border-[#E6E8EC] bg-white px-5 py-4">
      <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#6B7684]">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-2 text-[21px] font-semibold tracking-[-0.02em] tabular-nums">{value}</div>
    </div>
  );
}

function DayCard({ day, onConfirmed, onCancelled }) {
  const { lineAmount } = useVat();
  const amount = day.items.reduce((sum, item) => sum + lineAmount(item), 0);
  const vendors = [...new Set(day.items.map((item) => item.vendor_name))].filter(Boolean);
  const dayNumber = String(day.date).slice(8, 10).replace(/^0/, '');
  const navigate = useNavigate();
  const url = `/history/${day.date}`;
  // 카드 어디를 눌러도 상세로 간다. 안쪽 버튼·링크·입력칸·펼치기(매입 확인/취소 등)를 누른 것과 글자를 드래그해 고른 것은 빼고.
  const openDetail = (event) => {
    if (event.defaultPrevented || event.target.closest('button, a, input, select, textarea, summary, label, [role="dialog"]')) return;
    if (window.getSelection?.()?.toString()) return;
    if (event.ctrlKey || event.metaKey) { window.open(url, '_blank'); return; }
    navigate(url);
  };

  return (
    <div
      role="link" tabIndex={0} aria-label={formatDateKo(day.date) + ' 매입 상세 보기'}
      onClick={openDetail}
      onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); navigate(url); } }}
      className="group block cursor-pointer rounded-2xl border border-[#E6E8EC] bg-white px-5 py-4 transition hover:border-[#C9D6E4] hover:shadow-[0_4px_18px_rgba(19,64,110,0.07)] focus:outline focus:outline-2 focus:outline-[#13406E]"
    >
      <div className="flex items-center gap-4">
        <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-[#F1F4F8] text-[#13406E]">
          <span className="text-[16px] font-semibold leading-none tabular-nums">{dayNumber}</span>
          <span className="mt-0.5 text-[11px] leading-none text-[#7286A0]">{weekdayKo(day.date)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-semibold tracking-[-0.01em]">{formatDateKo(day.date)}</span>
            <span className="rounded-md bg-[#F3F4F6] px-2 py-0.5 text-[11.5px] font-medium text-[#6B7684]">
              {day.items.length}개 품목
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {vendors.map((vendor) => (
              <span key={vendor} className="rounded-md border border-[#E6E8EC] px-2 py-0.5 text-[12px] text-[#5C6672]">
                {vendor}
              </span>
            ))}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[15px] font-semibold tabular-nums">{won(amount)}</div>
          <div className="mt-0.5 flex items-center justify-end gap-0.5 text-[12px] text-[#8A93A0] group-hover:text-[#13406E]">
            <Link to={`/history/${day.date}`}>상세 보기</Link> <ChevronRight className="h-3.5 w-3.5" />
          </div>
        </div>
      </div>
      <div className="mt-4 border-t pt-3"><PurchaseStatus items={day.items} onConfirmed={onConfirmed} onCancelled={onCancelled} /></div>
    </div>
  );
}
// 단가 문의만 있는 날(매입은 없는 날)도 찾아갈 수 있게
function QuoteDays({ month, buyDays }) {
  const quotes = useQuotes();
  const days = useMemo(() => {
    const map = new Map();
    for (const q of quotes) if (month && String(q.quote_date).startsWith(month) && !buyDays.includes(q.quote_date)) map.set(q.quote_date, (map.get(q.quote_date) || 0) + 1);
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [quotes, month, buyDays]);
  if (!days.length) return null;
  return <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#CFE0F1] bg-[#F5F9FD] px-4 py-3 text-[13px]">
    <span className="flex items-center gap-1.5 font-semibold text-[#13406E]"><Tag className="h-4 w-4" />단가 문의만 있는 날</span>
    {days.map(([d, n]) => <Link key={d} to={`/history/${d}`} className="rounded-full border border-[#CFE0F1] bg-white px-3 py-1 text-[#13406E] hover:border-[#13406E]">{formatDateKo(d)} · {n}건</Link>)}
  </div>;
}
