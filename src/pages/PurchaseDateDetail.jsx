import { friendlyError } from '@/lib/format';
import PurchaseStatus from '@/components/PurchaseStatus';
import { useVat } from '@/hooks/use-vat';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, FileSpreadsheet, Loader2, Plus, Printer, Tag, Trash2, X } from 'lucide-react';
import { readColorInk, readShowUnitPrice } from '@/lib/print-ink';
import QuoteForm from '@/components/QuoteForm';
import DateQuotes from '@/components/DateQuotes';
import BlockEditor from '@/components/BlockEditor';
import VendorGroup from '@/components/PurchaseVendorGroup';
import { ensureManufacturers } from '@/lib/catalog';
import { queryClientInstance } from '@/lib/query-client';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { formatDateKo, num, weekdayKo, won } from '@/lib/format';
import { downloadLedger, emptyBlock, ensureVendors, hasUndecidedVendor, listDateItems, listVendors, savePurchase, UNDECIDED_ONLY_FUTURE_MESSAGE, UNDECIDED_VENDOR } from '@/lib/purchases';
import { statusForDate } from '@/lib/purchase-status';
import { confirmCheaper } from '@/lib/cheaper-confirm';
import { alertHazard, blockHazards } from '@/lib/hazard-guard';
import { HAZARD_MESSAGE, findHazardItems } from '@/lib/part-flags';
import { confirmDialog } from '@/lib/confirm-dialog';
import { resolveNames } from '@/lib/name-conflicts';

