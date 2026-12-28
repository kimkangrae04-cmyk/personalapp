import { alertDialog } from '@/lib/confirm-dialog';
import { friendlyError } from '@/lib/format';
import ManufacturerPicker from '@/components/ManufacturerPicker';
import { useVat } from '@/hooks/use-vat';
import { useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { won } from '@/lib/format';
import OemChipsInput from '@/components/OemChipsInput';
import { itemOemNumbers } from '@/lib/search';
import ItemLinksEditor from '@/components/ItemLinksEditor';
import { collectItemLinks, formItemKey, saveItemLinks } from '@/lib/item-links';
import ItemSpecsEditor from '@/components/ItemSpecsEditor';
import { ItemFitmentInput } from '@/components/FitmentEditor';
import { saveChangedFitments } from '@/lib/part-fitment-store';
import { ItemNicknamesInput } from '@/components/PartNicknames';
import { PART_NICKNAMES_QUERY, loadPartNicknames, savePartNicknames } from '@/lib/part-nicknames';
import ItemClassEditor from '@/components/ItemClassEditor';
import { PART_SPECS_QUERY, loadPartSpecs, savePartSpecs } from '@/lib/part-spec-store';
import { specsKey } from '@/lib/part-specs';
import { PartFlagIconsByKey } from '@/components/PartFlags';
import ItemCautionCard from '@/components/ItemCautionCard';
import PartAutocomplete from '@/components/PartAutocomplete';
import { candidatePatch } from '@/lib/catalog';
import { ItemOemBadgeInput } from '@/components/OemBadge';
import { fetchPartBadges, hasOemBadge, setOemBadge } from '@/lib/part-badges';
import { OemAutoFill } from '@/components/OemAutoFill';
import { queryClientInstance } from '@/lib/query-client';

export default function PurchaseItemEditor({ item, onSave, onCancel }) {
  const { lineAmount } = useVat();
  const [draft, setDraft] = useState({
    part_no: item.part_no || '', manufacturer: item.manufacturer || '', oem_numbers:itemOemNumbers(item), oem_manufacturer:item.oem_manufacturer || '', product_name: item.product_name || '',
    quantity: String(item.quantity ?? ''), unit_price: String(item.unit_price ?? ''), memo: item.memo || '',
  });
  const [links, setLinks] = useState([]);
  const [specs, setSpecs] = useState(undefined); // 손대지 않으면 undefined (부품 스펙을 바꾸지 않음)
  const [fitments, setFitments] = useState(undefined); // 손대지 않으면 undefined (적용 차량을 바꾸지 않음)
  const [nicknames, setNicknames] = useState(undefined); // 손대지 않으면 undefined (부품 닉네임을 바꾸지 않음)
  const [oemAuto, setOemAuto] = useState({ auto: undefined, skip: itemOemNumbers(item).length > 0 }); // 호환 정품 번호 자동 채우기
  const [oemBadge, setOemBadgeDraft] = useState(undefined); // 손대지 않으면 undefined (OEM 배지를 바꾸지 않음)
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const change = (field, value) => setDraft((prev) => ({ ...prev, [field]: value }));
  // 후보를 고르면 부품 정보(품번·제조사·제품명·정품 번호·정품 제조사)만 채운다. 수량·단가·비고는 이 매입 값을 그대로 둔다.
  const pick = (c) => { const p = candidatePatch(c); setFitments(undefined); setDraft((prev) => ({ ...prev, part_no: p.part_no, manufacturer: p.manufacturer, product_name: p.product_name, oem_numbers: p.oem_part_nos.length ? p.oem_part_nos : prev.oem_numbers, oem_manufacturer: p.oem_manufacturer || prev.oem_manufacturer })); if (p.oem_part_nos.length) setOemAuto({ auto: undefined, skip: true }); };
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!draft.part_no.trim() && !draft.product_name.trim()) {
      setError('품번 또는 제품명을 입력해 주세요.'); return;
    }
    if (['quantity', 'unit_price'].some((field) => draft[field].trim() === '' || !Number.isFinite(Number(draft[field])) || Number(draft[field]) < 0)) {
      setError('수량과 단가에 0 이상의 숫자를 입력해 주세요.'); return;
    }
    setSaving(true);
    try {
      await onSave(item.id, { ...(JSON.stringify(draft.oem_numbers)!==JSON.stringify(itemOemNumbers(item))?{oem_part_no:draft.oem_numbers[0] || '',oem_part_nos:draft.oem_numbers}:{}), ...(draft.oem_manufacturer.trim()!==String(item.oem_manufacturer || '')?{oem_manufacturer:draft.oem_manufacturer.trim()}:{}), part_no: draft.part_no.trim(), manufacturer: draft.manufacturer.trim(), product_name: draft.product_name.trim(),
        quantity: Number(draft.quantity), unit_price: Number(draft.unit_price), memo: draft.memo.trim() });
      // 고친 스펙은 수정한 품번·제조사·제품명의 부품 스펙으로 저장한다.
      if (specs !== undefined) {
        try {
          const key = formItemKey(draft);
          const stored = await queryClientInstance.fetchQuery({ queryKey: PART_SPECS_QUERY, queryFn: loadPartSpecs, staleTime: 0 });
          if (key && specsKey(specs) !== specsKey(stored.get(key)?.specs || [])) await savePartSpecs(key, specs, stored.get(key));
        } catch (specErr) { alertDialog({ title: '수정 내용은 저장했지만 스펙을 저장하지 못했습니다', description: '부품 상세 → 편집에서 다시 넣어 주세요. ' + (specErr?.message || '') }); }
      }
      // 고친 적용 차량(모델·마력·배기 규제)
      try { await saveChangedFitments([{ key: formItemKey(draft), fitments }]); }
      catch (fitErr) { alertDialog({ title: '수정 내용은 저장했지만 적용 차량을 저장하지 못했습니다', description: '부품 상세 → 편집에서 다시 넣어 주세요. ' + (fitErr?.message || '') }); }
      // 고친 닉네임은 수정한 품번·제조사·제품명의 부품 닉네임으로 저장한다.
      if (nicknames !== undefined) {
        try {
          const key = formItemKey(draft);
          const stored = await queryClientInstance.fetchQuery({ queryKey: PART_NICKNAMES_QUERY, queryFn: loadPartNicknames, staleTime: 0 });
          if (key && JSON.stringify(nicknames) !== JSON.stringify(stored.get(key)?.nicknames || [])) await savePartNicknames(key, nicknames, stored.get(key));
        } catch (nickErr) { alertDialog({ title: '수정 내용은 저장했지만 닉네임을 저장하지 못했습니다', description: '부품 상세 → 편집에서 다시 넣어 주세요. ' + (nickErr?.message || '') }); }
      }
      // OEM 배지(1티어 · 정품급)
      if (oemBadge !== undefined) {
        try {
          const key = formItemKey(draft);
          const stored = await fetchPartBadges();
          if (key && oemBadge !== hasOemBadge(stored.get(key))) await setOemBadge(key, oemBadge, stored.get(key));
        } catch (badgeErr) { alertDialog({ title: '수정 내용은 저장했지만 OEM 배지를 저장하지 못했습니다', description: '부품 상세 → 편집에서 다시 넣어 주세요. ' + (badgeErr?.message || '') }); }
      }
      // 새로 고른 부품 연결(호환·형제·의존). 수정한 품번·제조사·제품명 기준으로 연결한다.
      if (links.length) {
        try {
          const n = await saveItemLinks(collectItemLinks([{ vendor: item.vendor_name || '-', items: [{ ...draft, key: item.id, links }] }]));
          if (n) queryClientInstance.invalidateQueries({ queryKey: ['parts-for-links'] });
        } catch (linkErr) { alertDialog({ title: '수정 내용은 저장했지만 부품 연결을 저장하지 못했습니다', description: '부품 목록 → 고급 작업에서 다시 연결해 주세요. ' + (linkErr?.message || '') }); }
      }
    } catch (err) {
      setError(friendlyError(err) || '수정 내용을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally { setSaving(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-[#DCE4EE] bg-[#F8FAFC] p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-[#13406E]">매입 품목 수정{formItemKey(draft) && <PartFlagIconsByKey partKey={formItemKey(draft)} />}</p>
      <fieldset disabled={saving} className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[['part_no','품번'],['manufacturer','제조사'],['product_name','제품명'],['oem_numbers','정품(OEM) 부품 번호 · 여러 개 가능, 맨 앞이 대표'],['oem_manufacturer','정품(OEM) 제조사 · 선택'],['quantity','수량'],['unit_price','단가'],['memo','비고']].map(([field,label]) => { const Wrap = field === 'oem_numbers' ? 'div' : 'label'; return (
          <Wrap key={field} className={field === 'memo' ? 'col-span-2 md:col-span-4' : field === 'oem_numbers' ? 'col-span-2' : ''}>
            <span className="mb-1 block text-xs font-medium text-[#5C6672]">{label}</span>
            {field === 'oem_numbers' ? <><OemChipsInput value={draft.oem_numbers} onChange={list => { change('oem_numbers', list); setOemAuto({ auto: undefined, skip: true }); }} />
              <OemAutoFill partNo={draft.part_no} numbers={draft.oem_numbers} auto={oemAuto.auto} skip={oemAuto.skip}
                onFill={({ numbers, oemManufacturer, auto }) => { const maker = !draft.oem_manufacturer.trim() && oemManufacturer; setDraft((prev) => ({ ...prev, oem_numbers: numbers, ...(maker ? { oem_manufacturer: oemManufacturer } : {}) })); setOemAuto({ auto: { ...auto, maker: Boolean(maker) }, skip: false }); }}
                onClear={() => { setDraft((prev) => ({ ...prev, oem_numbers: [], ...(oemAuto.auto?.maker ? { oem_manufacturer: '' } : {}) })); setOemAuto({ auto: undefined, skip: false }); }}
                onUndo={() => { setDraft((prev) => ({ ...prev, oem_numbers: [], ...(oemAuto.auto?.maker ? { oem_manufacturer: '' } : {}) })); setOemAuto({ auto: undefined, skip: true }); }} /></> : (field === 'part_no' || field === 'product_name') ? <PartAutocomplete value={draft[field]} field={field} vendor={item.vendor_name || ''} onChange={value => change(field, value)} onSelect={pick} placeholder={label}
              className="h-10 w-full rounded-lg border border-[#DDE1E7] bg-white px-3 text-sm outline-none focus:border-[#13406E]" /> : (field === 'manufacturer' || field === 'oem_manufacturer') ? <ManufacturerPicker recentKey={field === 'oem_manufacturer' ? 'oem' : ''} value={draft[field]}
              onChange={value => change(field,value)}
              className="h-10 w-full rounded-lg border border-[#DDE1E7] bg-white px-3 text-sm outline-none focus:border-[#13406E]" /> : <input aria-label={label} value={draft[field]} onChange={(e) => change(field,e.target.value)}
              type={['quantity','unit_price'].includes(field) ? 'number' : 'text'}
              min={['quantity','unit_price'].includes(field) ? '0' : undefined} step="any"
              className="h-10 w-full rounded-lg border border-[#DDE1E7] bg-white px-3 text-sm outline-none focus:border-[#13406E]" />}
          </Wrap>
        ); })}
      </fieldset>
      <ItemCautionCard item={draft} />
      <ItemNicknamesInput item={{ ...draft, nicknames }} partKeyOf={formItemKey} onChange={setNicknames} />
      <ItemOemBadgeInput item={{ ...draft, oem_badge: oemBadge }} partKeyOf={formItemKey} onChange={setOemBadgeDraft} />
      <ItemClassEditor item={draft} />
      <ItemFitmentInput item={{ ...draft, fitments }} onChange={setFitments} />
      <ItemSpecsEditor item={{ ...draft, key: item.id, specs }} onChange={setSpecs} />
      <ItemLinksEditor item={{ ...draft, key: item.id }} value={links} onChange={setLinks} />
      <p className="text-[11.5px] text-[#8A93A0]">여기서는 새 연결을 추가합니다. 이미 있는 연결은 부품 상세의 '연결된 부품'에서 보고 해제할 수 있습니다.</p>
      <p className="text-right text-sm">금액 {won(lineAmount(draft))}</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={saving} onClick={onCancel} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm"><X className="h-4 w-4" />취소</button>
        <button type="submit" disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-3 py-2 text-sm text-white disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}수정 저장
        </button>
      </div>
    </form>
  );
}
