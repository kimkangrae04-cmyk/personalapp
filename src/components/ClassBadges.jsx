/** 부품 종류 · 장착 부위 작은 배지 (part.class_type, part.class_systems) */
export default function ClassBadges({ part, className = '' }) {
  const systems = part?.class_systems || [];
  if (!part?.class_type && !systems.length) return null;
  return <span className={'flex flex-wrap items-center gap-1 ' + className}>
    {part.class_type && <span className="rounded bg-[#EEF3F9] px-1.5 py-0.5 text-[11px] font-medium text-[#13406E]">{part.class_type}</span>}
    {systems.map((name) => <span key={name} className="rounded bg-[#F1F3F5] px-1.5 py-0.5 text-[11px] text-[#5C6672]">{name}</span>)}
  </span>;
}
