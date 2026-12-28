import { Truck } from 'lucide-react';
import { formatFitment } from '@/lib/part-fitment';
import { usePartFitments } from '@/lib/part-fitment-store';

/** 적용 차량 작은 표시(부품 카드 · 목록 · 매입 내역). 넘치면 +n, 올리면 모두 보인다. */
export default function FitmentBadges({ partKey, max = 2, className = '' }) {
  const list = usePartFitments().get(partKey)?.fitments || [];
  if (!list.length) return null;
  const more = list.length - max;
  return <span className={'flex flex-wrap items-center gap-1 ' + className} title={'적용 차량\n' + list.map(formatFitment).join('\n')}>
    {list.slice(0, max).map((f, i) => <span key={i} className="inline-flex max-w-full items-start gap-1 rounded-md bg-[#EAF3EE] px-1.5 py-0.5 text-[11px] font-medium text-[#1F5B3C]"><Truck className="mt-[2px] h-3 w-3 shrink-0" /><span className="min-w-0 break-words">{formatFitment(f)}</span></span>)}
    {more > 0 && <span className="text-[11px] text-[#5C6672]">+{more}</span>}
  </span>;
}
