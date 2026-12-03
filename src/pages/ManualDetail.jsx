import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, Check, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { DEFAULT_KINDS, KIND_HINTS, NECESSITY, WORK_KIND, deleteManual, emptyManualPart, manualTitle, necessityOf, optionNames, saveManual, setManualPartPhoto, useManualOptions, useManuals } from '@/lib/manuals';
import { loadParts } from '@/lib/parts';
import { matchesQuery } from '@/lib/search';
import { confirmDialog } from '@/lib/confirm-dialog';
import { friendlyError, num } from '@/lib/format';
import PartDetailModal from '@/components/PartDetailModal';
import { PartFlagIconsByKey } from '@/components/PartFlags';
import ManualPartPhoto from '@/components/ManualPartPhoto';

const field = 'h-10 w-full rounded-lg border border-[#DDE1E7] bg-white px-3 text-[14px] outline-none focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10';
const partLabel = (p) => [p.part_no || '품번 없음', p.manufacturer, p.product_name].filter(Boolean).join(' · ');

/** 선택지 칩 + '직접 입력'. 직접 입력한 값은 저장할 때 선택지로 기록된다. */
function OptionPicker({ label, options, value, onChange, placeholder, hints = {} }) {
  const custom = value && !options.includes(value);
  const [typing, setTyping] = useState(custom);
  return <fieldset>
    <legend className="mb-2 text-[13px] font-semibold text-[#3F4954]">{label}</legend>
    <div className="flex flex-wrap gap-2">
      {options.map((o) => <button key={o} type="button" title={hints[o] || ''} onClick={() => { setTyping(false); onChange(o); }} className={'rounded-full border px-3.5 py-1.5 text-[13px] ' + (value === o && !typing ? 'border-[#13406E] bg-[#13406E] text-white' : 'border-[#DDE1E7] bg-white text-[#3F4954] hover:border-[#13406E]')}>{o}</button>)}
      <button type="button" onClick={() => { setTyping(true); if (!custom) onChange(''); }} className={'inline-flex items-center gap-1 rounded-full border border-dashed px-3.5 py-1.5 text-[13px] ' + (typing ? 'border-[#13406E] bg-[#EEF3F9] text-[#13406E]' : 'border-[#CFD6DE] text-[#5C6672] hover:border-[#13406E]')}><Plus className="h-3.5 w-3.5" />직접 입력</button>
    </div>
    {typing && <input autoFocus value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={field + ' mt-2 max-w-sm'} />}
    {typing && <p className="mt-1 text-[12px] text-[#8A93A0]">저장하면 다음부터 선택지에 나옵니다.</p>}
    {!typing && hints[value] && <p className="mt-1.5 text-[12px] text-[#8A93A0]">{hints[value]}</p>}
  </fieldset>;
}

