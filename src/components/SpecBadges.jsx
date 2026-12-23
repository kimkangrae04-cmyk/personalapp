import { usePartSpecs } from '@/lib/part-spec-store';
import { displaySpecs, formatSpec } from '@/lib/part-specs';

/**
 * 부품 스펙 작은 배지(부품 카드·목록용). 방향(L/R)은 진하게 먼저, 나머지는 연하게.
 * max: 방향 말고 몇 개까지 보일지 (넘치면 +n)
 */
export default function SpecBadges({ partKey, max = 3, className = '' }) {
  const all = usePartSpecs();
  const specs = displaySpecs(all.get(partKey)?.specs || []);
  if (!specs.length) return null;
  const direction = specs.find((s) => s.key === 'direction' && s.values?.length);
  const rest = specs.filter((s) => s !== direction);
  const shown = rest.slice(0, max);
  const more = rest.length - shown.length;
  const title = specs.map((s) => s.label + (s.values?.length ? ' ' + formatSpec(s) : '')).join(' · ');
  return <span className={'flex flex-wrap items-center gap-1 ' + className} title={title}>
    {direction && <span className="inline-flex items-center gap-1 rounded-md bg-[#13406E] px-1.5 py-0.5 text-[11px] font-medium text-white">방향 <b className="text-[12px]">{direction.values.join('·')}</b></span>}
    {shown.map((s, i) => <span key={i} className="max-w-full truncate rounded-md border border-[#DCE4EE] bg-white px-1.5 py-0.5 text-[11px] text-[#3F4954]">{s.values?.length ? <><span className="text-[#8A93A0]">{s.label}</span> {formatSpec(s)}</> : s.label}</span>)}
    {more > 0 && <span className="text-[11px] text-[#8A93A0]">+{more}</span>}
  </span>;
}
