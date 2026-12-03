import { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sparkles, Undo2 } from 'lucide-react';
import { loadParts } from '@/lib/parts';
import { usePartOems, withOem } from '@/lib/part-oem';
import { looseKey } from '@/lib/search';

// 호환 정품(OEM) 번호 자동 채우기
// 예: 81.46610-6836 부품에 정품 번호 [6836, 6837, 6807, 6808]을 넣어 두었다면,
//     다음에 81.46610-6837 을 매입할 때 정품 번호 칸이 비어 있으면 그 4개를 자동으로 채운다.
// 같은 번호인지는 띄어쓰기·점·하이픈 차이를 무시하고 본다.

/** 번호 → 그 번호가 정품 번호 목록에 들어 있는(또는 그 번호가 품번인) 부품들 */
export function useOemGroups() {
  const { data: parts = [] } = useQuery({ queryKey: ['parts-for-links'], queryFn: loadParts, staleTime: 120_000 });
  const oems = usePartOems();
  return useMemo(() => {
    const index = new Map();
    for (const raw of parts) {
      const p = withOem(raw, oems.get(raw.key));
      if (!p.oem_numbers.length) continue;
      for (const n of new Set([...p.oem_numbers, p.part_no].map(looseKey).filter(Boolean))) {
        if (!index.has(n)) index.set(n, []);
        index.get(n).push(p);
      }
    }
    /** partNo(+ 자기 자신 부품 키 selfKey) → { numbers, sources, oemManufacturer } | null */
    return (partNo, selfKey = '') => {
      const k = looseKey(partNo);
      if (!k) return null;
      const sources = (index.get(k) || []).filter((p) => p.key !== selfKey);
      if (!sources.length) return null;
      const seen = new Set(), numbers = [];
      for (const p of sources) for (const n of p.oem_numbers) { const lk = looseKey(n); if (lk && !seen.has(lk)) { seen.add(lk); numbers.push(n); } }
      if (!numbers.length) return null;
      return { numbers: numbers.slice(0, 30), sources, oemManufacturer: sources.find((p) => p.oem_manufacturer)?.oem_manufacturer || '' };
    };
  }, [parts, oems]);
}

/**
 * 품목 하나에 붙여 쓴다. 품번을 다 입력했을 때 정품 번호 칸이 비어 있으면 채우고, 채운 사실을 한 줄로 알려 준다.
 * state: { partNo, selfKey, numbers, oemManufacturer, auto: { for, from } | undefined, skip }
 * onFill({ numbers, oemManufacturer, auto }) · onClear() · onUndo()
 */
export function OemAutoFill({ partNo, selfKey, numbers, auto, skip, onFill, onClear, onUndo }) {
  const suggest = useOemGroups();
  const timer = useRef(null);
  const key = looseKey(partNo);
  // 잠시 뒤에 실행되므로, 그 사이 다른 칸을 고쳐도 덮어쓰지 않게 항상 최신 값·함수를 쓴다
  const latest = useRef();
  latest.current = { partNo, selfKey, numbers, auto, onFill, onClear };
  useEffect(() => {
    clearTimeout(timer.current);
    if (skip) return undefined;
    timer.current = setTimeout(() => {
      const { partNo, selfKey, numbers, auto, onFill, onClear } = latest.current;
      // 자동으로 채운 뒤 품번이 바뀌었으면: 새 번호로 다시 찾고, 없으면 자동으로 채운 것을 지운다
      if (auto && auto.for !== key) {
        const next = suggest(partNo, selfKey);
        if (next) onFill({ numbers: next.numbers, oemManufacturer: next.oemManufacturer, auto: { for: key, from: label(next.sources) } });
        else onClear();
        return;
      }
      if (auto || (numbers || []).length) return;
      const found = suggest(partNo, selfKey);
      if (found) onFill({ numbers: found.numbers, oemManufacturer: found.oemManufacturer, auto: { for: key, from: label(found.sources) } });
    }, 350);
    return () => clearTimeout(timer.current);
  }, [key, skip, suggest]);

  if (!auto || skip || !(numbers || []).length) return null;
  return <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#0B5E4E]">
    <Sparkles className="h-3.5 w-3.5" />호환 정품 번호 {numbers.length}개를 자동으로 채웠어요 <span className="text-[#6B7684]">({auto.from}에 등록된 번호)</span>
    <button type="button" onClick={onUndo} className="inline-flex items-center gap-0.5 rounded px-1 text-[#5C6672] underline hover:text-[#13406E]"><Undo2 className="h-3 w-3" />되돌리기</button>
  </p>;
}

const label = (sources) => {
  const first = sources[0];
  const name = [first.part_no || first.product_name, first.manufacturer].filter(Boolean).join(' · ');
  return sources.length > 1 ? `${name} 외 ${sources.length - 1}개 부품` : name;
};
