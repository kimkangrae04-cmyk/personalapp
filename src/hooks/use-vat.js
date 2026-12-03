import { useSyncExternalStore } from 'react';
import { displayLineAmount, vatSnapshot, vatSubscribe } from '@/lib/vat';
export function useVat() {
  const settings = JSON.parse(useSyncExternalStore(vatSubscribe, vatSnapshot, vatSnapshot));
  const lineAmount = item => displayLineAmount(item, settings);
  return { ...settings, lineAmount, itemAmount: lineAmount,
    blocksTotal: blocks => (blocks || []).reduce((sum,block)=>sum+(block.items || []).reduce((s,item)=>s+lineAmount(item),0),0),
    label: settings.enabled ? `VAT ${settings.rate}% 포함` : 'VAT 미적용'
  };
}
