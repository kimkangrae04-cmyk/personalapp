import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import WorkspaceModal from '@/components/WorkspaceModal';
import ManufacturerPicker from '@/components/ManufacturerPicker';
import OemChipsInput from '@/components/OemChipsInput';
import PartPhotoInput from '@/components/PartPhotoInput';
import { friendlyError } from '@/lib/format';
import { base44 } from '@/api/base44Client';
import { ensureManufacturers } from '@/lib/catalog';
import { partKey } from '@/lib/parts';
import { attachPartImages } from '@/lib/part-images';
import { queryClientInstance } from '@/lib/query-client';
import { combinedSuggestion, savePartClasses, useClassExamples, useFacetList, usePartClasses } from '@/lib/part-class';
import { facetKey } from '@/lib/part-facets';
import { chipClass } from '@/components/PartClassEditor';
import SpecsEditor from '@/components/SpecsEditor';
import FitmentEditor from '@/components/FitmentEditor';
import { cleanFitments } from '@/lib/part-fitment';
import { savePartFitments } from '@/lib/part-fitment-store';
import { savePartSpecs } from '@/lib/part-spec-store';
import { cleanSpecs } from '@/lib/part-specs';

const field = 'h-10 w-full rounded-lg border border-[#E3E6EB] bg-white px-3 text-[13.5px] outline-none focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10';
const empty = { part_no: '', manufacturer: '', product_name: '', oem: [], oem_manufacturer: '', memo: '', image_url: '' };

