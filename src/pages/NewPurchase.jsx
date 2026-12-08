import { friendlyError } from '@/lib/format';
import { calendarToday, statusForDate } from '@/lib/purchase-status';
import { useVat } from '@/hooks/use-vat';
import { confirmCheaper } from '@/lib/cheaper-confirm';
import { blockHazards } from '@/lib/hazard-guard';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Check, Loader2 } from 'lucide-react';
import BlockEditor from '@/components/BlockEditor';
import { useToast } from '@/components/ui/use-toast';
import { formatDateKo, weekdayKo, won } from '@/lib/format';
import { emptyBlock, hasUndecidedVendor, listDateItems, listVendors, savePurchase, UNDECIDED_ONLY_FUTURE_MESSAGE } from '@/lib/purchases';

export default function NewPurchase() {
  const { blocksTotal } = useVat();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [date, setDate] = useState(calendarToday());
  const [blocks, setBlocks] = useState([emptyBlock()]);
  const [vendors, setVendors] = useState([]);
  const [existing, setExisting] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    listVendors().then(setVendors);
  }, []);

  useEffect(() => {
    let alive = true;
    listDateItems(date).then((rows) => {
      if (alive) setExisting(rows.length);
    });
    return () => {
      alive = false;
    };
  }, [date]);

  const total = blocksTotal(blocks);
  const planned = statusForDate(date)==='planned';

  const handleSave = async () => {
    setError('');
    const valid = blocks.some(
      (block) =>
        String(block.vendor || '').trim() &&
        block.items.some((item) => String(item.product_name || '').trim() || String(item.part_no || '').trim())
    );
    if (!valid) {
      setError('거래처와 품목(품번 또는 제품명)을 1건 이상 입력해 주세요.');
      return;
    }
    if (!planned && hasUndecidedVendor(blocks)) {
      setError(UNDECIDED_ONLY_FUTURE_MESSAGE);
      return;
    }
    // 더 싸게 들여온 기록이 있으면 저장 전에 한 번 더 확인한다.
    if (await blockHazards(blocks)) return;
    if (!(await confirmCheaper(blocks))) return;
    setSaving(true);
    try {
      const count = await savePurchase(date, blocks);
      toast({ title: '등록되었습니다', description: `${formatDateKo(date)} 매입 내역 ${count}건을 저장했습니다.` });
      navigate(`/history/${date}`);
    } catch (err) {
      setError(friendlyError(err) || '저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-4">
      <div>
        <Link to="/history" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#6B7684] transition hover:text-[#13406E]">
          <ArrowLeft className="h-3.5 w-3.5" /> 매입 내역
        </Link>
        <h1 className="mt-3 text-[26px] font-semibold tracking-[-0.02em]">새 매입일 등록</h1>
        <p className="mt-1.5 text-[13.5px] text-[#6B7684]">
          매입 날짜를 정하고, 거래처별로 품번·제품명·수량·단가를 입력하세요. 한 번 등록한 거래처는 다음부터 목록에서 바로 선택할 수 있습니다.
        </p>
      </div>

      <div className="rounded-2xl border border-[#E6E8EC] bg-white p-5">
        <label className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#5C6672]">
          <CalendarDays className="h-3.5 w-3.5" /> 매입 날짜
        </label>
        <div className="mt-2.5 flex flex-wrap items-center gap-3">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-11 rounded-xl border border-[#DDE1E7] px-3.5 text-[15px] font-medium outline-none transition focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10"
          />
          <span className="text-[13.5px] text-[#6B7684]">
            {formatDateKo(date)} {weekdayKo(date)}요일
          </span>
        </div>
        {existing > 0 && (
          <p className="mt-3 rounded-xl bg-[#FFF8EC] px-3.5 py-2.5 text-[12.5px] text-[#8A5B12]">
            이 날짜에는 이미 {existing}건이 등록되어 있습니다. 저장하면 내역이 추가됩니다.{' '}
            <Link to={`/history/${date}`} className="font-semibold underline">
              등록된 내역 보기
            </Link>
          </p>
        )}
      </div>

      {planned && <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-900">미래 날짜입니다. 매입 예정으로 등록되며, 매입 확인 전까지 부품 누적 수량에 포함되지 않습니다.</p>}
      <BlockEditor blocks={blocks} onChange={setBlocks} vendors={vendors} allowUndecided={planned} />

      {error && (
        <p className="rounded-xl border border-[#F3D2CE] bg-[#FDF3F2] px-4 py-3 text-[12.5px] text-[#B23B2E]">{error}</p>
      )}

      <div className="sticky bottom-4 z-20 flex items-center justify-between gap-4 rounded-2xl border border-[#E1E5EA] bg-white/95 px-5 py-3.5 shadow-[0_8px_28px_rgba(16,32,54,0.10)] backdrop-blur">
        <div>
          <div className="text-[11.5px] font-medium text-[#8A93A0]">매입 합계</div>
          <div className="text-[18px] font-semibold tabular-nums">{won(total)}</div>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-5 py-3 text-[14px] font-medium text-white transition hover:bg-[#0F3358] disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {planned?'매입 예정 등록':'등록 완료'}
        </button>
      </div>
    </div>
  );
}