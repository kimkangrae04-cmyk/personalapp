import { useEffect, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { local } from '@/api/base44Client';
import { runImport } from '@/components/DataManager';
import { ShareConnectForm } from '@/components/ShareSettings';

// 처음 켰을 때(기록이 하나도 없을 때): 예전 거래 관리자에서 내보낸 파일을 가져오거나, 빈 상태로 시작한다.
const SKIP_KEY = 'tm-first-run-skipped';

export default function FirstRunGate({ children }) {
  const [state, setState] = useState('checking'); // checking | empty | ready
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [connect, setConnect] = useState(false);

  useEffect(() => {
    if (!local) { setState('ready'); return; }
    local.dbCount().then((c) => {
      const total = Object.values(c || {}).reduce((s, n) => s + n, 0);
      setState(total || localStorage.getItem(SKIP_KEY) ? 'ready' : 'empty');
    }).catch(() => setState('ready'));
  }, []);

  if (state === 'checking') return <div className="fixed inset-0 flex items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-[#13406E]" /></div>;
  if (state === 'ready') return children;

  const doImport = async () => {
    setBusy(true); setError(''); setStatus('');
    try {
      const msg = await runImport({ onProgress: setStatus });
      if (!msg) { setStatus(''); return; }
      setStatus(msg);
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) { setError(err?.message || '가져오지 못했습니다.'); setStatus(''); }
    finally { setBusy(false); }
  };

  return <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] p-6">
    <div className="w-full max-w-lg rounded-2xl border bg-white p-8 shadow-sm">
      <h1 className="text-[22px] font-semibold text-[#16202A]">거래 관리자에 오신 것을 환영합니다</h1>
      <p className="mt-2 text-sm leading-6 text-[#6B7684]">아직 저장된 기록이 없습니다. 예전 거래 관리자(웹)에서 <b>설정 → 전체 내보내기</b>로 받은 파일(<code>거래관리자_전체데이터_날짜.json</code>)이나 이 프로그램의 백업 파일을 가져오면 모든 매입·반품·부품 정보와 사진이 그대로 옮겨집니다.</p>
      <button type="button" disabled={busy} onClick={doImport} className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#13406E] px-5 py-3 text-[15px] font-medium text-white disabled:opacity-50">{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}데이터 파일 가져오기</button>
      <button type="button" disabled={busy} onClick={() => { localStorage.setItem(SKIP_KEY, '1'); setState('ready'); }} className="mt-2 w-full rounded-xl px-5 py-2.5 text-sm text-[#5C6672] hover:bg-[#F5F7FA]">빈 상태로 시작하기</button>
      {local?.share && <div className="mt-4 border-t border-[#EDEFF3] pt-4">
        <button type="button" onClick={() => setConnect((v) => !v)} aria-expanded={connect} className="w-full rounded-xl px-5 py-2.5 text-sm font-medium text-[#13406E] hover:bg-[#F3F8FD]">가게의 다른 PC(본점)에 연결하기</button>
        {connect && <div className="mt-3"><ShareConnectForm /></div>}
      </div>}
      {status && <p role="status" className="mt-4 text-[13px] text-[#13406E]">{status}</p>}
      {error && <p role="alert" className="mt-4 text-[13px] text-[#B23B2E]">{error}</p>}
    </div>
  </div>;
}
