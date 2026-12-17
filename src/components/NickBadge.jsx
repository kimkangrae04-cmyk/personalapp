import { useProfiles, whoOf } from '@/lib/user-profile';

// 누가 입력했는지: 닉네임을 그 사람의 색으로
export default function NickBadge({ item, className = '' }) {
  const { data: profiles } = useProfiles();
  const who = whoOf(item, profiles);
  if (!who) return null;
  return <span title={`입력: ${who.nickname}`} className={`inline-flex max-w-[9rem] items-center gap-1 truncate rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4 text-white ${className}`} style={{ backgroundColor: who.color }}>
    {who.nickname}
  </span>;
}
