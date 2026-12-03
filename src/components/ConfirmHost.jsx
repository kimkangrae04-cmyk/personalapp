import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, Info, TrendingDown } from 'lucide-react';
import { registerConfirmHost } from '@/lib/confirm-dialog';

const TONES = {
  default: { icon: Info, iconClass: 'bg-[#EEF3F9] text-[#13406E]', button: 'bg-[#13406E] hover:bg-[#0F3358]' },
  warning: { icon: TrendingDown, iconClass: 'bg-[#FFF3DE] text-[#A5620C]', button: 'bg-[#13406E] hover:bg-[#0F3358]' },
  danger: { icon: AlertTriangle, iconClass: 'bg-[#FDECEA] text-[#C0392B]', button: 'bg-[#C0392B] hover:bg-[#A93226]' },
};

/** 프로그램 테마의 확인 창. 레이아웃에 한 번 둔다. */
export default function ConfirmHost() {
  const [req, setReq] = useState(null);
  const queue = useRef([]);
  useEffect(() => registerConfirmHost((r) => setReq((cur) => { if (cur) { queue.current.push(r); return cur; } return r; })), []);
  const finish = (value) => {
    req?.resolve(value);
    setReq(queue.current.shift() || null);
  };
  const tone = TONES[req?.tone] || TONES.default;
  const Icon = tone.icon;
  return <Dialog.Root open={Boolean(req)} onOpenChange={(open) => { if (!open) finish(req?.alertOnly ? true : false); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[60] bg-[#0B1A2B]/45" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-[61] max-h-[85vh] w-[94vw] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[#E6E8EC] bg-white p-5 shadow-[0_24px_60px_rgba(16,32,54,0.25)] sm:p-6">
        {req && <>
          <div className="flex items-start gap-3">
            <span className={'flex h-9 w-9 shrink-0 items-center justify-center rounded-full ' + tone.iconClass}><Icon className="h-[18px] w-[18px]" /></span>
            <div className="min-w-0 flex-1 pt-1">
              <Dialog.Title className="text-[16px] font-semibold leading-snug text-[#16202A]">{req.title}</Dialog.Title>
              {req.description ? <Dialog.Description className="mt-1.5 whitespace-pre-line text-[13.5px] leading-relaxed text-[#5C6672]">{req.description}</Dialog.Description>
                : <Dialog.Description className="sr-only">{req.title}</Dialog.Description>}
            </div>
          </div>
          {req.body && <div className="mt-4">{req.body}</div>}
          <div className="mt-5 flex justify-end gap-2">
            {!req.alertOnly && <button type="button" onClick={() => finish(false)} className="rounded-xl border border-[#DDE1E7] px-4 py-2.5 text-[13.5px] font-medium text-[#3F4954] transition hover:bg-[#F5F7FA]">{req.cancelLabel || '취소'}</button>}
            <button type="button" autoFocus onClick={() => finish(true)} className={'rounded-xl px-5 py-2.5 text-[13.5px] font-medium text-white transition ' + tone.button}>{req.confirmLabel || '확인'}</button>
          </div>
        </>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
