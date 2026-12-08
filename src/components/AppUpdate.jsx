import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { local } from '@/api/base44Client';
import { confirmDialog } from '@/lib/confirm-dialog';
import { cn } from '@/lib/utils';

// 프로그램 업데이트 상태(프로그램 본체 electron/updater.cjs 가 알려 준다)
export function useAppUpdate() {
  const [state, setState] = useState(null);
  useEffect(() => {
    const u = local?.update;
    if (!u) return undefined;
    u.state().then(setState).catch(() => {});
    return u.onStatus(setState);
  }, []);
  return state;
}

const installNow = () => local?.update?.install();

/** 다시 시작하고 설치: 본 창과 빠른 매입 위젯이 함께 닫혔다가 새 버전으로 다시 열린다 */
export async function confirmInstall(s) {
  const ok = await confirmDialog({
    title: `새 버전 ${s?.next || ''}(으)로 업데이트할까요?`,
    description: '거래 관리자 본 창과 빠른 매입 위젯이 함께 닫혔다가 새 버전으로 다시 열립니다.\n설치 전에 자동 백업을 하고, 기록·사진·노트는 그대로입니다. 입력 중인 내용이 있으면 먼저 저장해 주세요.',
    confirmLabel: '지금 다시 시작',
    cancelLabel: '나중에',
  });
  if (ok) installNow();
}

