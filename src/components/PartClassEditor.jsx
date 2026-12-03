import { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Sparkles } from 'lucide-react';
import { friendlyError } from '@/lib/format';
import { facetKey } from '@/lib/part-facets';
import { classValue, combinedSuggestion, ensureFacet, savePartClasses, useClassExamples, useFacetList, usePartClasses } from '@/lib/part-class';

export const chipClass = (on) =>
  'rounded-full border px-2.5 py-1 text-[12.5px] transition ' +
  (on ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] bg-white text-[#3F4954] hover:border-[#13406E] hover:text-[#13406E]');

function AddOwn({ kind, placeholder, onAdded, disabled }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { const f = await ensureFacet(kind, text); if (f) onAdded(f.name); setText(''); } finally { setBusy(false); }
  };
  return <div className="flex items-center gap-1.5">
    <input value={text} disabled={disabled || busy} onChange={(e) => setText(e.target.value)} placeholder={placeholder}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
      className="h-8 min-w-0 flex-1 rounded-lg border border-[#DDE1E7] bg-white px-2.5 text-[13px] outline-none focus:border-[#13406E]" />
    <button type="button" disabled={disabled || busy || !text.trim()} onClick={add} className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#13406E] px-2.5 text-[12.5px] text-[#13406E] disabled:opacity-40"><Plus className="h-3.5 w-3.5" />직접 입력 추가</button>
  </div>;
}

/**
 * 부품 상세의 분류 편집: 부품 종류(하나) + 장착 부위(여러 개).
 * 부품명에서 자동 제안하고, 목록에 없는 이름은 직접 입력해 새로 등록한다.
 */
export default function PartClassEditor({ part }) {
  const facets = useFacetList();
  const classes = usePartClasses();
  const stored = classValue(classes.get(part.key), facets);
  const [draft, setDraft] = useState(stored);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const storedKey = JSON.stringify(stored);
  useEffect(() => { setDraft(JSON.parse(storedKey)); }, [storedKey]);
  const dirty = JSON.stringify(draft) !== storedKey;
  const types = facets.filter((f) => f.kind === 'type');
  const systems = facets.filter((f) => f.kind === 'system');
  const has = (list, name) => list.some((n) => facetKey(n) === facetKey(name));
  const examples = useClassExamples();
  const suggestion = useMemo(() => combinedSuggestion(part, facets, examples), [part, facets, examples]);
  const newSystems = suggestion.systems.filter((n) => !has(draft.systems, n));
  const canApply = (suggestion.type && facetKey(suggestion.type) !== facetKey(draft.type)) || newSystems.length > 0;
  const toggleSystem = (name) => setDraft((d) => ({ ...d, systems: has(d.systems, name) ? d.systems.filter((n) => facetKey(n) !== facetKey(name)) : [...d.systems, name] }));

  const save = async () => {
    setSaving(true); setMessage('');
    try {
      await savePartClasses([{ key: part.key, ...draft }], classes);
      setMessage('저장했습니다.');
    } catch (err) { setMessage(friendlyError(err) || '저장하지 못했습니다.'); }
    finally { setSaving(false); }
  };

  return <div className="space-y-3">
    <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#5C6672]">부품 분류 {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#13406E]" />}</div>
    {canApply && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#EEF3F9] px-3 py-2 text-[12.5px]">
      <Sparkles className="h-3.5 w-3.5 text-[#13406E]" /><span className="text-[#6B7684]">자동 제안</span>
      <span className="font-medium">{[suggestion.type, newSystems.join(' · ')].filter(Boolean).join(' / ')}</span>
      <button type="button" disabled={saving} onClick={() => setDraft((d) => ({ type: suggestion.type || d.type, systems: [...d.systems, ...newSystems] }))} className="ml-auto rounded-md bg-white px-2.5 py-1 text-[12px] font-medium text-[#13406E] shadow-sm">제안대로 적용</button>
      {suggestion.learned && suggestion.basis.length > 0 && <span className="w-full text-[11.5px] text-[#8A93A0]">비슷한 부품: {suggestion.basis.join(', ')}</span>}
    </div>}
    <div className="space-y-1.5">
      <p className="text-[12px] text-[#8A93A0]">부품 종류 · 하나 선택</p>
      <div className="flex flex-wrap gap-1.5">{types.map((f) => { const on = facetKey(f.name) === facetKey(draft.type); return <button key={f.id} type="button" disabled={saving} aria-pressed={on} className={chipClass(on)} onClick={() => setDraft((d) => ({ ...d, type: on ? '' : f.name }))}>{f.name}</button>; })}
        {draft.type && !types.some((f) => facetKey(f.name) === facetKey(draft.type)) && <span className={chipClass(true)}>{draft.type}</span>}</div>
      <AddOwn kind="type" disabled={saving} placeholder="목록에 없는 종류 (예: 스프링 핀)" onAdded={(name) => setDraft((d) => ({ ...d, type: name }))} />
    </div>
    <div className="space-y-1.5">
      <p className="text-[12px] text-[#8A93A0]">장착 부위 · 여러 개 선택 가능</p>
      <div className="flex flex-wrap gap-1.5">{systems.map((f) => { const on = has(draft.systems, f.name); return <button key={f.id} type="button" disabled={saving} aria-pressed={on} className={chipClass(on)} onClick={() => toggleSystem(f.name)}>{f.name}</button>; })}</div>
      <AddOwn kind="system" disabled={saving} placeholder="목록에 없는 부위 (예: 선루프)" onAdded={(name) => setDraft((d) => ({ ...d, systems: has(d.systems, name) ? d.systems : [...d.systems, name] }))} />
    </div>
    <div className="flex items-center gap-2">
      <button type="button" disabled={saving || !dirty} onClick={save} className="rounded-lg bg-[#13406E] px-4 py-2 text-[13px] text-white disabled:opacity-40">분류 저장</button>
      {dirty && <button type="button" disabled={saving} onClick={() => setDraft(stored)} className="rounded-lg border px-3 py-2 text-[13px] text-[#6B7684]">되돌리기</button>}
      {message && <span role="status" className="text-[12.5px] text-[#6B7684]">{message}</span>}
    </div>
  </div>;
}
