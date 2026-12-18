import { confirmDialog } from '@/lib/confirm-dialog';
import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import WorkspaceModal from '@/components/WorkspaceModal';
import CautionGroupsEditor from '@/components/CautionGroupsEditor';
import { useCautionGroups } from '@/lib/caution-groups';
import { friendlyError } from '@/lib/format';
import { FACET_KINDS, findFacet, parseKeywords } from '@/lib/part-facets';
import { deleteFacet, ensureFacet, renameFacet, updateFacet, useFacetList } from '@/lib/part-class';

const iconBtn = 'flex h-7 w-7 items-center justify-center rounded-md text-[#5C6672] hover:bg-[#EEF3F9] hover:text-[#13406E] disabled:opacity-30';

function Row({ facet, index, list, busy, run }) {
  const [name, setName] = useState(facet.name);
  const [keywords, setKeywords] = useState((facet.keywords || []).join(', '));
  const saveName = () => {
    const next = name.trim();
    if (!next || next === facet.name) { setName(facet.name); return; }
    const dup = findFacet(list, facet.kind, next);
    if (dup && dup.id !== facet.id) { setName(facet.name); run(async () => { throw new Error(`"${next}"은(는) 이미 있습니다.`); }); return; }
    run(() => renameFacet(facet, next));
  };
  const saveKeywords = () => {
    const next = parseKeywords(keywords);
    if (JSON.stringify(next) !== JSON.stringify(facet.keywords || [])) run(() => updateFacet(facet.id, { keywords: next }));
  };
  const move = (delta) => {
    if (!list[index + delta]) return;
    const next = [...list];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    run(async () => { for (let i = 0; i < next.length; i++) if (Number(next[i].sort_order) !== i) await updateFacet(next[i].id, { sort_order: i }); });
  };
  const remove = async () => { if (await confirmDialog({ title: `"${facet.name}"을(를) 지울까요?`, description: '이 분류가 붙은 부품에서도 빠집니다.', confirmLabel: '지우기' })) run(() => deleteFacet(facet)); };
  return <div className="grid grid-cols-[1fr_auto] gap-2 rounded-xl border border-[#E6E8EC] p-2 sm:grid-cols-[160px_1fr_auto]">
    <input aria-label="이름" value={name} disabled={busy} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="h-8 rounded-lg border px-2.5 text-[13.5px] font-medium outline-none focus:border-[#13406E]" />
    <input aria-label="자동 제안 키워드" value={keywords} disabled={busy} onChange={(e) => setKeywords(e.target.value)} onBlur={saveKeywords} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} placeholder="자동 제안 키워드 (쉼표로 구분)" className="order-3 col-span-2 h-8 rounded-lg border px-2.5 text-[12.5px] outline-none focus:border-[#13406E] sm:order-none sm:col-span-1" />
    <div className="flex items-center">
      <button type="button" className={iconBtn} disabled={busy || index === 0} onClick={() => move(-1)} aria-label="위로"><ArrowUp className="h-4 w-4" /></button>
      <button type="button" className={iconBtn} disabled={busy || index === list.length - 1} onClick={() => move(1)} aria-label="아래로"><ArrowDown className="h-4 w-4" /></button>
      <button type="button" className={iconBtn + ' hover:text-[#B23B2E]'} disabled={busy} onClick={remove} aria-label="지우기"><Trash2 className="h-4 w-4" /></button>
    </div>
  </div>;
}

/** 부품 종류 · 장착 부위 목록 관리 */
export default function FacetManagerModal({ onClose, initialKind = 'type' }) {
  const facets = useFacetList();
  const cautions = useCautionGroups();
  const [kind, setKind] = useState(initialKind);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = facets.filter((f) => f.kind === kind);
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (err) { setError(friendlyError(err) || err.message); } finally { setBusy(false); } };
  const add = () => newName.trim() && run(async () => { await ensureFacet(kind, newName); setNewName(''); });
  return <WorkspaceModal open onClose={onClose} title="부품 분류 관리" description={kind === 'caution' ? '현장에서 조달할 때 조심해야 할 부품만 묶고, 묶음마다 주의사항·확인 항목·사진을 한 번만 적습니다. 위젯의 실무자 모드에서 보입니다.' : '부품 종류(볼트·너트…)와 장착 부위(엔진·휠…) 목록입니다. 키워드는 부품명에서 분류를 자동 제안할 때 씁니다. 이름을 바꾸면 그 분류가 붙은 부품에도 반영됩니다.'}>
    <div className="space-y-3">
      <div className="inline-flex rounded-xl border border-[#E1E5EA] bg-white p-1">
        {Object.entries(FACET_KINDS).map(([k, label]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={'rounded-lg px-4 py-1.5 text-[13px] font-medium ' + (kind === k ? 'bg-[#13406E] text-white' : 'text-[#5C6672]')}>{label} <span className="opacity-70">{facets.filter((f) => f.kind === k).length}</span></button>)}
        <button type="button" aria-pressed={kind === 'caution'} onClick={() => setKind('caution')} className={'rounded-lg px-4 py-1.5 text-[13px] font-medium ' + (kind === 'caution' ? 'bg-[#9A5B00] text-white' : 'text-[#7A4B00]')}>현장 주의 묶음 <span className="opacity-70">{cautions.length}</span></button>
      </div>
      {kind === 'caution' ? <CautionGroupsEditor /> : <>
      <div className="flex items-center gap-2">
        <input value={newName} disabled={busy} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={kind === 'type' ? '새 부품 종류 (예: 스프링 핀)' : '새 장착 부위 (예: 선루프)'} className="h-10 flex-1 rounded-lg border px-3 text-sm outline-none focus:border-[#13406E]" />
        <button type="button" disabled={busy || !newName.trim()} onClick={add} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#13406E] px-4 text-sm text-white disabled:opacity-40"><Plus className="h-4 w-4" />추가</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="space-y-1.5">
        {list.map((f, i) => <Row key={f.id + f.name + (f.keywords || []).join()} facet={f} index={i} list={list} busy={busy} run={run} />)}
        {!list.length && <p className="py-6 text-center text-sm text-[#8A93A0]">목록이 비어 있습니다.</p>}
      </div>
      </>}
    </div>
  </WorkspaceModal>;
}
