import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { FileSpreadsheet, Loader2, X } from 'lucide-react';
import { CART_FORMS, CART_FORM_HEADER, PER_PAGE, downloadCartForm } from '@/lib/cart-forms';
import { cleanNeed, savePartNeeds, usePartNeeds } from '@/lib/part-stock-need';
import { calendarToday } from '@/lib/purchase-status';
import { friendlyError, num } from '@/lib/format';

const FORM_KEY = 'tm-cart-form';
const lastForm = () => { try { const v = localStorage.getItem(FORM_KEY); return CART_FORMS.some((f) => f.id === v) ? v : 'repair'; } catch { return 'repair'; } };

/**
 * 카트 양식 출력 창: 정비서 / 정기 재고 점검 중 하나를 골라 엑셀로 내려받는다.
 * items: 출력할 카트 품목(선택한 것이 있으면 선택한 것, 없으면 전체) — [{ part_no, manufacturer, product_name, quantity, position, vendor }]
 * presetName: 불러온 프리셋 이름(파일 이름에 붙는다)
 */
export default function CartFormDialog({ open, onClose, items = [], scopeLabel = '', presetName = '' }) {
  const [form, setFormState] = useState(lastForm);
  const setForm = (id) => { setFormState(id); try { localStorage.setItem(FORM_KEY, id); } catch { /* 저장 불가 환경 */ } };
  const [header, setHeader] = useState(() => ({ date: calendarToday() }));
  const [title, setTitle] = useState(presetName);
  const current = CART_FORMS.find((f) => f.id === form) || CART_FORMS[0];
  const headerFields = CART_FORM_HEADER.filter((h) => current.header.includes(h.key));
  const fileHint = [current.label.replace(/\s+/g, ''), title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim(), header.date || calendarToday()].filter(Boolean).join('_') + '.xlsx';
  // 정기 재고 점검: 부품마다 필요 수량(저장된 값에서 시작, 고친 칸만 edits 에)
  const needs = usePartNeeds();
  const [edits, setEdits] = useState({});
  const [savingNeeds, setSavingNeeds] = useState(false);
  const [needMsg, setNeedMsg] = useState('');
  const needOf = (key) => (key in edits ? edits[key] : String(needs.get(key)?.quantity ?? ''));
  const changedNeeds = Object.keys(edits).filter((k) => String(cleanNeed(edits[k])) !== String(needs.get(k)?.quantity ?? ''));
  const saveNeeds = async () => {
    if (!changedNeeds.length) return 0;
    setSavingNeeds(true); setNeedMsg('');
    try { const n = await savePartNeeds(changedNeeds.map((key) => ({ key, quantity: edits[key] }))); setEdits({}); setNeedMsg(`필요 수량 ${n}개를 저장했습니다.`); return n; }
    finally { setSavingNeeds(false); }
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const pages = Math.max(1, Math.ceil(items.length / PER_PAGE));

  const run = async () => {
    setBusy(true); setError(''); setDone('');
    try {
      // 정기 재고 점검은 필요 수량을 먼저 저장하고, 그 값으로 '필요 재고' 칸을 채운다
      if (current.needs) await saveNeeds();
      const sent = current.needs ? items.map((it) => ({ ...it, quantity: cleanNeed(needOf(it.key)) })) : items;
      const res = await downloadCartForm({ form, items: sent, header, title });
      setDone(`${res.filename} 을(를) 내려받았습니다. (${num(res.count)}개 · ${num(res.pages)}장)`);
    } catch (err) { setError(friendlyError(err) || '양식을 만들지 못했습니다.'); }
    finally { setBusy(false); }
  };

  return <Dialog.Root open={open} onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-[#0B1A2B]/45" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[94vw] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[#E6E8EC] bg-white p-5 shadow-[0_24px_60px_rgba(16,32,54,0.25)] sm:p-6">
        <Dialog.Title className="flex items-center gap-2 pr-8 text-[18px] font-semibold text-[#16202A]"><FileSpreadsheet className="h-5 w-5 text-[#13406E]" />양식 출력</Dialog.Title>
        <Dialog.Description className="mt-1 text-[13px] text-[#6B7684]">{items.length ? <>카트 품목 {scopeLabel} {num(items.length)}개를 양식에 채워 엑셀로 내려받습니다. 한 장에 {PER_PAGE}개씩, 이번에는 {num(pages)}장입니다.</> : '체크한 카트 품목이 없어 품목 칸이 빈 양식 1장을 내려받습니다. 부품을 채우려면 카트에서 품목을 체크하세요(전체 선택 가능). 위쪽 칸은 아래에 쓴 대로 채워집니다.'}</Dialog.Description>
        <Dialog.Close disabled={busy} className="absolute right-4 top-4 rounded-lg p-1.5 text-[#8A93A0] hover:bg-[#F5F7FA]" aria-label="닫기"><X className="h-5 w-5" /></Dialog.Close>

        <fieldset className="mt-4">
          <legend className="mb-2 text-[13px] font-semibold text-[#3F4954]">양식</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CART_FORMS.map((f) => <label key={f.id} className={'cursor-pointer rounded-xl border px-3.5 py-3 transition ' + (form === f.id ? 'border-[#13406E] bg-[#EEF3F9]' : 'border-[#DDE1E7] hover:border-[#13406E]')}>
              <span className="flex items-center gap-2"><input type="radio" name="cart-form" value={f.id} checked={form === f.id} onChange={() => setForm(f.id)} className="accent-[#13406E]" /><b className="text-[14px] text-[#16202A]">{f.label}</b></span>
              <span className="mt-1 block text-[12px] text-[#6B7684]">{f.hint}</span>
            </label>)}
          </div>
        </fieldset>

        <fieldset className="mt-4">
          <legend className="mb-1 text-[13px] font-semibold text-[#3F4954]">양식 위쪽 칸 <span className="font-normal text-[#8A93A0]">· 선택 (비워 두면 빈칸으로 출력)</span></legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {headerFields.map((h) => <label key={h.key} className="text-[12px] text-[#6B7684]">{h.label}
              <input type={h.type || 'text'} value={header[h.key] || ''} onChange={(e) => setHeader((s) => ({ ...s, [h.key]: e.target.value }))}
                className="mt-0.5 h-9 w-full rounded-lg border border-[#E3E6EB] px-2.5 text-[13px] text-[#16202A] outline-none focus:border-[#13406E]" />
            </label>)}
          </div>
        </fieldset>

        {current.needs && items.length > 0 && <fieldset className="mt-4">
          <legend className="mb-1 flex w-full items-center gap-2 text-[13px] font-semibold text-[#3F4954]">필요 수량 <span className="font-normal text-[#8A93A0]">· 부품마다 정해 두면 다음에도 그대로 쓰고, 부품 상세에서도 보입니다</span></legend>
          <div className="max-h-64 overflow-y-auto rounded-xl border border-[#E6E8EC]">
            <table className="w-full text-[13px]"><thead className="sticky top-0 bg-[#FAFBFC] text-[11.5px] text-[#6B7684]"><tr><th className="w-10 px-2 py-1.5 text-left font-medium">No.</th><th className="px-2 py-1.5 text-left font-medium">부품</th><th className="w-28 px-2 py-1.5 text-right font-medium">필요 수량</th></tr></thead>
              <tbody>{items.map((it, i) => { const v = needOf(it.key); const dirty = it.key in edits && String(cleanNeed(edits[it.key])) !== String(needs.get(it.key)?.quantity ?? ''); return <tr key={it.key + i} className="border-t border-[#F1F3F6]">
                <td className="px-2 py-1.5 tabular-nums text-[#8A93A0]">{i + 1}</td>
                <td className="min-w-0 px-2 py-1.5"><span className="font-medium text-[#13406E]">{it.part_no || '품번 없음'}</span> <span className="text-[#6B7684]">· {it.manufacturer || '-'}</span><span className="block truncate text-[12px] text-[#3F4954]">{it.product_name}</span></td>
                <td className="px-2 py-1.5 text-right"><input type="number" min="0" step="any" inputMode="decimal" value={v} onChange={(e) => setEdits((s) => ({ ...s, [it.key]: e.target.value }))} placeholder="미정" aria-label={(it.part_no || it.product_name) + ' 필요 수량'}
                  className={'h-8 w-20 rounded-lg border px-2 text-right text-[13px] tabular-nums outline-none focus:border-[#13406E] ' + (dirty ? 'border-[#E8A600] bg-[#FFFBEF]' : 'border-[#E3E6EB]')} /></td>
              </tr>; })}</tbody></table>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px]">
            <span className={changedNeeds.length ? 'text-[#A5620C]' : 'text-[#8A93A0]'}>{changedNeeds.length ? `고친 필요 수량 ${changedNeeds.length}개 · 내려받을 때 함께 저장됩니다` : needMsg || '비워 두면 양식의 필요 재고 칸도 빈칸으로 나옵니다.'}</span>
            <button type="button" disabled={!changedNeeds.length || savingNeeds || busy} onClick={() => saveNeeds().catch((err) => setError(friendlyError(err) || '필요 수량을 저장하지 못했습니다.'))} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#13406E] px-3 py-1 text-[12.5px] font-medium text-[#13406E] hover:bg-[#EEF3F9] disabled:opacity-40">{savingNeeds && <Loader2 className="h-3.5 w-3.5 animate-spin" />}필요 수량 저장</button>
          </div>
        </fieldset>}

        <label className="mt-4 block text-[13px] font-semibold text-[#3F4954]">파일 이름에 붙일 이름 <span className="font-normal text-[#8A93A0]">· {presetName ? '불러온 프리셋 이름' : '선택'}</span>
          <input value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} placeholder="예: 월간 필수 부품"
            className="mt-1 h-9 w-full rounded-lg border border-[#E3E6EB] px-2.5 text-[13px] font-normal text-[#16202A] outline-none focus:border-[#13406E]" />
          <span className="mt-1 block break-all text-[11.5px] font-normal text-[#8A93A0]">파일 이름: {fileHint}</span>
        </label>

        <p className="mt-3 rounded-lg bg-[#F8FAFC] px-3 py-2 text-[12px] leading-5 text-[#6B7684]">{current.fills} 카트에 담은 순서 그대로 채웁니다. 글자가 칸보다 길면 글씨를 줄여 칸에 맞춥니다.</p>
        {error && <p role="alert" className="mt-3 rounded-lg border border-[#F3D2CE] bg-[#FDF3F2] px-3 py-2 text-[12.5px] text-[#B23B2E]">{error}</p>}
        {done && <p role="status" className="mt-3 rounded-lg border border-[#CFE6D8] bg-[#F1FAF4] px-3 py-2 text-[12.5px] text-[#2E7D4F]">{done}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-[#DDE1E7] px-4 py-2.5 text-[13.5px] font-medium text-[#3F4954] hover:bg-[#F5F7FA]">닫기</button>
          <button type="button" disabled={busy} onClick={run} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-5 py-2.5 text-[13.5px] font-medium text-white hover:bg-[#0F3358] disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}{CART_FORMS.find((f) => f.id === form)?.label}{items.length ? '' : ' 빈 양식'} 내려받기
          </button>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
