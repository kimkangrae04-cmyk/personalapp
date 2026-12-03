import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, History } from 'lucide-react';
import { loadCandidateItems, partKey } from '@/lib/parts';
import { formItemKey } from '@/lib/item-links';
import { isPlanned } from '@/lib/purchase-status';
import { num, won } from '@/lib/format';

/**
 * 매입 입력 중인 품목이 이미 있는 부품(품번+제조사가 같으면 같은 부품)이면,
 * 그 부품의 이전 매입과 매입마다 남긴 비고를 접었다 펼쳐 볼 수 있다.
 */
export default function ItemPastPurchases({ item }) {
  const [open, setOpen] = useState(false);
  const key = formItemKey(item);
  const { data = [] } = useQuery({ queryKey: ['purchase-candidates'], queryFn: loadCandidateItems, staleTime: 30_000, enabled: !!key });
  const rows = useMemo(() => (key ? data.filter((r) => !r.manual && partKey(r) === key)
    .sort((a, b) => String(b.purchase_date).localeCompare(String(a.purchase_date)) || String(b.created_date || '').localeCompare(String(a.created_date || ''))) : []), [data, key]);
  if (!rows.length) return null;
  const memos = rows.filter((r) => String(r.memo || '').trim()).length;
  return <div className="col-span-2 md:col-span-8">
    <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12.5px] font-medium text-[#5C6672] hover:text-[#13406E]">
      {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}<History className="h-3.5 w-3.5" />이전 매입 {rows.length}건{memos ? ` · 비고 ${memos}건` : ''}
      {!open && <span className="font-normal text-[#8A93A0]">· 최근 {rows[0].purchase_date} {rows[0].vendor_name} {won(rows[0].unit_price)}</span>}
    </button>
    {open && <div className="mt-1 max-h-60 overflow-auto rounded-lg border border-[#E6E8EC] bg-white">
      <table className="w-full min-w-[560px] text-[12.5px]">
        <thead className="sticky top-0 bg-[#FAFBFC] text-[#8A93A0]"><tr>{['매입일', '거래처', '부품명', '수량', '단가', '비고'].map((t) => <th key={t} className="px-2.5 py-1.5 text-left font-medium">{t}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id} className="border-t align-top">
          <td className="whitespace-nowrap px-2.5 py-1.5">{r.purchase_date}{isPlanned(r) && <span className="ml-1 text-amber-800">예정</span>}</td>
          <td className="px-2.5 py-1.5">{r.vendor_name}</td>
          <td className="px-2.5 py-1.5">{r.product_name}</td>
          <td className="px-2.5 py-1.5 text-right tabular-nums">{num(r.quantity)}</td>
          <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">{won(r.unit_price)}</td>
          <td className="max-w-[260px] whitespace-pre-wrap break-words px-2.5 py-1.5 text-[#16202A]">{r.memo || <span className="text-[#B6BDC7]">-</span>}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </div>;
}
