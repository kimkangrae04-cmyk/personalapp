import { useState } from 'react';
import { AlertTriangle, Pencil, X } from 'lucide-react';

const tri = 'h-4 w-4 shrink-0 text-[#9A5B00]';

/** 사진 크게 보기 */
export function PhotoViewer({ photo, onClose }) {
  if (!photo) return null;
  return <div role="dialog" aria-label="사진 크게 보기" className="fixed inset-0 z-50 flex flex-col bg-black/80 p-3" onClick={onClose}>
    <button type="button" onClick={onClose} aria-label="닫기" className="ml-auto rounded-lg p-1.5 text-white hover:bg-white/10"><X className="h-5 w-5" /></button>
    <img src={photo.url} alt={photo.caption || '주의 사진'} className="min-h-0 flex-1 object-contain" />
    {photo.caption && <p className="pt-2 text-center text-[13px] text-white">{photo.caption}</p>}
  </div>;
}

/** 사진 줄: 누르면 크게 */
export function PhotoStrip({ images, onOpen }) {
  if (!images?.length) return null;
  return <div className="flex gap-1.5 overflow-x-auto pb-0.5">
    {images.map((img, i) => <button key={img.url + i} type="button" onClick={() => onOpen(img)} title={img.caption || '사진 크게 보기'} aria-label={img.caption ? `사진: ${img.caption}` : `사진 ${i + 1} 크게 보기`}
      className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[#F0DDB3] bg-white"><img src={img.url} alt="" className="h-full w-full object-cover" /></button>)}
  </div>;
}

/**
 * 실무자 모드에서 치는 품번이 현장 주의 묶음에 들어 있으면 입력칸 아래에 뜨는 카드.
 * checked: { [group.id]: Set(확인 항목 번호) }
 */
export default function CautionCard({ groups, selfNo, selfKey, checked = {}, onCheck, onEdit, title = '현장 조달 주의' }) {
  const [photo, setPhoto] = useState(null);
  if (!groups.length) return null;
  const loose = (v) => String(v || '').replace(/[^0-9a-z]/gi, '').toLowerCase();
  const same = (p) => (selfKey && p.key === selfKey) || (loose(selfNo) && loose(p.part_no) === loose(selfNo));
  return <>
    {groups.map((g) => {
      const others = g.parts.filter((p) => !same(p));
      const self = g.parts.find(same);
      const done = checked[g.id] || new Set();
      return <section key={g.id} aria-label={`현장 조달 주의: ${g.name}`} className="overflow-hidden rounded-xl border-[1.5px] border-[#E7B44F] bg-[#FFFBF1]">
        <div className="flex items-center gap-2 border-b border-[#F3D594] bg-[#FFF1CF] px-3 py-1.5">
          <AlertTriangle className={tri} />
          <span className="text-[12.5px] font-bold text-[#7A4B00]">{title}</span>
          <span className="ml-auto truncate rounded-full border border-[#F0CF85] bg-white px-2 text-[11px] text-[#7A4B00]">{g.name}</span>
          {onEdit && <button type="button" onClick={() => onEdit(g)} aria-label={`${g.name} 고치기`} title="이 주의 묶음 고치기" className="rounded p-0.5 text-[#7A4B00] hover:bg-white"><Pencil className="h-3.5 w-3.5" /></button>}
        </div>
        <div className="space-y-2 px-3 py-2.5">
          {self?.label && <p className="text-[12.5px] text-[#4A2F00]">이 부품 <b className="rounded bg-[#FFE7AE] px-1.5 py-0.5">{self.label}</b></p>}
          <p className="whitespace-pre-wrap text-[13px] leading-5 text-[#2A2116]">{g.note}</p>
          <PhotoStrip images={g.images} onOpen={setPhoto} />
          {g.checks.length > 0 && <fieldset className="space-y-1">
            <legend className="mb-1 text-[11px] text-[#6B5A3E]">현장 확인</legend>
            {g.checks.map((c, i) => <label key={i} className="flex items-center gap-2 text-[12.5px]">
              {onCheck ? <input type="checkbox" checked={done.has(i)} onChange={() => onCheck(g.id, i)} className="h-4 w-4 accent-[#9A5B00]" /> : <span aria-hidden="true" className="text-[#9A5B00]">□</span>}{c}
            </label>)}
          </fieldset>}
          {others.length > 0 && <div className="space-y-1">
            <p className="text-[11px] text-[#6B5A3E]">같은 묶음 · 헷갈리기 쉬운 부품</p>
            {others.map((p) => <div key={p.key} className="flex items-center gap-2 rounded-lg border border-[#F0DDB3] bg-white px-2.5 py-1.5">
              <span className="text-[12.5px] font-semibold">{p.part_no || p.product_name}</span>
              {p.label && <b className="shrink-0 rounded bg-[#FFE7AE] px-1.5 text-[11.5px] text-[#4A2F00]">{p.label}</b>}
              {p.manufacturer && <span className="text-[11px] text-[#6B7684]">{p.manufacturer}</span>}
              {p.product_name && p.part_no && <span className="truncate text-[11px] text-[#6B7684]">{p.product_name}</span>}
            </div>)}
          </div>}
        </div>
      </section>;
    })}
    <PhotoViewer photo={photo} onClose={() => setPhoto(null)} />
  </>;
}
