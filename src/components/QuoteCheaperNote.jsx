import { Tag } from 'lucide-react';
import { won } from '@/lib/format';
import { cheaperQuotes, useQuotes } from '@/lib/price-quotes';

/** 이미 주문·매입한 품목: 다른 거래처가 더 싸게 부른 단가가 있으면 알린다 */
export default function QuoteCheaperNote({ item }) {
  const found = cheaperQuotes(useQuotes(), item);
  if (!found.length) return null;
  const price = Number(item.unit_price) || 0;
  return <span className="mt-1 flex flex-wrap items-center gap-x-1.5 rounded-md bg-[#FFF8EC] px-2 py-1 text-[11.5px] text-[#8A5B12]">
    <Tag className="h-3.5 w-3.5" /><b>더 싼 제시가</b>
    {found.slice(0, 2).map((q) => <span key={q.id}><b className="text-[#13406E]">{q.vendor_name}</b> <span className="tabular-nums">{q.quote_date.slice(5).replace('-', '/')}</span> <b className="tabular-nums">{won(q.unit_price)}</b> <span className="tabular-nums text-[#2E7D4F]">({won(price - q.unit_price)} 저렴)</span></span>)}
  </span>;
}
