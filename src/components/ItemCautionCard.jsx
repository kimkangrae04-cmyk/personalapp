import { useEffect, useMemo, useState } from 'react';
import { groupsForPart, useCautionGroups } from '@/lib/caution-groups';
import { partKey } from '@/lib/parts';
import CautionCard from '@/components/widget/CautionCard';

/**
 * 매입 입력 줄·품목 수정: 적은 품번(또는 고른 부품)이 주의 묶음에 들어 있으면 바로 아래에 주의 카드를 띄운다.
 * 표시만 한다(저장을 막지 않는다). 확인 항목은 이 화면에서만 체크한다.
 */
export default function ItemCautionCard({ item, className = '' }) {
  const groups = useCautionGroups();
  const no = String(item?.part_no || '').trim();
  const key = no || String(item?.product_name || '').trim() ? partKey(item) : '';
  const found = useMemo(() => (key || no ? groupsForPart(groups, { key, part_no: no }) : []), [groups, key, no]);
  const [checked, setChecked] = useState({});
  const ids = found.map((g) => g.id).join(',');
  useEffect(() => { setChecked({}); }, [ids, no]);
  if (!found.length) return null;
  const toggle = (gid, i) => setChecked((c) => { const x = new Set(c[gid] || []); if (x.has(i)) x.delete(i); else x.add(i); return { ...c, [gid]: x }; });
  return <div className={'space-y-2 ' + className}><CautionCard groups={found} selfNo={no} selfKey={key} checked={checked} onCheck={toggle} title="부품 주의사항" /></div>;
}
