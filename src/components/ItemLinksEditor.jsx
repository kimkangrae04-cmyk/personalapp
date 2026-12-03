import { confirmDialog } from '@/lib/confirm-dialog';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Link2, X } from 'lucide-react';
import { loadParts } from '@/lib/parts';
import { matchesQuery } from '@/lib/search';
import { ITEM_LINK_KINDS, existingItemLinks, formItemKey } from '@/lib/item-links';
import { PART_LINKS_QUERY, loadCompatibility, unlinkParts } from '@/lib/part-workspace';
import { PartFlagBadgesByKey } from '@/components/PartFlags';
import { friendlyError } from '@/lib/format';

const label = (p) => [p.part_no || '품번 없음', p.manufacturer, p.product_name].filter(Boolean).join(' · ');

/**
 * 매입 품목 하나의 부품 연결(상호 호환 · 형제 · 함께 필요한 부품 · 이 부품이 필요한 부품).
 * 평소에는 접혀 있고 누르면 펼쳐진다. 연결은 매입을 저장할 때 함께 저장된다.
 * value: [{ relation, key, label }]  formItems: 같은 매입 화면의 다른 품목 [{ key, label }]
 */
export default function ItemLinksEditor({ item, value = [], onChange, formItems = [] }) {
  const [open, setOpen] = useState(false);
  const [relation, setRelation] = useState('sibling');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const selfKey = formItemKey(item);
  // 이미 저장된 연결(상대 부품에서 건 것도)과, 같은 매입의 다른 품목에서 건 연결을 함께 보여 준다.
  const { data: edges = [] } = useQuery({ queryKey: PART_LINKS_QUERY, queryFn: loadCompatibility, staleTime: 30_000, enabled: Boolean(selfKey) });
  const { saved, incoming } = useMemo(() => existingItemLinks({ edges, selfKey, selfRef: item.key, formItems }), [edges, selfKey, item.key, formItems]);
  const { data: parts = [] } = useQuery({ queryKey: ['parts-for-links'], queryFn: loadParts, staleTime: 120_000, enabled: open || saved.length > 0 });
  const labelOf = useMemo(() => { const m = new Map(parts.map((p) => [p.key, label(p)])); return (key) => m.get(key) || (() => { try { const [, id, maker] = JSON.parse(key); return [id, maker].filter(Boolean).join(' · '); } catch { return key; } })(); }, [parts]);
  const newKeys = new Set(value.map((l) => l.relation + '|' + l.key));
  const others = [
    ...saved.filter((l) => !newKeys.has(l.relation + '|' + l.key)).map((l) => ({ ...l, label: labelOf(l.key), source: 'saved' })),
    ...incoming.filter((l) => !newKeys.has(l.relation + '|' + l.key)).map((l) => ({ ...l, source: 'form' })),
  ];
  const total = value.length + others.length;
  const unlink = async (l) => {
    if (!(await confirmDialog({ title: `${ITEM_LINK_KINDS[l.relation].label} 연결을 풀까요?`, description: `${l.label}\n양쪽 부품에서 모두 풀립니다.`, confirmLabel: '연결 풀기' }))) return;
    setBusy(l.edgeId); setError('');
    try { await unlinkParts(l.edgeId); } catch (err) { setError(friendlyError(err)); } finally { setBusy(''); }
  };
  const options = useMemo(() => {
    const seen = new Set([selfKey]);
    const out = [];
    for (const f of formItems) if (f.key && f.formRef !== item.key && !seen.has(f.key)) { seen.add(f.key); out.push({ ...f, fromForm: true }); }
    for (const p of parts) if (!seen.has(p.key)) { seen.add(p.key); out.push({ key: p.key, label: label(p), search: [p.part_no, p.product_name, p.manufacturer, ...(p.item_oem_numbers || [])] }); }
    return out;
  }, [parts, formItems, selfKey]);
  const results = query.trim() ? options.filter((o) => matchesQuery(o.search || [o.label], query)).slice(0, 8) : options.filter((o) => o.fromForm).slice(0, 8);
  const add = (o) => {
    if (value.some((l) => l.key === o.key && l.relation === relation) || saved.some((l) => l.key === o.key && l.relation === relation)) return;
    onChange([...value, { relation, key: o.key, label: o.label, ...(o.formRef ? { formRef: o.formRef } : {}) }]);
    setQuery('');
  };

  return <div className="col-span-2 md:col-span-8">
    <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12.5px] font-medium text-[#5C6672] hover:text-[#13406E]">
      {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}<Link2 className="h-3.5 w-3.5" />부품 연결 (호환 · 형제 · 의존)
      {total > 0 && <span className="rounded-full bg-[#13406E] px-1.5 text-[11px] text-white">{total}</span>}
    </button>
    {!open && total > 0 && <span className="ml-1 text-[12px] text-[#8A93A0]">{[...others, ...value].map((l) => ITEM_LINK_KINDS[l.relation].short + ' ' + l.label.split(' · ')[0]).join(', ')}</span>}
    {open && <div className="mt-1.5 space-y-2 rounded-lg border border-[#E6E8EC] bg-white p-2.5">
      {!selfKey && <p className="text-[12px] text-amber-800">품번이나 제품명을 먼저 입력해 주세요.</p>}
      {others.length > 0 && <div className="rounded-md bg-[#F8FAFC] p-2">
        <p className="mb-1 text-[11.5px] font-semibold text-[#5C6672]">이미 연결된 부품</p>
        <ul className="flex flex-wrap gap-1.5">
          {others.map((l) => <li key={l.source + l.relation + l.key} className="inline-flex max-w-full items-center gap-1 rounded-md border border-[#DCE4EE] bg-white px-2 py-1 text-[12px] text-[#13406E]">
            <span className="font-semibold">{ITEM_LINK_KINDS[l.relation].short}</span><span className="truncate">{l.label}</span>
            {l.source === 'form' ? <span className="shrink-0 rounded bg-[#EEF3F9] px-1 text-[10.5px]">이 매입의 다른 품목에서 연결</span>
              : <button type="button" disabled={busy === l.edgeId} onClick={() => unlink(l)} aria-label="연결 풀기" title="연결 풀기" className="opacity-60 hover:opacity-100 disabled:opacity-30"><X className="h-3 w-3" /></button>}
          </li>)}
        </ul>
        {error && <p className="mt-1 text-[12px] text-[#B23B2E]">{error}</p>}
      </div>}
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="연결 종류">
        {Object.entries(ITEM_LINK_KINDS).map(([k, info]) => <button key={k} type="button" role="radio" aria-checked={relation === k} title={info.hint} onClick={() => setRelation(k)}
          className={'rounded-full border px-2.5 py-1 text-[12px] ' + (relation === k ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] text-[#3F4954] hover:border-[#13406E]')}>{info.label}</button>)}
      </div>
      <p className="text-[11.5px] text-[#8A93A0]">{ITEM_LINK_KINDS[relation].hint}</p>
      <div className="relative">
        <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (results[0] && selfKey) add(results[0]); } }} placeholder="연결할 부품 검색 (품번·제품명·정품 번호) — 이 매입의 다른 품목도 고를 수 있습니다"
          className="h-9 w-full rounded-lg border border-[#E3E6EB] px-3 text-[13px] outline-none focus:border-[#13406E]" />
        {results.length > 0 && <ul className="mt-1 max-h-56 overflow-auto rounded-lg border border-[#EEF0F3]">
          {results.map((o) => <li key={o.key}><button type="button" disabled={!selfKey} onClick={() => add(o)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-[#F5F7FA] disabled:opacity-40">
            <span className="min-w-0 flex-1 truncate">{o.label}</span><PartFlagBadgesByKey partKey={o.key} />{o.fromForm && <span className="shrink-0 rounded bg-[#EEF3F9] px-1.5 text-[11px] text-[#13406E]">이 매입</span>}
          </button></li>)}
        </ul>}
        {query.trim() && !results.length && <p className="mt-1 text-[12px] text-[#8A93A0]">찾는 부품이 없습니다. 부품 목록에서 '부품 직접 추가'로 먼저 만들 수 있습니다.</p>}
      </div>
      {value.length > 0 && <ul className="flex flex-wrap gap-1.5">
        {value.map((l, i) => <li key={l.relation + l.key} className="inline-flex max-w-full items-center gap-1 rounded-md bg-[#EEF3F9] px-2 py-1 text-[12px] text-[#13406E]">
          <span className="font-semibold">{ITEM_LINK_KINDS[l.relation].short}</span><span className="truncate">{l.label}</span>
          <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="연결 빼기" className="opacity-70 hover:opacity-100"><X className="h-3 w-3" /></button>
        </li>)}
      </ul>}
    </div>}
  </div>;
}
