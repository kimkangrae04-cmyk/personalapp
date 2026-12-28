import { confirmDialog } from '@/lib/confirm-dialog';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Eraser, FileSpreadsheet, Loader2, Package, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import CartFormDialog from '@/components/CartFormDialog';
import CartPresetPanel from '@/components/CartPresetPanel';
import { setActivePreset, useActivePreset } from '@/lib/cart-presets';
import SpecBadges from '@/components/SpecBadges';
import FitmentBadges from '@/components/FitmentBadges';
import FitmentFilter from '@/components/FitmentFilter';
import { emptyFitFilter, fitFilterCount, matchesFitment } from '@/lib/part-fitment';
import { usePartFitments, withFitments } from '@/lib/part-fitment-store';
import { usePartSpecs } from '@/lib/part-spec-store';
import { loadParts } from '@/lib/parts';
import { selectParts } from '@/lib/part-filters';
import { usePartOems, withOem } from '@/lib/part-oem';
import { usePartNicknames, withNicknames } from '@/lib/part-nicknames';
import { NicknameLine } from '@/components/PartNicknames';
import { PartFlagIcons } from '@/components/PartFlags';
import { flagStripe, usePartFlags } from '@/lib/part-flags';
import { classValue, useFacetList, usePartClasses } from '@/lib/part-class';
import { facetCounts } from '@/lib/part-facets';
import PartClassFilter, { matchesClass, partSystemKeys, partTypeKey } from '@/components/PartClassFilter';
import PartsControls from '@/components/PartsControls';
import ClassBadges from '@/components/ClassBadges';
import PartDetailModal from '@/components/PartDetailModal';
import { usePartImages } from '@/hooks/use-part-images';
import { addToCart, clearCart, moveCartItem, removeCartItems, updateCartItem, useCart } from '@/lib/cart';
import { useVat } from '@/hooks/use-vat';
import { num, won } from '@/lib/format';

const cell = 'h-9 rounded-lg border border-[#E3E6EB] bg-white px-2 text-[13px] outline-none focus:border-[#13406E]';