/** 부품 목록에서 매입 전에 부품을 직접 만든다. 이후 매입 입력 자동완성에도 나온다. */
export default function NewPartModal({ parts, onClose, onCreated, initial }) {
  const [form, setForm] = useState(() => ({ ...empty, ...(initial || {}) }));
  const [cls, setCls] = useState({ type: '', systems: [] });
  const [specs, setSpecs] = useState([]);
  const [fitments, setFitments] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const facets = useFacetList();
  const classes = usePartClasses();
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setError(''); };
  const clean = { part_no: form.part_no.trim(), manufacturer: form.manufacturer.trim(), product_name: form.product_name.trim() };
  const key = clean.part_no || clean.product_name ? partKey(clean) : '';
  const duplicate = key ? parts.find((p) => p.key === key) : null;
  const examples = useClassExamples();
  const suggestion = combinedSuggestion({ product_name: form.product_name, part_no: form.part_no, manufacturer: form.manufacturer }, facets, examples);
  const hasSys = (n) => cls.systems.some((s) => facetKey(s) === facetKey(n));

  const save = async () => {
    if (!key) { setError('품번이나 제품명 중 하나는 입력해 주세요.'); return; }
    if (duplicate) { setError('이미 같은 품번·제조사(또는 제품명)의 부품이 목록에 있습니다.'); return; }
    setBusy(true); setError('');
    try {
      await ensureManufacturers([clean.manufacturer, form.oem_manufacturer]);
      await base44.entities.ManualPart.create({ ...clean, oem_part_nos: form.oem, oem_manufacturer: form.oem_manufacturer.trim(), memo: form.memo.trim() });
      if (form.image_url) await attachPartImages([{ part_key: key, file_url: form.image_url }]);
      if (cls.type || cls.systems.length) await savePartClasses([{ key, ...cls }], classes);
      if (cleanFitments(fitments).length) await savePartFitments(key, fitments, null);
      if (cleanSpecs(specs).length) await savePartSpecs(key, specs, null);
      queryClientInstance.invalidateQueries({ queryKey: ['purchase-candidates'] });
      await onCreated?.(key, clean);
      onClose();
    } catch (err) { setError(friendlyError(err) || '부품을 만들지 못했습니다.'); }
    finally { setBusy(false); }
  };

  return <WorkspaceModal open onClose={() => { if (!busy) onClose(); }} title="부품 직접 추가" description="매입하기 전에 부품을 미리 만들어 둡니다. 같은 품번·제조사로 매입하면 이 부품으로 합쳐지고, 매입 입력할 때 후보로도 나옵니다.">
    <fieldset disabled={busy} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-[12.5px] font-medium text-[#5C6672]">품번<input value={form.part_no} onChange={(e) => set({ part_no: e.target.value })} className={field + ' mt-1'} placeholder="예: 81.61210-0462" /></label>
        <label className="text-[12.5px] font-medium text-[#5C6672]">제조사<ManufacturerPicker value={form.manufacturer} onChange={(v) => set({ manufacturer: v })} className={field + ' mt-1'} /></label>
        <label className="text-[12.5px] font-medium text-[#5C6672]">제품명<input value={form.product_name} onChange={(e) => set({ product_name: e.target.value })} className={field + ' mt-1'} placeholder="예: 휠 볼트" /></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(170px,auto)_1fr_1fr] sm:items-end">
        <PartPhotoInput value={form.image_url} onChange={(url) => set({ image_url: url })} />
        <div className="text-[12.5px] font-medium text-[#5C6672]">정품(OEM) 부품 번호 · 선택<OemChipsInput className="mt-1" value={form.oem} onChange={(list) => set({ oem: list })} placeholder="쉼표(,)로 여러 개 · 맨 앞이 대표" /></div>
        <label className="text-[12.5px] font-medium text-[#5C6672]">정품(OEM) 제조사 · 선택<ManufacturerPicker recentKey="oem" value={form.oem_manufacturer} onChange={(v) => set({ oem_manufacturer: v })} className={field + ' mt-1'} /></label>
      </div>
      <label className="block text-[12.5px] font-medium text-[#5C6672]">비고<input value={form.memo} onChange={(e) => set({ memo: e.target.value })} className={field + ' mt-1'} /></label>
      <div className="space-y-2 rounded-xl border border-[#E6E8EC] p-3">
        <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-semibold text-[#5C6672]">부품 분류 · 선택
          {(suggestion.type || suggestion.systems.length > 0) && <button type="button" onClick={() => setCls((c) => ({ type: suggestion.type || c.type, systems: [...c.systems, ...suggestion.systems.filter((n) => !hasSys(n))] }))} title={suggestion.basis.length ? '비슷한 부품: ' + suggestion.basis.join(', ') : undefined} className="rounded-md bg-[#EEF3F9] px-2 py-0.5 text-[12px] font-medium text-[#13406E]">제안 적용: {[suggestion.type, ...suggestion.systems].filter(Boolean).join(' · ')}</button>}
          {suggestion.learned && suggestion.basis.length > 0 && <span className="text-[11.5px] font-normal text-[#8A93A0]">비슷한 부품: {suggestion.basis.join(', ')}</span>}
        </div>
        <div className="flex flex-wrap gap-1.5">{facets.filter((f) => f.kind === 'type').map((f) => { const on = facetKey(f.name) === facetKey(cls.type); return <button key={f.id} type="button" className={chipClass(on)} onClick={() => setCls((c) => ({ ...c, type: on ? '' : f.name }))}>{f.name}</button>; })}</div>
        <div className="flex flex-wrap gap-1.5 border-t border-[#EEF0F3] pt-2">{facets.filter((f) => f.kind === 'system').map((f) => { const on = hasSys(f.name); return <button key={f.id} type="button" className={chipClass(on)} onClick={() => setCls((c) => ({ ...c, systems: on ? c.systems.filter((n) => facetKey(n) !== facetKey(f.name)) : [...c.systems, f.name] }))}>{f.name}</button>; })}</div>
        <p className="text-[11.5px] text-[#8A93A0]">목록에 없는 종류·부위는 저장 후 부품 상세에서 직접 입력해 추가할 수 있습니다.</p>
      </div>
      <div className="space-y-2 rounded-xl border border-[#E6E8EC] p-3">
        <p className="text-[12.5px] font-semibold text-[#5C6672]">적용 차량 · 선택 <span className="font-normal text-[#8A93A0]">(차량 모델 · 마력 · 적용 배기 규제)</span></p>
        <FitmentEditor value={fitments} onChange={setFitments} disabled={busy} />
      </div>
      <div className="space-y-2 rounded-xl border border-[#E6E8EC] p-3">
        <p className="text-[12.5px] font-semibold text-[#5C6672]">스펙 · 선택 <span className="font-normal text-[#8A93A0]">(방향 L·R, 길이·나사 규격 등)</span></p>
        <SpecsEditor value={specs} onChange={setSpecs} disabled={busy} />
      </div>
      {duplicate && <p className="rounded-lg bg-amber-50 p-3 text-[13px] text-amber-900">이미 목록에 있는 부품입니다: {duplicate.part_no || '-'} · {duplicate.manufacturer || '-'} · {duplicate.product_name || '-'}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="rounded-xl border px-4 py-2.5 text-sm">취소</button>
        <button type="button" onClick={save} disabled={!key || !!duplicate} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-5 py-2.5 text-sm text-white disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}부품 만들기</button>
      </div>
    </fieldset>
  </WorkspaceModal>;
}

