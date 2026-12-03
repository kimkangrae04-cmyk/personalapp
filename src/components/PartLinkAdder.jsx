import { useState } from 'react';
import { Link2, Loader2 } from 'lucide-react';
import { friendlyError } from '@/lib/format';
import { matchesQuery } from '@/lib/search';
import { ITEM_LINK_KINDS, saveItemLinks } from '@/lib/item-links';
import { PartFlagBadgesByKey } from '@/components/PartFlags';
import { queryClientInstance } from '@/lib/query-client';

const label = (p) => [p.part_no || '품번 없음', p.manufacturer, p.product_name].filter(Boolean).join(' · ');

/** 부품 상세에서 바로 부품 연결(상호 호환 · 형제 · 함께 필요한 부품 · 이 부품이 필요한 부품). 고르면 바로 저장한다. */
export default function PartLinkAdder({ part, parts = [], onLinked }) {
  const [relation, setRelation] = useState('sibling');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const results = query.trim()
    ? parts.filter((p) => p.key !== part.key && matchesQuery([p.part_no, p.product_name, p.manufacturer, ...(p.item_oem_numbers || [])], query)).slice(0, 8)
    : [];
  const link = async (target) => {
    setBusy(target.key); setMessage('');
    try {
      const pair = relation === 'needs' ? { a: part.key, b: target.key, relation: 'dependency' }
        : relation === 'usedBy' ? { a: target.key, b: part.key, relation: 'dependency' }
        : { a: part.key, b: target.key, relation };
      const n = await saveItemLinks([pair]);
      queryClientInstance.invalidateQueries({ queryKey: ['parts-for-links'] });
      setMessage(n ? `${ITEM_LINK_KINDS[relation].label}(으)로 연결했습니다: ${label(target)}` : '이미 같은 연결이 있습니다.');
      setQuery('');
      await onLinked?.();
    } catch (err) { setMessage(friendlyError(err) || '연결하지 못했습니다.'); }
    finally { setBusy(''); }
  };
  return <div className="space-y-2 rounded-xl border border-dashed border-[#CFD6DE] p-3">
    <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#5C6672]"><Link2 className="h-3.5 w-3.5" />부품 연결 추가</p>
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="연결 종류">
      {Object.entries(ITEM_LINK_KINDS).map(([k, info]) => <button key={k} type="button" role="radio" aria-checked={relation === k} title={info.hint} onClick={() => setRelation(k)}
        className={'rounded-full border px-2.5 py-1 text-[12px] ' + (relation === k ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] text-[#3F4954] hover:border-[#13406E]')}>{info.label}</button>)}
    </div>
    <p className="text-[11.5px] text-[#8A93A0]">{ITEM_LINK_KINDS[relation].hint}</p>
    <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) { e.preventDefault(); link(results[0]); } }}
      placeholder="연결할 부품 검색 (품번·제품명·정품 번호) — 고르면 바로 연결됩니다" className="h-9 w-full rounded-lg border border-[#E3E6EB] px-3 text-[13px] outline-none focus:border-[#13406E]" />
    {results.length > 0 && <ul className="max-h-56 overflow-auto rounded-lg border border-[#EEF0F3] bg-white">
      {results.map((p) => <li key={p.key}><button type="button" disabled={!!busy} onClick={() => link(p)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-[#F5F7FA] disabled:opacity-50">
        <span className="min-w-0 flex-1 truncate">{label(p)}</span><PartFlagBadgesByKey partKey={p.key} />{busy === p.key && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      </button></li>)}
    </ul>}
    {query.trim() && !results.length && <p className="text-[12px] text-[#8A93A0]">찾는 부품이 없습니다.</p>}
    {message && <p role="status" className="text-[12.5px] text-[#13406E]">{message}</p>}
  </div>;
}