/** 새 버전을 다 받았을 때 화면 위에 뜨는 알림 */
export function UpdateBanner() {
  const s = useAppUpdate();
  const [hidden, setHidden] = useState(false);
  if (!s || s.status !== 'ready' || hidden) return null;
  return <div role="status" className="border-b border-[#CFE0F1] bg-[#EEF5FC]">
    <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-5 py-2.5 text-[13.5px] text-[#13406E]">
      <Sparkles className="h-4 w-4 shrink-0" />
      <span className="flex-1">새 버전 <strong>{s.next}</strong>을(를) 받아 두었습니다. 다시 시작하면 설치됩니다. (나중에 프로그램을 끌 때 저절로 설치돼요)</span>
      <button type="button" onClick={() => setHidden(true)} className="rounded-lg px-3 py-1 text-[#69737F] hover:bg-white">나중에</button>
      <button type="button" onClick={() => confirmInstall(s)} className="rounded-lg bg-[#13406E] px-3.5 py-1 font-medium text-white">지금 다시 시작</button>
    </div>
  </div>;
}

function describe(s) {
  if (!s) return '';
  switch (s.status) {
    case 'dev': return '개발용 실행이라 업데이트를 확인하지 않습니다.';
    case 'checking': return '새 버전을 확인하는 중…';
    case 'latest': return s.checkedAt ? `최신 버전입니다. (${new Date(s.checkedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}에 확인)` : '최신 버전입니다.';
    case 'downloading': return `새 버전 ${s.next || ''} 받는 중… ${s.percent ? s.percent + '%' : ''}`;
    case 'ready': return `새 버전 ${s.next}을(를) 받아 두었습니다. 다시 시작하면 설치됩니다.`;
    case 'error': return s.error || '업데이트를 확인하지 못했습니다.';
    default: return '켤 때와 4시간마다 새 버전을 저절로 확인합니다.';
  }
}

/**
 * 오른쪽 위 업데이트 버튼(본 창·빠른 매입 위젯 공용). 누르면 바로 새 버전을 확인하고,
 * 받아 둔 새 버전이 있으면 다시 시작해 본 창과 위젯을 함께 업데이트한다. compact: 위젯처럼 좁은 곳
 */
export function UpdateButton({ compact = false, className = '' }) {
  const s = useAppUpdate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  if (!local?.update) return null;

  const status = s?.status;
  const ready = status === 'ready';
  const working = busy || status === 'checking' || status === 'downloading';
  const click = async () => {
    if (ready) { setOpen(false); await confirmInstall(s); return; }
    setOpen(true);
    if (working || status === 'dev') return;
    setBusy(true);
    try { await local.update.check(); } catch { /* 상태로 알린다 */ } finally { setBusy(false); }
  };
  const label = ready ? '업데이트 설치' : status === 'downloading' ? `받는 중 ${s?.percent || 0}%` : working ? '확인 중' : '업데이트';
  const Icon = ready ? Sparkles : working ? Loader2 : status === 'error' ? AlertCircle : Download;
  return <div ref={box} className={cn('relative shrink-0', className)} style={{ WebkitAppRegion: 'no-drag' }}>
    <button type="button" onClick={click} title={ready ? `새 버전 ${s?.next} 설치 (다시 시작)` : '지금 업데이트 확인'} aria-label={label}
      className={cn('relative inline-flex items-center gap-1.5 rounded-xl font-medium transition',
        compact ? 'p-1.5 text-[12px]' : 'px-2.5 py-1.5 text-[12.5px]',
        ready ? 'bg-[#13406E] text-white hover:bg-[#0F3358]' + (compact ? ' px-2' : '')
          : status === 'error' ? 'text-[#B23B2E] hover:bg-[#FDF3F2]' : 'text-[#13406E] hover:bg-[#EEF3F9]',
        !compact && !ready && 'border border-[#DCE4EE]')}>
      <Icon className={cn('h-4 w-4', working && 'animate-spin')} />
      {(!compact || ready || status === 'downloading') && <span className="whitespace-nowrap">{compact && ready ? '설치' : compact ? `${s?.percent || 0}%` : label}</span>}
      {ready && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#F59E0B] ring-2 ring-white" />}
    </button>
    {open && !ready && <div role="status" className="absolute right-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-[#E3E6EB] bg-white p-3 text-left shadow-[0_14px_34px_rgba(16,32,54,0.16)]">
      <p className="text-[12px] text-[#6B7684]">지금 버전 <b className="text-[#16202A]">{s?.version || '-'}</b></p>
      <p className={cn('mt-1 flex items-start gap-1.5 text-[12.5px] leading-5', status === 'error' ? 'text-[#B23B2E]' : 'text-[#13406E]')}>
        {status === 'latest' && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1F8A5B]" />}{describe(s)}
      </p>
      {status === 'downloading' && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#EEF1F4]"><div className="h-full rounded-full bg-[#13406E] transition-all" style={{ width: (s?.percent || 0) + '%' }} /></div>}
      {status === 'downloading' && <p className="mt-1.5 text-[11.5px] text-[#8A93A0]">다 받으면 이 버튼이 &lsquo;업데이트 설치&rsquo;로 바뀝니다.</p>}
      <p className="mt-2 border-t border-[#F0F2F5] pt-2 text-[11px] leading-4 text-[#8A93A0]">본 창과 빠른 매입 위젯은 한 프로그램이라 함께 업데이트됩니다.</p>
    </div>}
  </div>;
}

/** 설정 화면: 지금 버전, 업데이트 확인 */
export default function UpdatePanel() {
  const s = useAppUpdate();
  const [busy, setBusy] = useState(false);
  const check = async () => { setBusy(true); try { await local.update.check(); } finally { setBusy(false); } };
  const working = busy || s?.status === 'checking' || s?.status === 'downloading';

  return <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-white p-6">
    <div className="min-w-0">
      <h2 className="flex items-center gap-2 font-semibold"><Download className="h-4 w-4 text-[#13406E]" />프로그램 업데이트</h2>
      <p className="mt-1 text-sm text-[#6B7684]">지금 버전 {s?.version || '-'} · 업데이트해도 기록과 사진은 그대로입니다.</p>
      <p className={`mt-1 flex items-center gap-1.5 text-[13px] ${s?.status === 'error' ? 'text-[#B23B2E]' : 'text-[#13406E]'}`}>
        {s?.status === 'latest' && <CheckCircle2 className="h-4 w-4 text-[#1F8A5B]" />}{describe(s)}
      </p>
    </div>
    {s?.status === 'ready'
      ? <button type="button" onClick={() => confirmInstall(s)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2 text-sm font-medium text-white"><Sparkles className="h-4 w-4" />다시 시작하고 설치</button>
      : <button type="button" disabled={working || s?.status === 'dev'} onClick={check} className="inline-flex items-center gap-1.5 rounded-xl border border-[#13406E] bg-white px-4 py-2 text-sm text-[#13406E] disabled:opacity-50">{working ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}업데이트 확인</button>}
  </section>;
}