/** 작업 종류 매뉴얼의 부품: 검색해서 담고, 필요도·이유·필요 수량·적정 재고를 적는다. */
function PartsEditor({ value, onChange, parts }) {
  const [query, setQuery] = useState('');
  const have = new Set(value.map((p) => p.part_key));
  const results = query.trim() ? parts.filter((p) => !have.has(p.key) && matchesQuery([p.part_no, p.product_name, p.manufacturer, ...(p.item_oem_numbers || []), ...(p.names || [])], query)).slice(0, 8) : [];
  const update = (i, patch) => onChange(value.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const move = (i, d) => { const next = [...value]; const [x] = next.splice(i, 1); next.splice(i + d, 0, x); onChange(next); };
  return <section className="space-y-3">
    <div><h3 className="text-[15px] font-semibold">이 작업에 들어가는 부품</h3><p className="text-[12.5px] text-[#8A93A0]">부품마다 필요도를 고르고, 왜 그런지 이유를 적어 주세요. 조건적이면 어떤 조건인지 적으면 처음 보는 사람도 판단할 수 있습니다.</p></div>
    <div className="relative">
      <label className="flex items-center gap-2 rounded-xl border bg-white px-3 py-2.5"><Search className="h-4 w-4 text-[#8A93A0]" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="부품 검색해서 추가 (품번 · 정품 번호 · 품명 · 제조사)" className="w-full bg-transparent text-sm outline-none" /></label>
      {query.trim() && <ul className="mt-1 max-h-64 overflow-auto rounded-xl border bg-white">
        {results.map((p) => <li key={p.key}><button type="button" onClick={() => { onChange([...value, emptyManualPart(p)]); setQuery(''); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[#F5F7FA]"><Plus className="h-3.5 w-3.5 text-[#13406E]" /><span className="min-w-0 flex-1 truncate">{partLabel(p)}</span></button></li>)}
        {!results.length && <li className="p-3 text-[12.5px] text-[#8A93A0]">찾는 부품이 없습니다. 부품 목록에서 '부품 직접 추가'로 먼저 만들 수 있습니다.</li>}
      </ul>}
    </div>
    {!value.length ? <p className="rounded-xl border border-dashed p-6 text-center text-[13px] text-[#8A93A0]">아직 부품이 없습니다. 위에서 검색해 추가하세요.</p>
      : <ol className="space-y-2.5">{value.map((p, i) => <li key={p.part_key} className={'rounded-xl border border-[#E6E8EC] border-l-[6px] p-3 ' + necessityOf(p.necessity).bar + ' ' + necessityOf(p.necessity).tint}>
        <div className="flex items-start gap-3">
          <ManualPartPhoto partKey={p.part_key} label={partLabel(p)} value={p.photo_url || ''} onChange={(url) => update(i, { photo_url: url })} />
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[12px] font-semibold text-[#13406E] ring-1 ring-[#DCE4EE]">{i + 1}</span>
          <p className="min-w-0 flex-1 text-[14px] font-medium text-[#16202A]">{partLabel(p)}<span className={'ml-2 rounded-md px-2 py-0.5 align-middle text-[11.5px] font-medium ' + necessityOf(p.necessity).className}>{necessityOf(p.necessity).label}</span></p>
          <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-[#98A1AC] disabled:opacity-30" aria-label="위로"><ArrowUp className="h-4 w-4" /></button>
          <button type="button" disabled={i === value.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-[#98A1AC] disabled:opacity-30" aria-label="아래로"><ArrowDown className="h-4 w-4" /></button>
          <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="rounded p-1 text-[#B6BDC7] hover:text-[#C0392B]" aria-label="부품 빼기"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="필요도">
          {NECESSITY.map((n) => <button key={n.id} type="button" role="radio" aria-checked={p.necessity === n.id} title={n.hint} onClick={() => update(i, { necessity: n.id })} className={'rounded-full border px-3 py-1 text-[12.5px] ' + (p.necessity === n.id ? n.className + ' border-transparent' : 'bg-white ' + n.soft)}>{n.label}</button>)}
          <span className="self-center text-[11.5px] text-[#8A93A0]">{necessityOf(p.necessity).hint}</span>
        </div>
        <div className="mt-2.5 grid gap-2 sm:grid-cols-[120px_120px_1fr]">
          <label className="text-[12px] text-[#6B7684]">필요 수량<input inputMode="decimal" value={p.quantity} onChange={(e) => update(i, { quantity: e.target.value.replace(/[^\d.]/g, '') })} placeholder="예: 2" className={field + ' mt-0.5 text-right'} /></label>
          <label className="text-[12px] text-[#6B7684]">적정 재고<input inputMode="decimal" value={p.safety_stock} onChange={(e) => update(i, { safety_stock: e.target.value.replace(/[^\d.]/g, '') })} placeholder="예: 4" className={field + ' mt-0.5 text-right'} /></label>
          <label className="text-[12px] text-[#6B7684]">이유 (왜 필요한지 · 어떤 조건에서 필요한지)<textarea value={p.reason} onChange={(e) => update(i, { reason: e.target.value })} rows={2} placeholder="예: 보링하면 피스톤 지름이 커져서 오버사이즈 피스톤으로 반드시 바꿔야 함" className="mt-0.5 w-full rounded-lg border border-[#DDE1E7] px-3 py-2 text-[13.5px] outline-none focus:border-[#13406E]" /></label>
        </div>
      </li>)}</ol>}
  </section>;
}

/** 매뉴얼 보기 */
function ManualView({ manual, parts, onPart }) {
  const [photoError, setPhotoError] = useState('');
  const changePhoto = async (key, url) => { setPhotoError(''); try { await setManualPartPhoto(manual, key, url); } catch (err) { setPhotoError(friendlyError(err) || '사진을 저장하지 못했습니다.'); throw err; } };
  const isWork = manual.kind === WORK_KIND;
  const rows = manual.parts || [];
  const order = (id) => NECESSITY.findIndex((n) => n.id === id);
  const sorted = [...rows].sort((a, b) => order(a.necessity) - order(b.necessity));
  return <div className="space-y-5">
    <div className="rounded-2xl border border-[#E6E8EC] bg-white p-5">
      <span className="rounded-md bg-[#EEF3F9] px-2 py-0.5 text-[12px] font-medium text-[#13406E]">{manual.kind}</span>
      <h1 className="mt-2 text-[24px] font-semibold leading-snug text-[#16202A]">{manualTitle(manual)}</h1>
      {manual.summary && <p className="mt-1.5 text-[15px] text-[#3F4954]">{manual.summary}</p>}
      {manual.body ? <div className="mt-4 whitespace-pre-wrap border-t border-[#EEF0F3] pt-4 text-[14px] leading-relaxed text-[#16202A]">{manual.body}</div> : null}
    </div>
    {isWork && <section className="rounded-2xl border border-[#E6E8EC] bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-[17px] font-semibold">들어가는 부품 {num(rows.length)}종</h2>
        <div className="flex flex-wrap gap-1.5">{NECESSITY.map((n) => { const c = rows.filter((p) => p.necessity === n.id).length; return c ? <span key={n.id} className={'rounded-md px-2 py-0.5 text-[11.5px] font-medium ' + n.className}>{n.label} {c}</span> : null; })}</div></div>
      {!rows.length ? <p className="mt-3 text-[13px] text-[#8A93A0]">등록된 부품이 없습니다.</p> : <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
        <thead className="bg-[#FAFBFC] text-xs text-[#6B7684]"><tr>{['필요도', '사진', '부품', '필요 수량', '적정 재고', '이유'].map((t) => <th key={t} className="px-3 py-2 text-left font-medium">{t}</th>)}</tr></thead>
        <tbody>{sorted.map((p) => { const n = necessityOf(p.necessity); const match = parts.find((x) => x.key === p.part_key); return <tr key={p.part_key} className={'border-t align-top ' + n.tint}>
          <td className={'whitespace-nowrap border-l-[6px] px-3 py-2.5 ' + n.bar}><span className={'rounded-md px-2 py-0.5 text-[12px] font-semibold ' + n.className}>{n.label}</span></td>
          <td className="px-3 py-2.5"><ManualPartPhoto partKey={p.part_key} label={partLabel(p)} value={p.photo_url || ''} onChange={(url) => changePhoto(p.part_key, url)} /></td>
          <td className="px-3 py-2.5">{match ? <><button type="button" onClick={() => onPart(match)} className="text-left"><span className="font-medium text-[#13406E] underline">{p.part_no || '품번 없음'}</span> · {p.manufacturer || '-'}<span className="block text-[12.5px] text-[#3F4954]">{p.product_name}</span></button><PartFlagIconsByKey partKey={match.key} className="mt-1 flex" /></> : <span>{partLabel(p)}<span className="block text-[11.5px] text-[#8A93A0]">부품 목록에 없는 부품</span></span>}</td>
          <td className="px-3 py-2.5 tabular-nums">{p.quantity ? num(Number(p.quantity)) + '개' : ''}</td>
          <td className="px-3 py-2.5 tabular-nums">{p.safety_stock ? num(Number(p.safety_stock)) + '개' : ''}</td>
          <td className="max-w-[420px] whitespace-pre-wrap px-3 py-2.5 text-[13px] leading-relaxed text-[#16202A]">{p.reason}</td>
        </tr>; })}</tbody>
      </table></div>}
      {photoError && <p role="alert" className="mt-2 text-[12.5px] text-[#B23B2E]">{photoError}</p>}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-[#6B7684]">{NECESSITY.map((n) => <span key={n.id} className="inline-flex items-center gap-1.5"><span className={'inline-block h-3 w-3 rounded-sm ' + n.className} />{n.label}: {n.hint}</span>)}</div>
      <p className="mt-1 text-[11.5px] text-[#8A93A0]">사진을 누르면 이 매뉴얼에 보일 사진을 고르거나 새로 올릴 수 있습니다.</p>
    </section>}
  </div>;
}

export default function ManualDetail() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const { data: manuals = [], isLoading } = useManuals();
  const options = useManualOptions();
  const { data: parts = [] } = useQuery({ queryKey: ['parts-for-links'], queryFn: loadParts, staleTime: 120_000 });
  const manual = isNew ? null : manuals.find((m) => m.id === id);
  const [editing, setEditing] = useState(isNew);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const kinds = useMemo(() => optionNames('kind', options, manuals, DEFAULT_KINDS), [options, manuals]);
  const workTypes = useMemo(() => optionNames('work_type', options, manuals), [options, manuals]);

  useEffect(() => {
    if (isNew) setDraft((d) => d || { kind: WORK_KIND, title: '', work_type: '', summary: '', body: '', parts: [] });
  }, [isNew]);
  const startEdit = () => { setDraft({ kind: manual.kind, title: manual.title || '', work_type: manual.work_type || '', summary: manual.summary || '', body: manual.body || '', parts: manual.parts || [] }); setError(''); setEditing(true); };
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const save = async () => {
    setBusy(true); setError('');
    try {
      const saved = await saveManual(draft, isNew ? undefined : id);
      setEditing(false);
      if (isNew && saved?.id) navigate('/manuals/' + saved.id, { replace: true });
    } catch (err) { setError(friendlyError(err) || '저장하지 못했습니다.'); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: `"${manualTitle(manual)}" 매뉴얼을 삭제할까요?`, description: '삭제하면 되돌릴 수 없습니다.', confirmLabel: '삭제' }))) return;
    try { await deleteManual(manual.id); navigate('/manuals'); } catch (err) { setError(friendlyError(err)); }
  };

  if (!isNew && isLoading) return <p className="flex items-center gap-2 text-sm text-[#6B7684]"><Loader2 className="h-4 w-4 animate-spin" />불러오는 중입니다</p>;
  if (!isNew && !manual) return <div className="space-y-3"><Link to="/manuals" className="text-sm text-[#13406E] underline">매뉴얼 목록</Link><p className="text-sm text-[#6B7684]">매뉴얼을 찾지 못했습니다. 삭제되었을 수 있습니다.</p></div>;

  const isWork = draft?.kind === WORK_KIND;
  return <div className="space-y-5 pb-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Link to="/manuals" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#6B7684] hover:text-[#13406E]"><ArrowLeft className="h-3.5 w-3.5" /> 매뉴얼 목록</Link>
      {!editing && manual && <div className="flex gap-2">
        <button type="button" onClick={remove} className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-[13px] text-[#B23B2E] hover:bg-[#FDF2F2]"><Trash2 className="h-4 w-4" />삭제</button>
        <button type="button" onClick={startEdit} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#0F3358]"><Pencil className="h-4 w-4" />편집</button>
      </div>}
    </div>

    {!editing && manual ? <ManualView manual={manual} parts={parts} onPart={setDetail} />
      : draft && <div className="space-y-5">
        <h1 className="flex items-center gap-2 text-[24px] font-semibold"><BookOpen className="h-6 w-6 text-[#13406E]" />{isNew ? '매뉴얼 추가' : '매뉴얼 편집'}</h1>
        <div className="space-y-5 rounded-2xl border border-[#E6E8EC] bg-white p-5">
          <OptionPicker label="매뉴얼 종류" options={kinds} value={draft.kind} onChange={(kind) => set({ kind })} placeholder="예: 점검 절차, 거래처 안내" hints={KIND_HINTS} />
          {isWork && <OptionPicker label="작업 종류" options={workTypes} value={draft.work_type} onChange={(work_type) => set({ work_type })} placeholder="예: 보링, 오버홀, 클러치 교체" />}
          {isWork && !workTypes.length && <p className="-mt-3 text-[12px] text-[#8A93A0]">아직 저장된 작업 종류가 없습니다. "직접 입력"으로 첫 작업(예: 보링)을 적어 주세요.</p>}
          <label className="block text-[13px] font-semibold text-[#3F4954]">{isWork ? '세부 제목 · 선택' : '제목'}<input value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder={isWork ? '예: 6기통 엔진 기준' : '예: 거래처 고르는 기준'} className={field + ' mt-1 font-normal'} /></label>
          <label className="block text-[13px] font-semibold text-[#3F4954]">한 줄 요약 · 선택<input value={draft.summary} onChange={(e) => set({ summary: e.target.value })} placeholder={isWork ? '예: 실린더 안쪽을 깎아 새 피스톤에 맞추는 작업' : '예: 같은 값이면 납기가 빠른 거래처 먼저'} className={field + ' mt-1 font-normal'} /></label>
          <label className="block text-[13px] font-semibold text-[#3F4954]">{isWork ? '작업 설명 · 선택' : '본문'}<textarea value={draft.body} onChange={(e) => set({ body: e.target.value })} rows={isWork ? 5 : 12} placeholder={isWork ? '어떤 작업인지, 언제 하는지, 순서나 주의할 점을 적어 주세요.' : '규칙과 그 이유, 예외, 예시를 적어 주세요. 담당자가 아니어도 이해할 수 있게 써 주세요.'} className="mt-1 w-full rounded-lg border border-[#DDE1E7] px-3 py-2 text-[14px] font-normal leading-relaxed outline-none focus:border-[#13406E]" /></label>
        </div>
        {isWork && <div className="rounded-2xl border border-[#E6E8EC] bg-[#F8FAFC] p-5"><PartsEditor value={draft.parts} onChange={(next) => set({ parts: next })} parts={parts} /></div>}
        {error && <p role="alert" className="rounded-xl border border-[#F3D2CE] bg-[#FDF3F2] px-4 py-3 text-[13px] text-[#B23B2E]">{error}</p>}
        <div className="sticky bottom-4 flex justify-end gap-2 rounded-2xl border border-[#E1E5EA] bg-white/95 px-5 py-3 shadow-[0_8px_28px_rgba(16,32,54,0.10)] backdrop-blur">
          <button type="button" disabled={busy} onClick={() => (isNew ? navigate('/manuals') : setEditing(false))} className="rounded-xl border px-4 py-2.5 text-[13.5px] text-[#3F4954]">취소</button>
          <button type="button" disabled={busy} onClick={save} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-5 py-2.5 text-[13.5px] font-medium text-white hover:bg-[#0F3358] disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}저장</button>
        </div>
      </div>}
    {detail && <PartDetailModal part={detail} onClose={() => setDetail(null)} onPart={setDetail} />}
  </div>;
}
