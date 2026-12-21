import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Tag, X } from 'lucide-react';
import PartAutocomplete from '@/components/PartAutocomplete';
import ItemCautionCard from '@/components/ItemCautionCard';
import ManufacturerPicker from '@/components/ManufacturerPicker';
import VendorPicker from '@/components/VendorPicker';
import { candidatePatch } from '@/lib/catalog';
import { confirmDialog } from '@/lib/confirm-dialog';
import { friendlyError, won } from '@/lib/format';
import { loadCandidateItems, partKey } from '@/lib/parts';
import { isPlanned } from '@/lib/purchase-status';
import { emptyQuoteRow, quoteRows, saveQuotes } from '@/lib/price-quotes';

const field = 'h-10 w-full min-w-0 rounded-lg border border-[#E3E6EB] bg-white px-3 text-[13.5px] outline-none focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10';

/**
 * 단가 추가: 매입하지 않고 거래처에 단가만 물어본 기록(제시가)을 남긴다.
 * 이미 주문·매입한 품목보다 싼 제시가면 저장 전에 알려 준다.
 */
export default function QuoteForm({ date, vendors = [], onDone, onCancel }) {
  const [vendor, setVendor] = useState('');
  const [rows, setRows] = useState([emptyQuoteRow()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { data: bought = [] } = useQuery({ queryKey: ['purchase-candidates'], queryFn: loadCandidateItems, staleTime: 30_000 });
  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const save = async () => {
    setError('');
    if (!vendor.trim()) { setError('단가를 부른 거래처를 적어 주세요.'); return; }
    const list = quoteRows(date, vendor, rows);
    if (!list.length) { setError('품번이나 제품명, 그리고 단가를 1건 이상 적어 주세요.'); return; }
    // 이 제시가보다 비싸게 주문·매입한 품목(다른 거래처)
    const pricier = list.flatMap((q) => {
      const key = partKey(q);
      return bought.filter((b) => !b.manual && partKey(b) === key && Number(b.unit_price) > q.unit_price && String(b.vendor_name || '').trim() !== q.vendor_name)
        .sort((a, b) => String(b.purchase_date).localeCompare(String(a.purchase_date))).slice(0, 3)
        .map((b) => ({ q, b }));
    });
    if (pricier.length && !(await confirmDialog({
      tone: 'warning',
      title: `이 제시가보다 비싸게 주문·매입한 품목이 ${pricier.length}건 있습니다`,
      description: '이미 주문한 품목이라면 거래처를 바꿀지 확인해 보세요. 매입 내역의 그 품목에도 "더 싼 제시가"가 표시됩니다.',
      confirmLabel: '단가 저장',
      cancelLabel: '다시 보기',
      body: <ul className="space-y-2">{pricier.map(({ q, b }, i) => <li key={i} className="rounded-xl border border-[#F0D9AE] bg-[#FFF8EC] px-3.5 py-2.5 text-[12.5px]">
        <p className="text-[13px] font-semibold">{[q.part_no, q.product_name].filter(Boolean).join(' ')}</p>
        <p className="mt-1"><span className="text-[#8A93A0]">{isPlanned(b) ? '주문(예정)' : '매입'}</span> <b>{b.vendor_name || '거래처 없음'}</b> <span className="tabular-nums text-[#6B7684]">{b.purchase_date}</span> <b className="tabular-nums">{won(Number(b.unit_price))}</b></p>
        <p><span className="text-[#8A93A0]">제시가</span> <b className="text-[#13406E]">{q.vendor_name}</b> <b className="tabular-nums">{won(q.unit_price)}</b> <span className="font-semibold tabular-nums text-[#2E7D4F]">{won(Number(b.unit_price) - q.unit_price)} 더 쌈</span></p>
      </li>)}</ul>,
    }))) return;
    setBusy(true);
    try { const n = await saveQuotes(list); onDone?.(n); }
    catch (err) { setError(friendlyError(err) || '단가를 저장하지 못했습니다.'); }
    finally { setBusy(false); }
  };

  return <div className="space-y-3 rounded-2xl border border-[#CFE0F1] bg-[#F5F9FD] p-4">
    <div>
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#13406E]"><Tag className="h-4 w-4" />단가 추가 · 매입하지 않고 물어본 단가</p>
      <p className="mt-1 text-[12.5px] text-[#5F6873]">거래처가 부른 단가(제시가)를 남겨 두면, 나중에 더 비싸게 주문·매입하려 할 때 '더 싸게 들여온 기록'처럼 알려 줍니다.</p>
    </div>
    <div className="rounded-xl border border-[#E6E8EC] bg-white p-3">
      <p className="mb-1.5 text-[12px] font-semibold text-[#5C6672]">단가를 부른 거래처</p>
      <VendorPicker value={vendor} onChange={setVendor} vendors={vendors} allowUndecided={false} />
      <div className="mt-3 hidden grid-cols-[130px_130px_minmax(140px,1fr)_110px_minmax(100px,1fr)_32px] gap-2 px-1 text-[11.5px] font-semibold text-[#98A1AC] md:grid">
        <span>품번</span><span>제조사</span><span>제품명</span><span className="text-right">제시 단가</span><span>메모</span><span />
      </div>
      <div className="mt-2 space-y-2">
        {rows.map((r) => <div key={r.key} className="grid grid-cols-2 gap-2 rounded-xl border border-[#EEF0F3] p-2 md:grid-cols-[130px_130px_minmax(140px,1fr)_110px_minmax(100px,1fr)_32px] md:items-center md:border-0 md:p-0">
          <PartAutocomplete value={r.part_no} field="part_no" vendor={vendor} onChange={(v) => update(r.key, { part_no: v })}
            onSelect={(c) => { const p = candidatePatch(c); update(r.key, { part_no: p.part_no || '', manufacturer: p.manufacturer || '', product_name: p.product_name || '' }); }} placeholder="품번" className={field + ' col-span-2 md:col-span-1'} />
          <ManufacturerPicker value={r.manufacturer} onChange={(v) => update(r.key, { manufacturer: v })} className={field} />
          <PartAutocomplete value={r.product_name} field="product_name" vendor={vendor} onChange={(v) => update(r.key, { product_name: v })}
            onSelect={(c) => { const p = candidatePatch(c); update(r.key, { part_no: p.part_no || '', manufacturer: p.manufacturer || '', product_name: p.product_name || '' }); }} placeholder="제품명" className={field + ' col-span-2 md:col-span-1'} />
          <input aria-label="제시 단가" inputMode="numeric" value={r.unit_price ? Number(String(r.unit_price).replace(/,/g, '')).toLocaleString('ko-KR') : ''} onChange={(e) => update(r.key, { unit_price: e.target.value.replace(/[^\d.]/g, '') })} placeholder="단가(부가세 별도)" className={field + ' text-right tabular-nums'} />
          <input aria-label="메모" value={r.memo} onChange={(e) => update(r.key, { memo: e.target.value })} placeholder="메모" className={field} />
          <button type="button" aria-label="이 줄 지우기" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [emptyQuoteRow()]))} className="rounded-lg p-2 text-[#98A1AC] hover:bg-[#FDF2F2] hover:text-[#C0392B]"><X className="h-4 w-4" /></button>
          <ItemCautionCard item={r} className="col-span-2 md:col-span-6" />
        </div>)}
      </div>
      <button type="button" onClick={() => setRows((rs) => [...rs, emptyQuoteRow()])} className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[13px] font-medium text-[#13406E] hover:bg-[#EEF3F9]"><Plus className="h-3.5 w-3.5" />품목 더 적기</button>
    </div>
    {error && <p role="alert" className="text-[13px] text-[#B23B2E]">{error}</p>}
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onCancel} className="rounded-xl border border-[#D8DEE6] bg-white px-4 py-2.5 text-[13px] font-medium text-[#5C6672]">취소</button>
      <button type="button" disabled={busy} onClick={save} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-5 py-2.5 text-[13px] font-medium text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Tag className="h-4 w-4" />}단가 저장</button>
    </div>
  </div>;
}
