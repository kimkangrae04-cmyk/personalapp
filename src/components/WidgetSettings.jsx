import { useEffect, useState } from 'react';
import { CheckCircle2, Keyboard, PanelRightOpen, TriangleAlert } from 'lucide-react';
import { local } from '@/api/base44Client';

/** 빠른 매입 위젯 상태(프로그램 본체 electron/widget.cjs 가 알려 준다) */
export function useWidgetState() {
  const [state, setState] = useState(null);
  useEffect(() => {
    const w = local?.widget;
    if (!w) return undefined;
    w.state().then(setState).catch(() => {});
    return w.onState?.(setState);
  }, []);
  return state;
}

export const openWidget = () => local?.widget?.show();

function Switch({ label, on, onChange }) {
  return <button type="button" role="switch" aria-label={label} aria-checked={on} onClick={() => onChange(!on)} className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-[#13406E]' : 'bg-gray-300'}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${on ? 'left-6' : 'left-1'}`} /></button>;
}

/** 설정 화면: 위젯 열기, 단축키 고르기·확인, 윈도우 시작할 때 켜기, 트레이에 남기기 */
export default function WidgetSettings() {
  const s = useWidgetState();
  const [busy, setBusy] = useState(false);
  if (!local?.widget || !s) return null;
  const update = async (patch) => { setBusy(true); try { await local.widget.update(patch); } finally { setBusy(false); } };
  const fired = s.lastFired ? new Date(s.lastFired).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
  const row = 'flex items-center justify-between gap-5 border-t border-[#EDEFF3] pt-5';
  return <section className="space-y-5 rounded-2xl border bg-white p-6">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div><h2 className="flex items-center gap-2 font-semibold"><PanelRightOpen className="h-4 w-4 text-[#13406E]" />빠른 매입 위젯</h2><p className="mt-1 text-sm text-[#6B7684]">매입 노트·반영, 예정 확인, 일별 양식 뽑기를 작은 창에서 합니다.</p></div>
      <button type="button" onClick={openWidget} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2 text-sm font-medium text-white"><PanelRightOpen className="h-4 w-4" />위젯 열기</button>
    </div>
    <div className="border-t border-[#EDEFF3] pt-5">
      <label className="flex flex-wrap items-center gap-3 text-sm font-medium"><Keyboard className="h-4 w-4 text-[#13406E]" />단축키
        <select aria-label="위젯 단축키" disabled={busy} value={s.shortcutKey} onChange={(e) => update({ shortcut: e.target.value })} className="h-10 rounded-lg border px-3 font-normal">
          {s.shortcuts.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
        </select>
        {!s.shortcutOk && <button type="button" disabled={busy} onClick={() => update({ shortcut: s.shortcutKey })} className="rounded-lg border px-3 py-2 text-[13px] font-normal">다시 시도</button>}
      </label>
      {s.shortcutOk
        ? <p className="mt-2 flex items-center gap-1.5 text-[13px] text-[#1F6B40]"><CheckCircle2 className="h-4 w-4" />{s.shortcut} 단축키가 등록되어 있습니다. 거래 관리자가 켜져 있으면(트레이 포함) 어디서든 위젯이 열립니다.</p>
        : <p className="mt-2 flex items-center gap-1.5 text-[13px] text-[#B23B2E]"><TriangleAlert className="h-4 w-4" />다른 프로그램이 이 단축키를 쓰고 있어 등록하지 못했습니다. 다른 단축키를 골라 주세요.</p>}
      <p className="mt-2 rounded-xl bg-[#F5F7FA] px-3.5 py-2.5 text-[13px] text-[#5C6672]">
        단축키 확인: {fired ? <>마지막으로 눌린 시각 <b className="tabular-nums text-[#16202A]">{fired}</b></> : '아직 한 번도 눌리지 않았습니다.'}<br />
        <span className="text-[12px] text-[#8A93A0]">단축키를 눌렀는데 이 시각이 바뀌지 않으면 다른 프로그램이 키를 먼저 가로채는 것입니다. 다른 단축키를 골라 주세요.</span>
      </p>
    </div>
    <div className={row}>
      <div><h3 className="text-sm font-semibold">윈도우 시작할 때 켜기</h3><p className="mt-1 text-[13px] text-[#6B7684]">켜 두면 PC를 켤 때 거래 관리자가 트레이에서 함께 켜져, 바로 단축키로 위젯을 열 수 있습니다. 프로그램이 꺼져 있으면 단축키가 동작하지 않습니다.</p></div>
      <Switch label="윈도우 시작할 때 켜기" on={s.openAtLogin} onChange={(v) => update({ openAtLogin: v })} />
    </div>
    <div className={row}>
      <div><h3 className="text-sm font-semibold">창을 닫아도 트레이에 남기기</h3><p className="mt-1 text-[13px] text-[#6B7684]">끄면 본 창을 닫을 때 프로그램이 끝나고 단축키도 동작하지 않습니다.</p></div>
      <Switch label="창을 닫아도 트레이에 남기기" on={s.keepInTray} onChange={(v) => update({ keepInTray: v })} />
    </div>
    <div className={row}>
      <div><h3 className="text-sm font-semibold">위젯 항상 위에</h3><p className="mt-1 text-[13px] text-[#6B7684]">다른 창보다 늘 위에 보이게 합니다.</p></div>
      <Switch label="위젯 항상 위에" on={s.pinned} onChange={(v) => update({ pinned: v })} />
    </div>
  </section>;
}
