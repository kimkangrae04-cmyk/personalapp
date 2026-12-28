import ManufacturerPicker from '@/components/ManufacturerPicker';
import PartPhotoInput from '@/components/PartPhotoInput';
import OemChipsInput from '@/components/OemChipsInput';
import { itemOemNumbers } from '@/lib/search';
import PartAutocomplete from '@/components/PartAutocomplete';
import { candidatePatch } from '@/lib/catalog';
import { useVat } from '@/hooks/use-vat';
import { Plus, Trash2, X } from 'lucide-react';
import VendorPicker from '@/components/VendorPicker';
import { emptyItem } from '@/lib/purchases';
import { won } from '@/lib/format';
import ItemLinksEditor from '@/components/ItemLinksEditor';
import ItemPastPurchases from '@/components/ItemPastPurchases';
import ItemCheaperAlert from '@/components/ItemCheaperAlert';
import ItemCautionCard from '@/components/ItemCautionCard';
import ItemSpecsEditor from '@/components/ItemSpecsEditor';
import { ItemFitmentInput } from '@/components/FitmentEditor';
import { ItemNicknamesInput } from '@/components/PartNicknames';
import { formItemKey } from '@/lib/item-links';
import ItemClassEditor from '@/components/ItemClassEditor';
import { ItemFlagRow } from '@/components/PartFlags';
import { ItemOemBadgeInput } from '@/components/OemBadge';
import { OemAutoFill } from '@/components/OemAutoFill';
import { formItemOptions } from '@/lib/item-links';

const fieldClass =
  'h-10 w-full rounded-lg border border-[#E3E6EB] bg-white px-3 text-[13.5px] text-[#16202A] outline-none transition focus:border-[#13406E] focus:ring-2 focus:ring-[#13406E]/10 placeholder:text-[#AFB6C0]';
const numberClass = `${fieldClass} text-right tabular-nums`;

