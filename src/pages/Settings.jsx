import DataManager from '@/components/DataManager';
import FormTemplates from '@/components/FormTemplates';
import UpdatePanel from '@/components/AppUpdate';
import WidgetSettings from '@/components/WidgetSettings';
import PrivacySettings from '@/components/PrivacySettings';
import ShareSettings from '@/components/ShareSettings';
import MyProfileSettings from '@/components/MyProfileSettings';
import FacetManagerModal from '@/components/FacetManagerModal';
import { useState } from 'react';
import { Check, Settings as SettingsIcon } from 'lucide-react';
import { useVat } from '@/hooks/use-vat';
import { displayLineAmount, saveVat } from '@/lib/vat';
import { readColorInk, saveColorInk, readShowUnitPrice, saveShowUnitPrice } from '@/lib/print-ink';
import { won } from '@/lib/format';
export default function Settings() {
  const vat = useVat();
  const [enabled,setEnabled] = useState(vat.enabled);
  const [rate,setRate] = useState(String(vat.rate));
  const [colorInk,setColorInk] = useState(readColorInk());
  const [showUnitPrice,setShowUnitPrice] = useState(readShowUnitPrice());
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const [facetOpen,setFacetOpen] = useState(false);
  const save = event => {
    event.preventDefault(); setError('');setMessage('');
    try {saveVat({enabled,rate});saveColorInk(colorInk);saveShowUnitPrice(showUnitPrice);setMessage('설정을 저장했습니다. 금액과 합계, 엑셀 양식에 바로 반영됩니다.');}
    catch(err){setError(err?.message || '설정을 저장하지 못했습니다.');}
  };
  const valid = rate.trim() !== '' && Number.isFinite(Number(rate)) && Number(rate)>=0 && Number(rate)<=100;
  return <div className="max-w-2xl space-y-5">
    <h1 className="flex items-center gap-2 text-2xl font-semibold"><SettingsIcon className="h-6 w-6 text-[#13406E]" />설정</h1>
    <form onSubmit={save} className="space-y-6 rounded-2xl border bg-white p-6">
      <div className="flex items-center justify-between gap-5">
        <div><h2 className="font-semibold">부가가치세(VAT)</h2><p className="mt-1 text-sm text-[#6B7684]">부품별 금액과 매입 합계에 설정한 세율을 적용합니다.</p></div>
        <button type="button" role="switch" aria-label="부가가치세 적용" aria-checked={enabled} onClick={()=>{setEnabled(v=>!v);setMessage('');}} className={`relative h-7 w-12 shrink-0 rounded-full transition ${enabled?'bg-[#13406E]':'bg-gray-300'}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${enabled?'left-6':'left-1'}`} /></button>
      </div>
      <label className="block text-sm font-medium">세율
        <span className="mt-2 flex items-center gap-2"><input aria-label="VAT 세율" type="number" min="0" max="100" step="any" required value={rate} onChange={e=>{setRate(e.target.value);setMessage('');}} className="h-11 w-32 rounded-lg border px-3" />%</span>
      </label>
      {valid && <div className="rounded-xl bg-[#F5F7FA] p-4 text-sm">계산 예시: 단가 10,000원 × 수량 1개 → <strong>{won(displayLineAmount({quantity:1,unit_price:10000},{enabled,rate:Number(rate)}))}</strong></div>}
      <div className="flex items-center justify-between gap-5 border-t border-[#EDEFF3] pt-6">
        <div><h2 className="font-semibold">엑셀 컬러 인쇄</h2><p className="mt-1 text-sm text-[#6B7684]">끄면 엑셀 양식에서 검정 이외의 컬러 영역을 흰색 바탕으로 바꿔 컬러 잉크를 쓰지 않습니다.</p></div>
        <button type="button" role="switch" aria-label="엑셀 컬러 인쇄" aria-checked={colorInk} onClick={()=>{setColorInk(v=>!v);setMessage('');}} className={`relative h-7 w-12 shrink-0 rounded-full transition ${colorInk?'bg-[#13406E]':'bg-gray-300'}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${colorInk?'left-6':'left-1'}`} /></button>
      </div>
      <div className="flex items-center justify-between gap-5 border-t border-[#EDEFF3] pt-6">
        <div><h2 className="font-semibold">엑셀 단가 표시</h2><p className="mt-1 text-sm text-[#6B7684]">끄면 날짜별·월별 엑셀의 단가 칸에 숫자 대신 마침표(.) 하나를 표시합니다.</p></div>
        <button type="button" role="switch" aria-label="엑셀 단가 표시" aria-checked={showUnitPrice} onClick={()=>{setShowUnitPrice(v=>!v);setMessage('');}} className={`relative h-7 w-12 shrink-0 rounded-full transition ${showUnitPrice?'bg-[#13406E]':'bg-gray-300'}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${showUnitPrice?'left-6':'left-1'}`} /></button>
      </div>
      {!showUnitPrice && <p className="text-[13px] text-[#6B7684]">현재 상태: 엑셀 단가 칸 → .</p>}
      {!colorInk && <p className="text-[13px] text-[#6B7684]">현재 상태: 흑백 인쇄용 양식 (컬러 영역 → 흰색)</p>}
      <p className="text-sm leading-6 text-[#6B7684]">입력 단가는 부가세 별도 기준입니다. VAT 적용 시 금액은 수량 × 단가 × (1 + 세율)로 계산합니다. 품목별 최종 금액을 원 단위로 반올림한 뒤 합산합니다. 기존 매입 기록에도 현재 설정을 적용하며, 저장된 단가는 유지합니다.</p>
      <p className="text-xs text-[#8A93A0]">설정은 이 PC에 저장됩니다. 엑셀 단가 표시를 켜면 입력한 부가세 별도 단가를 출력합니다.</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="text-sm text-green-700">{message}</p>}
      <button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-[#13406E] px-5 py-3 text-sm text-white"><Check className="h-4 w-4" />설정 저장</button>
    </form>
    <MyProfileSettings />
    <ShareSettings />
    <PrivacySettings />
    <WidgetSettings />
    <DataManager />
    <FormTemplates />
    <UpdatePanel />
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-white p-6"><div><h2 className="font-semibold">부품 분류</h2><p className="mt-1 text-sm text-[#6B7684]">부품 종류(볼트·너트…)와 장착 부위(엔진·휠…) 목록, 현장 주의 묶음(실무자 모드에서 보이는 주의사항), 자동 제안 키워드를 관리합니다.</p></div><button type="button" onClick={()=>setFacetOpen(true)} className="rounded-xl border border-[#13406E] px-4 py-2 text-sm text-[#13406E]">분류 관리</button></section>
    {facetOpen && <FacetManagerModal onClose={()=>setFacetOpen(false)} />}
  </div>;
}