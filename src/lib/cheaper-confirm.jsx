import { cheaperWarnings } from '@/lib/cheaper-history';
import { confirmDialog } from '@/lib/confirm-dialog';
import { won } from '@/lib/format';

/**
 * 더 싸게 들여온 기록이 있는 품목이 있으면 프로그램 확인 창으로 묻는다.
 * 저장해도 되면 true(기록이 없거나 확인 실패도 true — 확인 때문에 저장을 막지 않는다).
 */
export async function confirmCheaper(blocks) {
  let list = [];
  try { list = await cheaperWarnings(blocks); } catch { return true; }
  if (!list.length) return true;
  return confirmDialog({
    tone: 'warning',
    title: `더 싸게 들여온 기록이나 더 싼 제시가가 있는 품목이 ${list.length}개 있습니다`,
    description: '거래처와 당시 단가를 확인해 주세요.',
    confirmLabel: '이 단가로 저장',
    cancelLabel: '단가 다시 보기',
    body: <ul className="space-y-2">
      {list.map((w) => <li key={w.id} className="rounded-xl border border-[#F0D9AE] bg-[#FFF8EC] px-3.5 py-2.5">
        <p className="text-[13px] font-semibold text-[#16202A]">{w.name}</p>
        <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12.5px]">
          <span className="text-[#8A93A0]">지금 단가</span><span className="tabular-nums text-[#16202A]">{won(w.current)}</span>
          <span className="text-[#8A93A0]">{w.best.quote ? '더 싸게 부른 곳' : '더 싸게 산 곳'}</span>
          <span><b className="text-[#13406E]">{w.best.vendor_name || '거래처 없음'}</b> <span className="tabular-nums text-[#6B7684]">{w.best.purchase_date}</span> <b className="tabular-nums">{won(w.best.unit_price)}</b>{w.best.quote && <span className="ml-1 rounded bg-[#E8F1FB] px-1.5 text-[11px] font-semibold text-[#13406E]">단가 문의</span>}</span>
          <span className="text-[#8A93A0]">차이</span><span className="font-semibold tabular-nums text-[#2E7D4F]">{won(w.current - w.best.unit_price)} {w.best.quote ? '더 쌈' : '더 쌌음'}</span>
        </div>
      </li>)}
    </ul>,
  });
}
