import ClassBadges from '@/components/ClassBadges';
import { useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, Package, Pencil } from 'lucide-react';
import { friendlyError, num, won } from '@/lib/format';
import { setPartImage, uploadPartPhoto } from '@/lib/part-images';
import CopyPartNo from '@/components/CopyPartNo';
import SpecBadges from '@/components/SpecBadges';
import FitmentBadges from '@/components/FitmentBadges';
import { NicknameLine } from '@/components/PartNicknames';
import { PartFlagIcons } from '@/components/PartFlags';
import { flagBorder, usePartFlags } from '@/lib/part-flags';

function VendorChips({ vendors = [] }) {
  if (!vendors.length) return <span className="text-[12px] text-[#AFB6C0]">매입처 없음</span>;
  const shown = vendors.slice(0, 2);
  const rest = vendors.length - shown.length;
  return <div className="flex min-w-0 flex-wrap items-center gap-1" title={vendors.join(', ')}>
    {shown.map((name) => <span key={name} className="max-w-[7.5rem] truncate rounded-md border border-[#E1E5EA] bg-white px-1.5 py-0.5 text-[11.5px] font-medium text-[#3A4552]">{name}</span>)}
    {rest > 0 && <span className="rounded-md bg-[#EEF3F9] px-1.5 py-0.5 text-[11.5px] font-semibold tabular-nums text-[#13406E]">+{rest}</span>}
  </div>;
}

