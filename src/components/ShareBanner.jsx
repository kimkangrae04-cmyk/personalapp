import { AlertTriangle, WifiOff } from 'lucide-react';
import { useShareState } from '@/components/ShareSettings';

// 지점 PC: 본점과 연결이 끊겼거나 버전이 다르면 화면 위에 알린다
export default function ShareBanner({ compact = false }) {
  const [state] = useShareState();
  const c = state?.mode === 'client' ? state.client : null;
  if (!c) return null;
  const pad = compact ? 'px-3 py-2 text-[12px]' : 'px-5 py-2.5 text-[13px]';
  if (c.unpaired) {
    return <div role="alert" className="border-b border-[#F2C9C4] bg-[#FDF3F2] text-[#9B2C22]">
      <div className={`mx-auto flex max-w-5xl items-center gap-2 ${pad}`}><WifiOff className="h-4 w-4 shrink-0" />
        <span><b>본점과 다시 연결해야 합니다.</b> {c.error || ''} 설정 → 사업장 공유에서 새 초대키로 연결해 주세요.</span></div>
    </div>;
  }
  if (!c.connected) {
    return <div role="alert" className="border-b border-[#F2C9C4] bg-[#FDF3F2] text-[#9B2C22]">
      <div className={`mx-auto flex max-w-5xl items-center gap-2 ${pad}`}><WifiOff className="h-4 w-4 shrink-0" />
        <span><b>본점 PC({c.hostName})에 연결할 수 없습니다.</b> 지금은 저장되지 않습니다. 본점 PC와 거래 관리자가 켜져 있는지 확인해 주세요.</span></div>
    </div>;
  }
  if (c.hostVersion && c.hostVersion !== state.version) {
    return <div role="status" className="border-b border-[#F1DDB0] bg-[#FFF8E8] text-[#7A5200]">
      <div className={`mx-auto flex max-w-5xl items-center gap-2 ${pad}`}><AlertTriangle className="h-4 w-4 shrink-0" />
        <span>본점({c.hostVersion})과 이 PC({state.version})의 버전이 다릅니다. 두 PC 모두 최신 버전으로 업데이트해 주세요.</span></div>
    </div>;
  }
  return null;
}
