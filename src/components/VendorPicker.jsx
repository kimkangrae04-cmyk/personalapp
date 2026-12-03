import { useMemo, useState } from 'react';
import { ChevronDown, Store } from 'lucide-react';
import { UNDECIDED_VENDOR } from '@/lib/purchases';

// allowUndecided: 미래 날짜 매입(매입 예정)일 때만 '미정'을 고를 수 있다.
export default function VendorPicker({ value, onChange, vendors = [], placeholder = '거래처명을 입력하거나 선택하세요', allowUndecided = true }) {
  const [open, setOpen] = useState(false);
  const text = String(value || '');
  const trimmed = text.trim();
  const query = trimmed.toLowerCase();

  const matches = useMemo(() => {
    const list = query ? vendors.filter((v) => v.name.toLowerCase().includes(query)) : vendors;
    return list.slice(0, 8);
  }, [vendors, query]);

  const isSaved = vendors.some((v) => v.name === trimmed);
  const undecided = trimmed === UNDECIDED_VENDOR;

  return (
    <div className="relative w-full">
      <div className="flex items-center gap-2 rounded-xl border border-[#DDE1E7] bg-white pl-3 pr-1.5 transition focus-within:border-[#13406E] focus-within:ring-2 focus-within:ring-[#13406E]/10">
        <Store className="h-4 w-4 shrink-0 text-[#8A93A0]" />
        <input
          value={text}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={placeholder}
          className="h-11 w-full min-w-0 bg-transparent text-[14px] outline-none placeholder:text-[#A6AEB9]"
        />
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            setOpen((prev) => !prev);
          }}
          className="rounded-lg p-1.5 text-[#8A93A0] transition hover:text-[#13406E]"
          aria-label="거래처 목록"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      {open && (
        <div className="absolute z-30 mt-1.5 max-h-64 w-full overflow-auto rounded-xl border border-[#E3E6EB] bg-white py-1 shadow-[0_14px_34px_rgba(16,32,54,0.14)]">
          {allowUndecided && <button
            type="button"
            onMouseDown={(e) => { e.preventDefault(); onChange(UNDECIDED_VENDOR); setOpen(false); }}
            className="flex w-full items-center justify-between gap-3 border-b border-[#EEF0F3] px-3 py-2 text-left transition hover:bg-[#F4F7FA]"
          >
            <span className="text-[13.5px] font-medium text-[#A5620C]">미정</span>
            <span className="shrink-0 text-[11.5px] text-[#98A1AC]">거래처가 아직 정해지지 않음</span>
          </button>}
          {matches.length > 0 && <div className="px-3 py-1.5 text-[11.5px] font-semibold text-[#98A1AC]">저장된 거래처</div>}
          {matches.map((vendor) => (
            <button
              key={vendor.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(vendor.name);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition hover:bg-[#F4F7FA]"
            >
              <span className="truncate text-[13.5px] text-[#16202A]">{vendor.name}</span>
              {vendor.memo ? <span className="shrink-0 text-[11.5px] text-[#98A1AC]">{vendor.memo}</span> : null}
            </button>
          ))}
        </div>
      )}

      {undecided && !allowUndecided ? (
        <p className="mt-1.5 pl-1 text-[11.5px] text-[#B23B2E]">'미정'은 미래 날짜(매입 예정)에만 쓸 수 있습니다. 거래처를 입력하거나 매입 날짜를 바꿔 주세요.</p>
      ) : undecided ? (
        <p className="mt-1.5 pl-1 text-[11.5px] text-[#A5620C]">거래처 미정으로 저장합니다. 거래처 목록에는 추가되지 않고, 나중에 날짜별 매입 내역에서 거래처를 정할 수 있습니다.</p>
      ) : trimmed && !isSaved && (
        <p className="mt-1.5 pl-1 text-[11.5px] text-[#A5620C]">새 거래처로 저장됩니다.</p>
      )}
    </div>
  );
}