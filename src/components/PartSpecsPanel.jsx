import { useState } from 'react';
import { Loader2, Pencil } from 'lucide-react';
import { friendlyError } from '@/lib/format';
import SpecsEditor, { SpecsView } from '@/components/SpecsEditor';
import { savePartSpecs, usePartSpecs } from '@/lib/part-spec-store';
import { specsKey } from '@/lib/part-specs';

/** 부품 상세의 스펙 정보창: 보기 + 편집 */
export default function PartSpecsPanel({ part }) {
  const all = usePartSpecs();
  const stored = all.get(part.key);
  const specs = stored?.specs || [];
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(specs);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const start = () => { setDraft(specs); setEditing(true); setMessage(''); };
  const save = async () => {
    setBusy(true); setMessage('');
    try {
      await savePartSpecs(part.key, draft, stored);
      setEditing(false);
      setMessage('저장했습니다.');
    } catch (err) { setMessage(friendlyError(err) || '저장하지 못했습니다.'); }
    finally { setBusy(false); }
  };
  return <section className="rounded-xl border border-[#E6E8EC] p-3.5">
    <div className="mb-2 flex items-center gap-2">
      <h3 className="font-semibold">스펙</h3>
      {!editing && <button type="button" onClick={start} className="inline-flex items-center gap-1 text-[12.5px] text-[#13406E] underline"><Pencil className="h-3.5 w-3.5" />{specs.length ? '스펙 수정' : '스펙 추가'}</button>}
      {message && <span role="status" className="text-[12px] text-[#6B7684]">{message}</span>}
    </div>
    {editing ? <div className="space-y-2">
      <SpecsEditor value={draft} onChange={setDraft} disabled={busy} />
      <div className="flex gap-2">
        <button type="button" disabled={busy || specsKey(draft) === specsKey(specs)} onClick={save} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-4 py-2 text-[13px] text-white disabled:opacity-40">{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}스펙 저장</button>
        <button type="button" disabled={busy} onClick={() => setEditing(false)} className="rounded-lg border px-3 py-2 text-[13px] text-[#6B7684]">취소</button>
      </div>
    </div> : <SpecsView specs={specs} />}
  </section>;
}
