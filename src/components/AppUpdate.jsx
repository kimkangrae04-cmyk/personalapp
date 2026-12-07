import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { local } from '@/api/base44Client';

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
      <button type="button" onClick={installNow} className="rounded-lg bg-[#13406E] px-3.5 py-1 font-medium text-white">지금 다시 시작</button>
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
      ? <button type="button" onClick={installNow} className="inline-flex items-center gap-1.5 rounded-xl bg-[#13406E] px-4 py-2 text-sm font-medium text-white"><Sparkles className="h-4 w-4" />다시 시작하고 설치</button>
      : <button type="button" disabled={working || s?.status === 'dev'} onClick={check} className="inline-flex items-center gap-1.5 rounded-xl border border-[#13406E] bg-white px-4 py-2 text-sm text-[#13406E] disabled:opacity-50">{working ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}업데이트 확인</button>}
  </section>;
}
