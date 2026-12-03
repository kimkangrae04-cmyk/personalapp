import { useState } from 'react';
import { RefreshCw } from 'lucide-react';

export function reloadApp() {
  window.location.reload();
}

/** 새로고침 버튼: 화면을 다시 불러온다. */
export function RefreshButton({ className = '', label = false, iconClassName = 'h-5 w-5' }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" aria-label="새로고침" title="새로고침" disabled={busy}
      onClick={() => { setBusy(true); reloadApp(); }} className={className}>
      <RefreshCw className={iconClassName + (busy ? ' animate-spin' : '')} />
      {label && <span>새로고침</span>}
    </button>
  );
}
