import { Tag, Trash2 } from 'lucide-react';
import { confirmDialog } from '@/lib/confirm-dialog';
import { won } from '@/lib/format';
import { deleteQuote, useQuotes } from '@/lib/price-quotes';
import NickBadge from '@/components/NickBadge';

/** 매입일 화면: 이 날 받은 단가 문의(제시가) */
export default function DateQuotes({ date }) {
  const quotes = useQuotes().filter((q) => q.quote_date === date);
  if (!quotes.length) return null;
  const remove = async (q) => {
    if (!(await confirmDialog({ tone: 'danger', title: '이 단가 문의를 지울까요?', description: `${q.vendor_name} · ${[q.part_no, q.product_name].filter(Boolean).join(' ')} · ${won(q.unit_price)}`, confirmLabel: '지우기' }))) return;
    await deleteQuote(q.id);
  };
  return <section className="rounded-2xl border border-[#CFE0F1] bg-white">
    <h2 className="flex items-center gap-1.5 border-b border-[#E6EEF7] px-4 py-3 text-[14px] font-semibold text-[#13406E]"><Tag className="h-4 w-4" />이 날 받은 단가 문의 <span className="font-normal text-[#6B7684]">{quotes.length}건 · 매입하지 않음</span></h2>
    <ul className="divide-y divide-[#F0F2F5]">
      {quotes.map((q) => <li key={q.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[13.5px]">
        <b className="text-[#13406E]">{q.vendor_name}</b>
        <span className="font-medium">{q.part_no}</span>
        {q.manufacturer && <span className="text-[#6B7684]">{q.manufacturer}</span>}
        <span>{q.product_name}</span>
        <NickBadge item={q} />
        <span className="ml-auto font-semibold tabular-nums">{won(q.unit_price)}</span>
        {q.memo && <span className="w-full text-[12px] text-[#6B7684]">{q.memo}</span>}
        <button type="button" onClick={() => remove(q)} aria-label="단가 문의 지우기" className="rounded p-1 text-[#8A93A0] hover:text-[#B23B2E]"><Trash2 className="h-4 w-4" /></button>
      </li>)}
    </ul>
  </section>;
}