export default function PurchaseDateDetail() {
  const { lineAmount } = useVat();
  const { date } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [items, setItems] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [searchParams] = useSearchParams();
  const [quoting, setQuoting] = useState(() => searchParams.get('quote') === '1'); // 단가 추가(매입하지 않고 물어본 단가)
  const [addBlocks, setAddBlocks] = useState([emptyBlock()]);
  const [saving, setSaving] = useState(false);
  const planned = statusForDate(date) === 'planned';

  const load = useCallback(async () => {
    const rows = await listDateItems(date);
    setItems(rows);
  }, [date]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    listVendors().then(setVendors);
  }, []);

  const groups = useMemo(() => {
    const map = new Map();
    items.forEach((item) => {
      const key = item.vendor_name || '거래처 미지정';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    });
    return [...map.entries()].map(([vendor, list]) => ({ vendor, list }));
  }, [items]);

  const total = items.reduce((sum, item) => sum + lineAmount(item), 0);

  // 인쇄: 엑셀을 거치지 않고 거래 관리자가 직접(윈도우 인쇄 창에서 프린터 고르기)
  const [printing, setPrinting] = useState(false);
  const canPrint = typeof window !== 'undefined' && Boolean(window.tmLocal?.printLedgerDays);
  const handlePrint = async () => {
    setPrinting(true);
    try {
      const res = await window.tmLocal.printLedgerDays({ dates: [date], colorInk: readColorInk(), showUnitPrice: readShowUnitPrice(), dialog: true });
      if (!res?.files?.length) toast({ title: '인쇄할 내역이 없습니다', description: '품목을 먼저 등록해 주세요.' });
    } catch (error) {
      toast({ title: '인쇄하지 못했습니다', description: String(error?.message || error).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '') });
    } finally { setPrinting(false); }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await downloadLedger({ mode: 'date', date });
      if (res?.empty) {
        toast({ title: '내보낼 내역이 없습니다', description: '품목을 먼저 등록해 주세요.' });
      } else {
        toast({ title: '엑셀 파일을 내려받았습니다', description: `${res.filename} (${res.count}건)` });
      }
    } catch (error) {
      toast({ title: '내려받지 못했습니다', description: friendlyError(error) || '잠시 후 다시 시도해 주세요.' });
    } finally {
      setExporting(false);
    }
  };

  const handleUpdateItem = async (id, patch, { quiet = false } = {}) => {
    // 수량만 바로 고칠 때(표의 −/+): 이름 확인 없이 수량만 저장하고 알림도 띄우지 않는다.
    if (quiet && Object.keys(patch).every((k) => k === 'quantity')) {
      const updated = await base44.entities.PurchaseItem.update(id, patch);
      queryClientInstance.invalidateQueries({ queryKey: ['purchase-candidates'] });
      setItems((prev) => prev.map((item) => item.id === id ? { ...item, ...patch, ...(updated?.id ? updated : {}) } : item));
      return;
    }
    // 같은 부품(품번+제조사)의 다른 기록과 부품명이 다르면 물어본다.
    const current = items.find((item) => item.id === id) || {};
    const row = { part_no: patch.part_no ?? current.part_no, manufacturer: patch.manufacturer ?? current.manufacturer, product_name: patch.product_name ?? current.product_name };
    // 다른 부품으로 바꿀 때 그 부품이 위험 품목이면 막는다.
    if (['part_no', 'manufacturer', 'product_name'].some((k) => k in patch)) {
      const hazards = await findHazardItems([{ items: [row] }]);
      if (hazards.length) { await alertHazard(hazards); throw new Error(HAZARD_MESSAGE); }
    }
    const renamed = await resolveNames([row], { excludeIds: [id] });
    patch = { ...patch, product_name: row.product_name };
    await ensureManufacturers([patch.manufacturer,patch.oem_manufacturer]);
    const updated = await base44.entities.PurchaseItem.update(id, patch);
    queryClientInstance.invalidateQueries({ queryKey: ['purchase-candidates'] });
    setItems((prev) => prev.map((item) => item.id === id ? { ...item, ...patch, ...(updated?.id ? updated : {}) } : item));
    if (renamed) await load();
    toast({ title: '수정했습니다', description: '변경 내용은 엑셀 출력에도 반영됩니다.' });
  };

  // 거래처 '미정' 품목의 거래처를 정하거나, 잘못 넣은 품목을 다른 거래처로 옮긴다(거래처 칸만 바꾼다).
  // 이미 있는 거래처는 대소문자·띄어쓰기 차이 없이 그 이름으로 맞춘다. PhotoDrop 등 다른 프로그램도 같은 기록을 보므로 바로 반영된다.
  const handleSetVendor = async (list, typed, { from } = {}) => {
    const known = vendors.find((v) => String(v.name || '').trim().toLowerCase() === typed.trim().toLowerCase());
    const name = known ? String(known.name).trim() : typed.trim();
    if (!name || name === UNDECIDED_VENDOR) throw new Error('옮길 거래처를 입력해 주세요.');
    await ensureVendors([name]);
    for (let i = 0; i < list.length; i += 6) await Promise.all(list.slice(i, i + 6).map((item) => base44.entities.PurchaseItem.update(item.id, { vendor_name: name })));
    queryClientInstance.invalidateQueries({ queryKey: ['purchase-candidates'] });
    listVendors().then(setVendors);
    await load();
    toast({ title: from && from !== UNDECIDED_VENDOR ? '거래처를 바꿨습니다' : '거래처를 정했습니다', description: `${list.length}개 품목: ${from && from !== UNDECIDED_VENDOR ? from + ' → ' : ''}${name}` });
  };

  const handleAddToVendor = async (block) => {
    if (await blockHazards([block])) return false;
    if (!(await confirmCheaper([block]))) return false;
    const count = await savePurchase(date, [block]);
    if (!count) throw new Error('품번 또는 제품명을 1건 이상 입력해 주세요.');
    await load();
    toast({ title: '추가했습니다', description: `${block.vendor}에 ${count}개 품목을 추가했습니다.` });
  };

  const handleDeleteItem = async (item) => {
    if (!(await confirmDialog({ title: `${item.product_name || item.part_no || '품목'}을(를) 삭제할까요?`, confirmLabel: '삭제' }))) return;
    await base44.entities.PurchaseItem.delete(item.id);
    await load();
    toast({ title: '삭제했습니다' });
  };

  const handleDeleteDate = async () => {
    if (!(await confirmDialog({ title: `${formatDateKo(date)} 매입 내역 ${items.length}건을 모두 삭제할까요?`, confirmLabel: '모두 삭제' }))) return;
    await base44.entities.PurchaseItem.deleteMany({ purchase_date: date });
    toast({ title: '삭제했습니다', description: `${formatDateKo(date)} 매입 내역을 삭제했습니다.` });
    navigate('/history');
  };

  const handleAdd = async () => {
    const ready = addBlocks.some(
      (block) =>
        String(block.vendor || '').trim() &&
        block.items.some((item) => String(item.product_name || '').trim() || String(item.part_no || '').trim())
    );
    if (!ready) {
      toast({ title: '거래처와 품목을 입력해 주세요', description: '품번 또는 제품명을 1건 이상 입력해 주세요.' });
      return;
    }
    if (!planned && hasUndecidedVendor(addBlocks)) {
      toast({ title: '거래처를 정해 주세요', description: UNDECIDED_ONLY_FUTURE_MESSAGE });
      return;
    }
    if (await blockHazards(addBlocks)) return;
    if (!(await confirmCheaper(addBlocks))) return;
    setSaving(true);
    try {
      const saved = await savePurchase(date, addBlocks);
      setAddBlocks([emptyBlock()]);
      setAdding(false);
      await load();
      toast({ title: '추가했습니다', description: `${saved}건을 등록했습니다.` });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Link to="/history" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#6B7684] transition hover:text-[#13406E]">
          <ArrowLeft className="h-3.5 w-3.5" /> 매입 내역
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-semibold tracking-[-0.02em]">{formatDateKo(date)}</h1>
            <p className="mt-1.5 text-[13.5px] text-[#6B7684]">
              {weekdayKo(date)}요일 · {num(items.length)}개 품목 · 합계 {won(total)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setQuoting((prev) => !prev); setAdding(false); }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8DEE6] bg-white px-4 py-2.5 text-[13.5px] font-medium text-[#5C6672] transition hover:border-[#13406E] hover:text-[#13406E]"
            >
              {quoting ? <X className="h-4 w-4" /> : <Tag className="h-4 w-4" />} 단가 추가
            </button>
            <button
              type="button"
              onClick={() => { setAdding((prev) => !prev); setQuoting(false); }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8DEE6] bg-white px-4 py-2.5 text-[13.5px] font-medium text-[#5C6672] transition hover:border-[#13406E] hover:text-[#13406E]"
            >
              {adding ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />} 품목 추가
            </button>
            {canPrint && <button
              type="button"
              onClick={handlePrint}
              disabled={printing || !items.length}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#13406E] bg-white px-4 py-2.5 text-[13.5px] font-medium text-[#13406E] transition hover:bg-[#F4F8FC] disabled:opacity-40"
            >
              {printing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} 양식 인쇄
            </button>}
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting || !items.length}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2.5 text-[13.5px] font-medium text-white shadow-[0_2px_10px_rgba(19,64,110,0.25)] transition hover:bg-[#0F3358] disabled:opacity-40"
            >
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} 엑셀 양식으로 내려받기
            </button>
          </div>
        </div>
      </div>

      {!loading && items.length>0 && <PurchaseStatus items={items} onConfirmed={async()=>{await load();}} onCancelled={async()=>{await load();}} />}
      {quoting && <QuoteForm date={date} vendors={vendors} onCancel={() => setQuoting(false)} onDone={(n) => { setQuoting(false); toast({ title: '단가를 저장했습니다', description: `${n}건 · 매입 내역에는 들어가지 않고, 더 싼 단가 확인에 쓰입니다.` }); }} />}
      <DateQuotes date={date} />
      {adding && (
        <div className="space-y-3 rounded-2xl border border-[#DCE4EE] bg-[#F8FAFC] p-4">
          <p className="text-[13px] font-semibold text-[#13406E]">이 매입일에 품목 추가</p>
          <BlockEditor blocks={addBlocks} onChange={setAddBlocks} vendors={vendors} allowUndecided={planned} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setAddBlocks([emptyBlock()]);
              }}
              className="rounded-xl border border-[#D8DEE6] bg-white px-4 py-2.5 text-[13px] font-medium text-[#5C6672]"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleAdd}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2.5 text-[13px] font-medium text-white disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} 저장
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#E6E8EC] bg-white py-20 text-[13.5px] text-[#8A93A0]">
          <Loader2 className="h-4 w-4 animate-spin" /> 불러오는 중입니다
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DDE1E6] bg-white px-6 py-16 text-center text-[13.5px] text-[#8A93A0]">
          이 날짜에 등록된 품목이 없습니다.
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => (
            <VendorGroup key={group.vendor} group={group} onDelete={handleDeleteItem} onUpdate={handleUpdateItem} onAdd={handleAddToVendor} onSetVendor={handleSetVendor} vendors={vendors} />
          ))}
        </div>
      )}

      {items.length > 0 && (
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={handleDeleteDate}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium text-[#B23B2E] transition hover:bg-[#FDF3F2]"
          >
            <Trash2 className="h-3.5 w-3.5" /> 이 매입일 내역 전체 삭제
          </button>
        </div>
      )}
    </div>
  );
}

