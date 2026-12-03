import { base44 } from '@/api/base44Client';

export const purchaseLedgerExport = (data) => base44.functions.invoke('purchaseLedgerExport', data);