import { alertDialog } from '@/lib/confirm-dialog';
import { HAZARD_MESSAGE, findHazardItems } from '@/lib/part-flags';

/** 위험 품목 안내 창 */
export function alertHazard(list) {
  return alertDialog({
    tone: 'danger',
    title: HAZARD_MESSAGE,
    description: list?.length ? '아래 품목을 빼고 다시 저장해 주세요.' : '',
    body: list?.length ? <ul className="space-y-2">{list.map((w) => <li key={w.key} className="rounded-xl border-2 border-[#D93025] bg-[#FFF6F5] px-3.5 py-2.5">
      <p className="text-[13px] font-semibold text-[#B3261E]">{w.name}</p>
      <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] text-[#16202A]">{w.hazard.reason}</p>
    </li>)}</ul> : undefined,
  });
}

/**
 * 매입(주문) 저장 전에 부른다. 위험 품목이 있으면 안내 창을 띄우고 true(막음)를 돌려준다.
 */
export async function blockHazards(blocks) {
  const list = await findHazardItems(blocks);
  if (!list.length) return false;
  await alertHazard(list);
  return true;
}
