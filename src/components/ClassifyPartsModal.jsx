import { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import WorkspaceModal from '@/components/WorkspaceModal';
import { friendlyError } from '@/lib/format';
import { facetKey } from '@/lib/part-facets';
import { matchesQuery } from '@/lib/search';
import { PartFlagBadgesByKey } from '@/components/PartFlags';
import { combinedSuggestion, ensureFacet, savePartClasses, useFacetList, usePartClasses } from '@/lib/part-class';

const MODES = [['noType', '종류 없음'], ['noSystem', '부위 없음'], ['all', '전체']];
const btn = 'rounded-lg border px-3 py-1.5 text-[13px] disabled:opacity-40';

/** 분류 안 된 부품을 모아 자동 제안을 적용하거나, 여러 개에 종류·부위를 한 번에 지정한다. */
export default function ClassifyPartsModal({ parts, onClose }) {
  const facets = useFacetList();
  const classes = usePartClasses();
  const [mode, setMode] = useState('noType');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(new Set());
  const [typeText, setTypeText] = useState('');
  const [systemText, setSystemText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  // 학습 예시: 이미 분류된 부품(방금 이 화면에서 분류한 것 포함)
  const examples = useMemo(() => parts.map((p) => {
    const c = classes.get(p.key);
    return c && (c.type || c.systems.length) ? { key: p.key, name: p.product_name, number: p.part_no, manufacturer: p.manufacturer, type: c.type, systems: c.systems } : null;
  }).filter(Boolean), [parts, classes]);
  const rows = useMemo(() => parts.map((part) => {
    const stored = classes.get(part.key);
    const value = stored ? { type: stored.type || '', systems: stored.systems || [] } : { type: part.class_type || '', systems: part.class_systems || [] };
    const s = combinedSuggestion(part, facets, examples);
    const has = (name) => value.systems.some((n) => facetKey(n) === facetKey(name));
    const suggest = { type: !value.type && s.type ? s.type : '', systems: s.systems.filter((n) => !has(n)), basis: s.learned ? s.basis : [] };
    return { part, value, suggest, hasSuggest: !!suggest.type || suggest.systems.length > 0 };
  }), [parts, facets, examples, classes]);
  const visible = rows.filter(({ part, value }) =>
    (mode === 'all' || (mode === 'noType' ? !value.type : !value.systems.length)) &&
    (!query.trim() || matchesQuery([part.part_no, part.product_name, part.manufacturer, ...(part.oem_numbers || [])], query)));
  const chosen = rows.filter((r) => selected.has(r.part.key));
  const toggle = (key) => setSelected((prev) => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });

  const run = async (entries, done) => {
    if (!entries.length) return;
    setBusy(true); setMessage('');
    try {
      const { saved } = await savePartClasses(entries, classes);
      setMessage(`${saved}개 부품의 분류를 저장했습니다.`);
      done?.();
    } catch (err) { setMessage(friendlyError(err) || '저장하지 못했습니다.'); }
    finally { setBusy(false); }
  };
  const uniq = (list) => { const seen = new Set(); return list.filter((n) => { const k = facetKey(n); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  const applySuggestions = (list) => run(list.filter((r) => r.hasSuggest).map((r) => ({ key: r.part.key, type: r.value.type || r.suggest.type, systems: uniq([...r.value.systems, ...r.suggest.systems]) })));
  const setType = async () => { const f = await ensureFacet('type', typeText); if (f) run(chosen.map((r) => ({ key: r.part.key, type: f.name, systems: r.value.systems })), () => setTypeText('')); };
  const addSystem = async () => { const f = await ensureFacet('system', systemText); if (f) run(chosen.map((r) => ({ key: r.part.key, type: r.value.type, systems: uniq([...r.value.systems, f.name]) })), () => setSystemText('')); };
  const clearSystems = () => run(chosen.map((r) => ({ key: r.part.key, type: r.value.type, systems: [] })));

  return <WorkspaceModal open onClose={onClose} title="분류 정리" description="분류가 비어 있는 부품을 모았습니다. 부품명으로 만든 자동 제안을 적용하거나, 여러 개를 체크해 종류·부위를 한 번에 지정하세요. 목록에 없는 이름을 입력하면 새 분류로 등록됩니다.">
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-xl border border-[#E1E5EA] bg-white p-1">{MODES.map(([k, label]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => { setMode(k); setSelected(new Set()); }} className={'rounded-lg px-3 py-1 text-[13px] ' + (mode === k ? 'bg-[#13406E] text-white' : 'text-[#5C6672]')}>{label}</button>)}</div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="품번·제품명 검색" className="h-9 w-52 rounded-lg border px-3 text-sm outline-none focus:border-[#13406E]" />
        <span className="ml-auto text-[12.5px] text-[#6B7684]">{visible.length}종 · 선택 {chosen.length}종</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F5F7FA] p-2">
        <button type="button" className={btn} disabled={busy} onClick={() => setSelected(new Set(visible.filter((r) => r.hasSuggest).map((r) => r.part.key)))}>제안 있는 부품 모두 선택</button>
        <button type="button" className={btn} disabled={busy} onClick={() => setSelected(new Set(visible.map((r) => r.part.key)))}>모두 선택</button>
        <button type="button" className={btn} disabled={busy || !chosen.length} onClick={() => setSelected(new Set())}>선택 해제</button>
        <button type="button" disabled={busy || !chosen.some((r) => r.hasSuggest)} onClick={() => applySuggestions(chosen)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-[#13406E] px-3 py-1.5 text-[13px] text-white disabled:opacity-40"><Sparkles className="h-3.5 w-3.5" />선택한 부품에 제안 적용</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex items-center gap-1.5">
          <input list="tm-classify-types" value={typeText} disabled={busy} onChange={(e) => setTypeText(e.target.value)} placeholder="종류 고르기 또는 직접 입력" className="h-9 min-w-0 flex-1 rounded-lg border px-3 text-sm outline-none focus:border-[#13406E]" />
          <datalist id="tm-classify-types">{facets.filter((f) => f.kind === 'type').map((f) => <option key={f.id} value={f.name} />)}</datalist>
          <button type="button" className={btn + ' border-[#13406E] text-[#13406E]'} disabled={busy || !chosen.length || !typeText.trim()} onClick={setType}>종류 지정</button>
        </div>
        <div className="flex items-center gap-1.5">
          <input list="tm-classify-systems" value={systemText} disabled={busy} onChange={(e) => setSystemText(e.target.value)} placeholder="부위 고르기 또는 직접 입력" className="h-9 min-w-0 flex-1 rounded-lg border px-3 text-sm outline-none focus:border-[#13406E]" />
          <datalist id="tm-classify-systems">{facets.filter((f) => f.kind === 'system').map((f) => <option key={f.id} value={f.name} />)}</datalist>
          <button type="button" className={btn + ' border-[#13406E] text-[#13406E]'} disabled={busy || !chosen.length || !systemText.trim()} onClick={addSystem}>부위 추가</button>
          <button type="button" className={btn} disabled={busy || !chosen.length} onClick={clearSystems}>부위 비우기</button>
        </div>
      </div>
      {message && <p role="status" className="rounded-lg bg-[#EEF3F9] p-2.5 text-[13px]">{message}</p>}
      <div className="max-h-[50vh] overflow-y-auto rounded-xl border">
        {!visible.length ? <p className="py-12 text-center text-sm text-[#8A93A0]">{mode === 'all' ? '부품이 없습니다.' : '모두 분류되어 있습니다.'}</p> :
          visible.map(({ part, value, suggest, hasSuggest }) => <label key={part.key} className="flex cursor-pointer items-start gap-3 border-b px-3 py-2.5 last:border-b-0 hover:bg-[#F8FAFC]">
            <input type="checkbox" className="mt-1" checked={selected.has(part.key)} onChange={() => toggle(part.key)} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium">{part.product_name || part.part_no || '-'}</p>
              <p className="truncate text-[12px] text-[#8A93A0]">{[part.part_no, part.manufacturer].filter(Boolean).join(' · ') || '-'}</p><PartFlagBadgesByKey partKey={part.key} className="mt-0.5" />
              <div className="mt-1 flex flex-wrap gap-1 text-[11.5px]">{value.type && <span className="rounded bg-[#EEF3F9] px-1.5 py-0.5 text-[#13406E]">{value.type}</span>}{value.systems.map((n) => <span key={n} className="rounded bg-[#F1F3F5] px-1.5 py-0.5 text-[#5C6672]">{n}</span>)}</div>
            </div>
            {hasSuggest && <div className="flex shrink-0 items-center gap-1.5 text-[12px]">
              <span className="text-[#6B7684]" title={suggest.basis.length ? '비슷한 부품: ' + suggest.basis.join(', ') : undefined}>제안: {[suggest.type, ...suggest.systems].filter(Boolean).join(' · ')}{suggest.basis.length > 0 && <span className="ml-1 text-[#98A1AC]">(비슷한 부품 기준)</span>}</span>
              <button type="button" disabled={busy} onClick={(e) => { e.preventDefault(); applySuggestions(rows.filter((r) => r.part.key === part.key)); }} className="rounded-md border border-[#13406E] px-2 py-1 text-[12px] text-[#13406E] disabled:opacity-40">적용</button>
            </div>}
          </label>)}
      </div>
    </div>
  </WorkspaceModal>;
}
