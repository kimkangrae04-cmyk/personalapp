import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { TrendingDown } from 'lucide-react';
import { loadCandidateItems } from '@/lib/parts';
import { formItemKey } from '@/lib/item-links';
import { cheaperRecords } from '@/lib/cheaper-history';
import { won } from '@/lib/format';
import { useQuotes } from '@/lib/price-quotes';

/** 입력한 단가보다 더 싸게 들여온 기록이 있으면, 그 거래처와 당시 단가를 눈에 띄게 보여 준다. */
export default function ItemCheaperAlert({ item }) {
  const key = formItemKey(item);
  const { data = [] } = useQuery({ queryKey: ['purchase-candidates'], queryFn: loadCandidateItems, staleTime: 30_000, enabled: !!key });
  const quotes = useQuotes();
  const found = useMemo(() => cheaperRecords([...data, ...quotes], key, item.unit_price), [data, quotes, key, item.unit_price]);
  if (!found.length) return null;
  const current = Number(item.unit_price) || 0;
  return <div role="alert" className="col-span-2 rounded-lg border border-[#E7B45A] bg-[#FFF8EC] px-3 py-2 md:col-span-8">
    <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#8A5B12]"><TrendingDown className="h-4 w-4" />이 부품을 지금 단가({won(current)})보다 더 싸게 들여온 기록{found.some((r) => r.quote) ? '·제시가' : ''}이 있습니다</p>
    <ul className="mt-1 space-y-0.5">
      {found.slice(0, 4).map((r, i) => <li key={r.id} className="flex flex-wrap items-baseline gap-x-2 text-[12.5px] text-[#16202A]">
        <b className="text-[#13406E]">{r.vendor_name || '거래처 없음'}</b>
        <span className="tabular-nums">{r.purchase_date}</span>
        {r.quote && <span className="rounded bg-[#E8F1FB] px-1.5 text-[11px] font-semibold text-[#13406E]">단가 문의</span>}
        <b className="tabular-nums">{won(Number(r.unit_price))}</b>
        <span className="tabular-nums text-[#2E7D4F]">지금보다 {won(current - Number(r.unit_price))} 저렴{i === 0 ? ' · 역대 최저' : ''}</span>
      </li>)}
    </ul>
  </div>;
}