/** 카트: 부품 검색(부품 목록과 같은 검색·필터)으로 담고, 수량·단가·비고를 정리한다. */
export default function Cart() {
  const cart = useCart();
  const { lineAmount } = useVat();
  const [selected, setSelected] = useState(new Set());
  const [detail, setDetail] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const activePreset = useActivePreset();
  // ── 부품 검색: 부품 목록과 같은 방식(품번·정품 번호 전체·제조사·제품명·거래처·비고·분류, 구분자 무시) ──
  const { data: raw = [], isLoading, error } = useQuery({ queryKey: ['parts-for-links'], queryFn: loadParts, staleTime: 120_000 });
  const oems = usePartOems();
  const nicks = usePartNicknames();
  const flagsOf = usePartFlags();
  const facets = useFacetList();
  const classes = usePartClasses();
  const fits = usePartFitments();
  const specs = usePartSpecs();
  const { images } = usePartImages();
  const parts = useMemo(() => raw.map((p) => { const c = classValue(classes.get(p.key), facets); return { ...withFitments(withNicknames(withOem(p, oems.get(p.key)), nicks.get(p.key)), fits.get(p.key), specs.get(p.key)?.specs), class_type: c.type, class_systems: c.systems }; }), [raw, oems, nicks, classes, facets, fits, specs]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('recent');
  const [vendors, setVendors] = useState([]);
  const [makers, setMakers] = useState([]);
  const [classSel, setClassSel] = useState({ type: '', system: '' });
  const [fitSel, setFitSel] = useState(emptyFitFilter);
  const [shown, setShown] = useState(20);
  const searched = useMemo(() => selectParts(parts, { query, sort, vendors, manufacturers: makers }), [parts, query, sort, vendors, makers]);
  const classed = useMemo(() => searched.filter((p) => matchesClass(p, classSel)), [searched, classSel]);
  const results = useMemo(() => classed.filter((p) => matchesFitment(p.fitments, fitSel)), [classed, fitSel]);
  const fitted = useMemo(() => searched.filter((p) => matchesFitment(p.fitments, fitSel)), [searched, fitSel]);
  const counts = useMemo(() => facetCounts(fitted, { getType: partTypeKey, getSystems: partSystemKeys, typeId: classSel.type === 'none' ? '' : classSel.type }), [fitted, classSel.type]);
  const filtering = query.trim() || vendors.length || makers.length || classSel.type || classSel.system || fitFilterCount(fitSel);
  const inCart = useMemo(() => new Map(cart.map((it) => [it.key, it])), [cart]);

  const allSelected = cart.length > 0 && selected.size === cart.length;
  const toggle = (id) => setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  // 양식 출력: 체크한 품목만(카트 순서대로). 아무것도 체크하지 않으면 빈 양식. 장착위치는 장착 부위 분류, 거래처는 매입한 거래처.
  const partByKey = useMemo(() => new Map(parts.map((p) => [p.key, p])), [parts]);
  const formItems = useMemo(() => cart.filter((it) => selected.has(it.id)).map((it) => {
    const c = classValue(classes.get(it.key), facets);
    return { key: it.key, part_no: it.part_no || '', manufacturer: it.manufacturer || '', product_name: it.product_name || '', quantity: Number(it.quantity) || '', position: c.systems.join(', '), vendor: (partByKey.get(it.key)?.vendors || []).join(', '), oem_numbers: partByKey.get(it.key)?.oem_numbers || [] };
  }), [cart, selected, classes, facets, partByKey]);
  const total = cart.reduce((s, it) => s + lineAmount({ quantity: Number(it.quantity) || 0, unit_price: Number(it.unit_price) || 0 }), 0);

  return <div className="space-y-5">
    <div><h1 className="flex items-center gap-2 text-[26px] font-semibold"><ShoppingCart className="h-6 w-6 text-[#13406E]" />카트</h1>
      <p className="mt-2 text-sm text-[#6B7684]">부품을 미리 담아 두고 수량·단가·비고를 정리합니다. 카트는 이 PC에 저장됩니다.</p></div>

    <section className="space-y-3 rounded-2xl border bg-white p-4">
      <h2 className="font-semibold">부품 검색</h2>
      <label className="flex items-center gap-2 rounded-xl border bg-white px-4 py-3">
        <Search className="h-4 w-4 text-[#8A93A0]" />
        <input aria-label="부품 검색" autoFocus placeholder="품번, 정품(OEM) 번호, 제조사, 제품명, 닉네임, 거래처, 비고, 분류 검색" value={query} onChange={(e) => { setQuery(e.target.value); setShown(20); }} className="w-full bg-transparent text-sm outline-none" />
      </label>
      <PartsControls parts={parts} sort={sort} vendors={vendors} manufacturers={makers} onSort={setSort} onVendors={setVendors} onManufacturers={setMakers} onReset={() => { setSort('recent'); setVendors([]); setMakers([]); setFitSel(emptyFitFilter()); }} />
      <PartClassFilter facets={facets} counts={counts} value={classSel} onChange={(v) => { setClassSel(v); setShown(20); }} />
      <FitmentFilter parts={classed} value={fitSel} onChange={(v) => { setFitSel(v); setShown(20); }} />
      {error ? <p role="alert" className="text-sm text-red-700">부품을 불러오지 못했습니다.</p>
        : isLoading ? <p className="flex items-center gap-2 text-sm text-[#6B7684]"><Loader2 className="h-4 w-4 animate-spin" />부품을 불러오는 중입니다</p>
        : !filtering ? <p className="text-[13px] text-[#8A93A0]">검색어를 입력하거나 분류·거래처·제조사를 고르면 부품이 나옵니다. (전체 {num(parts.length)}종)</p>
        : <>
          <p className="text-[13px] text-[#6B7684]">검색 결과 {num(results.length)}종</p>
          <ul className="divide-y rounded-xl border">
            {results.slice(0, shown).map((p) => { const c = inCart.get(p.key); const f = flagsOf(p.key); return <li key={p.key} className={'flex items-center gap-3 px-3 py-2 ' + flagStripe(f.level)}>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#EEF0F3] bg-[#F5F7FA]">{images.get(p.key) ? <img src={images.get(p.key)} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Package className="h-4 w-4 text-[#C5CBD3]" />}</div>
              <button type="button" onClick={() => setDetail(p)} className="min-w-0 flex-1 text-left">
                <p className="truncate text-sm font-medium text-[#13406E]">{p.part_no || '품번 없음'} · {p.manufacturer || '-'} · {p.product_name || '-'}</p>
                <p className="truncate text-[12px] text-[#8A93A0]">{p.oem_numbers?.length ? 'OEM ' + p.oem_numbers[0] + (p.oem_numbers.length > 1 ? ' +' + (p.oem_numbers.length - 1) : '') + ' · ' : ''}{p.vendors.join(', ') || '매입 기록 없음'} · 최근 {won(p.unit_price)}</p>
                <NicknameLine names={p.nicknames} className="mt-0.5" />
                <ClassBadges part={p} className="mt-0.5" />
                <FitmentBadges partKey={p.key} className="mt-0.5" />
                <SpecBadges partKey={p.key} className="mt-0.5" />
              </button>
              <PartFlagIcons labeled flags={f} />
              <button type="button" onClick={() => addToCart(p)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#13406E] px-3 py-1.5 text-[13px] text-[#13406E] hover:bg-[#EEF3F9]"><Plus className="h-3.5 w-3.5" />{c ? `담기 (${num(c.quantity)})` : '담기'}</button>
            </li>; })}
            {!results.length && <li className="p-6 text-center text-sm text-[#8A93A0]">검색 결과가 없습니다.</li>}
          </ul>
          {results.length > shown && <button type="button" onClick={() => setShown((v) => v + 30)} className="text-sm text-[#13406E] underline">더 보기 ({num(results.length - shown)}종 남음)</button>}
        </>}
    </section>

    <section className="rounded-2xl border bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b p-4">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(cart.map((it) => it.id)))} />{allSelected ? '전체 해제' : '전체 선택'} ({selected.size}/{cart.length})</label>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={() => setFormOpen(true)} className="inline-flex items-center gap-1 rounded-lg bg-[#13406E] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#0F3358] disabled:opacity-40"><FileSpreadsheet className="h-4 w-4" />양식 출력{selected.size ? ` (선택 ${selected.size}개)` : ' (빈 양식)'}</button>
          <button type="button" disabled={!selected.size} onClick={() => { removeCartItems([...selected]); setSelected(new Set()); }} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40"><Trash2 className="h-4 w-4" />선택 삭제</button>
          <button type="button" disabled={!cart.length} onClick={async () => { if (await confirmDialog({ title: '카트를 모두 비울까요?', description: activePreset ? `저장한 '${activePreset.name}' 프리셋은 그대로 남습니다.` : '', confirmLabel: '비우기' })) { clearCart(); setActivePreset(null); setSelected(new Set()); } }} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40"><Eraser className="h-4 w-4" />전체 비우기</button>
        </div>
      </div>
      <CartPresetPanel cart={cart} parts={parts} selected={selected} onLoaded={() => setSelected(new Set())} />
      {!cart.length ? <p className="p-12 text-center text-sm text-[#6B7684]">카트가 비어 있습니다. 위에서 부품을 검색해 담거나, 부품 목록에서 체크한 뒤 "카트에 담기"를 누르세요.</p> :
      <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-sm">
        <thead className="bg-[#FAFBFC] text-xs text-[#6B7684]"><tr>{['', '순서', '부품', '수량', '단가', '금액', '비고', ''].map((t, i) => <th key={i} className="px-3 py-2 text-left font-medium">{t}</th>)}</tr></thead>
        <tbody>{cart.map((it, i) => <tr key={it.id} className={'border-t align-middle ' + flagStripe(flagsOf(it.key).level)}>
          <td className="px-3 py-2"><input type="checkbox" checked={selected.has(it.id)} onChange={() => toggle(it.id)} aria-label="선택" /></td>
          <td className="px-1 py-2"><div className="flex"><button type="button" disabled={i === 0} onClick={() => moveCartItem(it.id, -1)} className="rounded p-1 text-[#98A1AC] disabled:opacity-30" aria-label="위로"><ArrowUp className="h-3.5 w-3.5" /></button><button type="button" disabled={i === cart.length - 1} onClick={() => moveCartItem(it.id, 1)} className="rounded p-1 text-[#98A1AC] disabled:opacity-30" aria-label="아래로"><ArrowDown className="h-3.5 w-3.5" /></button></div></td>
          <td className="px-3 py-2"><button type="button" onClick={() => { const p = parts.find((x) => x.key === it.key); if (p) setDetail(p); }} className="text-left"><span className="font-medium text-[#13406E] underline">{it.part_no || '품번 없음'}</span> · {it.manufacturer || '-'}<span className="block text-[12.5px] text-[#3F4954]">{it.product_name}</span>{it.oem_part_no && <span className="block text-[11.5px] text-[#8A93A0]">OEM {it.oem_part_no}</span>}</button><PartFlagIcons labeled flags={flagsOf(it.key)} className="mt-0.5" /></td>
          <td className="px-3 py-2"><input type="number" min="0" step="any" value={it.quantity} onChange={(e) => updateCartItem(it.id, { quantity: e.target.value })} className={cell + ' w-20 text-right'} aria-label="수량" /></td>
          <td className="px-3 py-2"><input type="number" min="0" step="any" data-private="" aria-label="단가" value={it.unit_price} onChange={(e) => updateCartItem(it.id, { unit_price: e.target.value })} className={cell + ' w-28 text-right'} aria-label="단가" /></td>
          <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">{won(lineAmount({ quantity: Number(it.quantity) || 0, unit_price: Number(it.unit_price) || 0 }))}</td>
          <td className="px-3 py-2"><input value={it.memo || ''} onChange={(e) => updateCartItem(it.id, { memo: e.target.value })} className={cell + ' w-full min-w-[140px]'} placeholder="비고" aria-label="비고" /></td>
          <td className="px-3 py-2"><button type="button" onClick={() => removeCartItems([it.id])} className="rounded p-1.5 text-[#B6BDC7] hover:text-[#C0392B]" aria-label="삭제"><Trash2 className="h-4 w-4" /></button></td>
        </tr>)}</tbody>
      </table></div>}
      {cart.length > 0 && <p className="border-t p-4 text-right text-sm">총액 <b className="ml-1 tabular-nums">{won(total)}</b> <span className="text-xs text-[#8A93A0]">(단가 기본값은 최근 매입 단가 · 설정의 VAT 적용)</span></p>}
    </section>
    {detail && <PartDetailModal part={detail} onClose={() => setDetail(null)} onPart={setDetail} />}
    {formOpen && <CartFormDialog open onClose={() => setFormOpen(false)} items={formItems} scopeLabel={selected.size === cart.length ? '전체' : '중 선택한'} presetName={activePreset?.name || ''} />}
  </div>;
}