export default function VendorBlock({ block, index = 0, vendors = [], onChange, onRemove = undefined, lockedVendor = false, formItems = null, allowUndecided = true }) {
  const linkOptions = formItems || formItemOptions([block]);
  const { itemAmount } = useVat();
  const updateItem = (itemKey, patch) =>
    onChange({ ...block, items: block.items.map((it) => (it.key === itemKey ? { ...it, ...patch } : it)) });

  const selectCandidate = (itemKey, candidate) => onChange({ ...block,
    vendor: block.vendor || candidate.vendor_name,
    items: block.items.map(item => item.key === itemKey ? { ...item, ...candidatePatch(candidate), fitments: undefined, oem_auto: undefined, oem_auto_skip: itemOemNumbers(candidate).length > 0 } : item) });
  const addItem = () => onChange({ ...block, items: [...block.items, emptyItem()] });

  const removeItem = (itemKey) => {
    const next = block.items.filter((it) => it.key !== itemKey);
    onChange({ ...block, items: next.length ? next : [emptyItem()] });
  };

  const subtotal = block.items.reduce((sum, it) => sum + itemAmount(it), 0);

  return (
    <div className="rounded-2xl border border-[#E6E8EC] bg-white p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex items-center gap-2">
            <span className="rounded-md bg-[#EEF3F9] px-2 py-0.5 text-[11.5px] font-semibold text-[#13406E]">
              거래처 {index + 1}
            </span>
            {subtotal > 0 && <span className="text-[12px] text-[#8A93A0]">소계 {won(subtotal)}</span>}
          </div>
          {lockedVendor ? <div className="text-[15px] font-semibold">{block.vendor}</div> : <VendorPicker
            value={block.vendor}
            onChange={(vendor) => onChange({ ...block, vendor })}
            vendors={vendors}
            allowUndecided={allowUndecided}
          />}
        </div>
        {!lockedVendor && <button
          type="button"
          onClick={onRemove}
          className="mt-6 rounded-lg p-2 text-[#98A1AC] transition hover:bg-[#FDF2F2] hover:text-[#C0392B]"
          aria-label="거래처 삭제"
        >
          <X className="h-4 w-4" />
        </button>}
      </div>

      <div className="mt-4 hidden grid-cols-[110px_125px_minmax(120px,1fr)_70px_90px_90px_minmax(85px,1fr)_32px] gap-2 px-1 text-[11.5px] font-semibold text-[#98A1AC] md:grid">
        <span>품번</span>
        <span>제조사</span>
        <span>제품명</span>
        <span className="text-right">수량</span>
        <span className="text-right">단가</span>
        <span className="text-right">금액</span>
        <span>비고</span>
        <span />
      </div>

      <div className="mt-2 space-y-2">
        {block.items.map((item) => (
          <div
            key={item.key}
            className="grid grid-cols-2 gap-2 rounded-xl border border-[#EEF0F3] p-2 md:grid-cols-[110px_125px_minmax(120px,1fr)_70px_90px_90px_minmax(85px,1fr)_32px] md:items-center md:border-0 md:p-0"
          >
            <PartAutocomplete value={item.part_no} field="part_no" vendor={block.vendor}
              onChange={value => updateItem(item.key, { part_no: value })}
              onSelect={candidate => selectCandidate(item.key, candidate)} placeholder="품번"
              className={`${fieldClass} col-span-2 md:col-span-1`} />
            <ManufacturerPicker value={item.manufacturer || ''}
              onChange={value => updateItem(item.key, { manufacturer: value })}
              className={fieldClass} />
            <PartAutocomplete value={item.product_name} field="product_name" vendor={block.vendor}
              onChange={value => updateItem(item.key, { product_name: value })}
              onSelect={candidate => selectCandidate(item.key, candidate)} placeholder="제품명"
              className={`${fieldClass} col-span-2 md:col-span-1`} />
            <input
              value={item.quantity}
              onChange={(e) => updateItem(item.key, { quantity: e.target.value.replace(/[^\d.]/g, '') })}
              inputMode="decimal"
              placeholder="0"
              className={numberClass}
            />
            <input
              value={item.unit_price}
              data-private=""
              aria-label="단가"
              onChange={(e) => updateItem(item.key, { unit_price: e.target.value.replace(/[^\d.]/g, '') })}
              inputMode="decimal"
              placeholder="0"
              className={numberClass}
            />
            <div className="flex h-10 items-center justify-end px-2 text-[13.5px] font-medium tabular-nums text-[#16202A]">
              {won(itemAmount(item))}
            </div>
            <input
              value={item.memo}
              onChange={(e) => updateItem(item.key, { memo: e.target.value })}
              placeholder="비고"
              className={fieldClass}
            />
            <button
              type="button"
              onClick={() => removeItem(item.key)}
              className="flex h-10 items-center justify-end rounded-lg px-2 text-[#B6BDC7] transition hover:text-[#C0392B] md:justify-center"
              aria-label="품목 삭제"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <ItemFlagRow partKey={formItemKey(item)} className="col-span-2 md:col-span-8" />
            <ItemCautionCard item={item} className="col-span-2 md:col-span-8" />
            <ItemCheaperAlert item={item} />
            <div className="col-span-2 grid gap-3 rounded-lg bg-[#F8FAFC] p-2 md:col-span-8 md:grid-cols-[minmax(170px,auto)_1fr_1fr] md:items-end">
              <PartPhotoInput value={item.image_url || ''} onChange={url=>updateItem(item.key,{image_url:url})} />
              <div className="text-xs text-[#6B7684]">정품(OEM) 부품 번호 · 선택 <span className="text-[#98A1AC]">(여러 개 가능, 맨 앞이 대표)</span><OemChipsInput className="mt-1" value={itemOemNumbers(item)} onChange={list=>updateItem(item.key,{oem_part_nos:list,oem_part_no:list[0]||'',oem_auto:undefined,oem_auto_skip:true})} placeholder="미입력 가능 · 입력 후 Enter" /><OemAutoFill partNo={item.part_no} numbers={itemOemNumbers(item)} auto={item.oem_auto} skip={item.oem_auto_skip}
                onFill={({numbers,oemManufacturer,auto})=>{const maker=!String(item.oem_manufacturer || '').trim() && oemManufacturer;updateItem(item.key,{oem_part_nos:numbers,oem_part_no:numbers[0]||'',oem_auto:{...auto,maker:Boolean(maker)},...(maker?{oem_manufacturer:oemManufacturer}:{})});}}
                onClear={()=>updateItem(item.key,{oem_part_nos:[],oem_part_no:'',oem_auto:undefined,...(item.oem_auto?.maker?{oem_manufacturer:''}:{})})}
                onUndo={()=>updateItem(item.key,{oem_part_nos:[],oem_part_no:'',oem_auto:undefined,oem_auto_skip:true,...(item.oem_auto?.maker?{oem_manufacturer:''}:{})})} /></div>
              <label className="text-xs text-[#6B7684]">정품(OEM) 제조사 · 선택<ManufacturerPicker recentKey="oem" value={item.oem_manufacturer || ''} onChange={value=>updateItem(item.key,{oem_manufacturer:value})} placeholder="OEM 제조사 입력 또는 선택 (미입력 가능)" className={fieldClass+' mt-1'} /></label>
              <ItemNicknamesInput item={item} partKeyOf={formItemKey} onChange={nicknames=>updateItem(item.key,{nicknames})} className="md:col-span-2" />
              <ItemOemBadgeInput item={item} partKeyOf={formItemKey} onChange={oem_badge=>updateItem(item.key,{oem_badge})} className="self-end" />
            </div>
            <ItemPastPurchases item={item} />
            <ItemClassEditor item={item} />
            <ItemFitmentInput item={item} onChange={fitments=>updateItem(item.key,{fitments})} />
            <ItemSpecsEditor item={item} onChange={specs=>updateItem(item.key,{specs})} />
            <ItemLinksEditor item={item} value={item.links || []} onChange={links=>updateItem(item.key,{links})} formItems={linkOptions} />
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addItem}
        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#CFD6DE] px-3 py-2 text-[12.5px] font-medium text-[#5C6672] transition hover:border-[#13406E] hover:text-[#13406E]"
      >
        <Plus className="h-3.5 w-3.5" /> 이 거래처에 품목 추가
      </button>
    </div>
  );
}