function PartCard({ part, photo, checked, onToggle, onOpen, onRename, flags }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = part.part_no || part.product_name || '부품';
  const oem = [part.oem_manufacturer, part.oem_part_no].filter(Boolean).join(' ');
  const showMin = part.min_price != null && part.min_price < part.unit_price;

  const pick = (event) => { event.stopPropagation(); if (!busy) fileRef.current?.click(); };
  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true); setError('');
    try { await setPartImage(part.key, await uploadPartPhoto(file)); }
    catch (err) { setError(friendlyError(err) || '사진을 올리지 못했습니다.'); }
    finally { setBusy(false); }
  };

  return <article
    tabIndex={0}
    onClick={onOpen}
    onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onOpen(); } }}
    aria-label={title + ' 상세 보기'}
    className={'group flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-white transition hover:shadow-[0_6px_20px_rgba(16,32,54,0.08)] focus:outline focus:outline-2 focus:outline-[#13406E] ' + (flags?.level ? flagBorder(flags.level) + (checked ? ' outline outline-2 outline-offset-2 outline-[#13406E]' : '') : checked ? 'border-[#13406E] ring-1 ring-[#13406E]' : 'border-[#E6E8EC] hover:border-[#C9D3DE]')}>
    <input ref={fileRef} type="file" accept="image/*" className="hidden" onClick={(event) => event.stopPropagation()} onChange={handleFile} aria-label={title + ' 사진 파일 선택'} />

    {/* 사진 */}
    <div className="relative aspect-[4/3] border-b border-[#EEF0F3] bg-white">
      {photo
        ? <img src={photo} alt={title} loading="lazy" className="h-full w-full object-contain p-4" />
        : <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#F7F8FA] text-[#C5CBD3]">
            <Package className="h-8 w-8" strokeWidth={1.3} />
            <button type="button" onClick={pick} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#CFD6DE] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#6B7684] transition hover:border-[#13406E] hover:text-[#13406E]">
              <ImagePlus className="h-3.5 w-3.5" />사진 첨부
            </button>
          </div>}
      <div className="absolute left-3 top-3 flex flex-col items-center gap-1">
        <label onClick={(event) => event.stopPropagation()} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#CFD6DE] bg-white shadow-sm">
          <input type="checkbox" checked={checked} onChange={onToggle} aria-label={title + ' 선택'} className="h-4 w-4 accent-[#13406E]" />
        </label>
      </div>
      {photo && !busy && <button type="button" onClick={pick} aria-label="사진 바꾸기" title="사진 바꾸기"
        className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-lg border border-[#DDE1E7] bg-white/95 text-[#5C6672] opacity-0 shadow-sm transition hover:text-[#13406E] focus:opacity-100 group-hover:opacity-100">
        <Camera className="h-4 w-4" />
      </button>}
      {busy && <div className="absolute inset-0 flex items-center justify-center bg-white/70"><Loader2 className="h-5 w-5 animate-spin text-[#13406E]" /></div>}
    </div>

    {/* 부품 정보 */}
    <div className="flex flex-1 flex-col px-4 pt-3">
      <div className="flex min-w-0 items-center gap-1"><div className="min-w-0"><CopyPartNo value={part.part_no} size="lg" className={part.part_no ? '' : 'text-[15px] font-bold'} /></div><PartFlagIcons labeled flags={flags} className="ml-auto" /></div>
      <div className="mt-0.5 flex min-w-0 items-baseline gap-2 text-[13px]">
        <span className="shrink-0 font-bold text-[#13406E]">{part.manufacturer || '제조사 미입력'}</span>
        {part.part_no && <span className="truncate tabular-nums text-[#3F6E9E]">{part.part_no}</span>}
      </div>
      <div className="mt-0.5 break-words text-[12.5px] tabular-nums text-[#6B7684]">{oem ? <>{part.oem_manufacturer ? '' : 'OEM '}{oem}</> : <span className="text-[#B6BDC7]">OEM 번호 없음</span>}</div>
      <div className="mt-1 flex items-start gap-1"><div className="line-clamp-2 min-w-0 flex-1 text-[13px] leading-[1.35] text-[#16202A]">{part.product_name || '-'}</div>{onRename && <button type="button" onClick={(event) => { event.stopPropagation(); onRename(); }} title="부품 이름 바꾸기" aria-label={(part.product_name || part.part_no) + ' 이름 바꾸기'} className="shrink-0 rounded p-0.5 text-[#98A1AC] hover:bg-[#EEF3F9] hover:text-[#13406E]"><Pencil className="h-3.5 w-3.5" /></button>}</div>
      <NicknameLine names={part.nicknames} className="mt-1" />
      <ClassBadges part={part} className="mt-1" />
      <FitmentBadges partKey={part.key} className="mt-1" />
      <SpecBadges partKey={part.key} className="mt-1" />

      <div className="mt-auto flex items-center justify-end gap-1.5 border-t border-dashed border-[#E6E8EC] pb-2.5 pt-2 text-[12px] text-[#6B7684]">
        {part.planned_quantity > 0 && <span className="mr-auto rounded bg-[#FFF8EC] px-1.5 py-0.5 font-medium text-[#8A5B12]">예정 {num(part.planned_quantity)}</span>}
        누적 수량: <b className="text-[13px] tabular-nums text-[#16202A]">{num(part.total_quantity)}</b>
      </div>
      {error && <p role="alert" onClick={(event) => event.stopPropagation()} className="pb-2 text-[11.5px] text-[#B23B2E]">{error}</p>}
    </div>

    {/* 매입처 · 단가 */}
    <div className="flex items-end justify-between gap-3 border-t border-[#EEF0F3] bg-[#F7F8FA] px-4 py-3">
      <div className="min-w-0">
        <div className="mb-1 text-[10.5px] font-medium text-[#98A1AC]">매입처</div>
        <VendorChips vendors={part.vendors} />
      </div>
      <div className="shrink-0 text-right">
        <div title={part.min_skipped ? '역대 최고 매입가의 부가세가 200원 이하(단가 2,000원 이하)인 부품은 최저가를 비교하지 않습니다.' : undefined} className={'text-[11.5px] tabular-nums ' + (showMin ? 'text-[#2E7D4F]' : 'text-[#98A1AC]')}>
          역대 최저 {part.min_price != null ? won(part.min_price) : '-'}
        </div>
        <div className="text-[19px] font-bold leading-tight tabular-nums text-[#13406E]">{won(part.unit_price)}</div>
        <div className="text-[10.5px] tabular-nums text-[#98A1AC]">{part.last_date ? '최근 매입 ' + part.last_date : '직접 등록 · 매입 전'}</div>
      </div>
    </div>
  </article>;
}

export default function PartCardGrid({ parts, images, selected, onToggle, onOpen, onRename }) {
  const flagsOf = usePartFlags();
  return <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
    {parts.map((part) => <PartCard key={part.key} part={part} photo={images.get(part.key) || ''}
      checked={selected.includes(part.key)} onToggle={() => onToggle(part.key)} onOpen={() => onOpen(part)} onRename={onRename ? () => onRename(part) : undefined} flags={flagsOf(part.key)} />)}
  </div>;
}
