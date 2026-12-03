import { base44 } from '@/api/base44Client';

// 카트로 출력하는 양식: 정비서 · 정기 재고 점검 (회사 '부품 체크리스트' 엑셀 양식에 채워서 내려받는다)
// header: 이 양식 위쪽에 채울 칸(CART_FORM_HEADER의 key) · fills: 품목 칸에 채우는 내용 안내
const ALL_HEADER = ['date', 'model', 'area', 'plate', 'power', 'emission', 'color'];
export const CART_FORMS = [
  { id: 'repair', label: '정비서', hint: '필요 수량 · 적용 모델 칸이 있는 정비용 양식', header: ALL_HEADER,
    fills: '부품명 · 부품번호 · 제조사 · 수량(카트 수량)을 채웁니다. 장착위치에는 부품에 정해 둔 장착 부위 분류가 들어갑니다.' },
  { id: 'check', label: '정기 재고 점검', hint: '실재고 · 필요 재고 · 사용 모델 · 거래처 칸이 있는 점검 양식', header: ['date'],
    fills: '부품명 · 부품번호 · 제조사 · 필요 재고(아래 표에서 부품마다 정한 필요 수량) · 거래처(매입한 거래처)를 채웁니다. 실재고와 사용 모델은 점검하면서 손으로 적도록 비워 둡니다. 아래쪽 칸에는 품번과 다른 호환 정품(OEM) 번호가 있는 부품을 나열합니다.', needs: true },
];

// 양식 위쪽 칸(비워 두면 손으로 채울 수 있게 빈칸으로 둔다)
export const CART_FORM_HEADER = [
  { key: 'date', label: '날짜', type: 'date' },
  { key: 'model', label: '차량 모델' },
  { key: 'area', label: '작업 구역' },
  { key: 'plate', label: '차량번호' },
  { key: 'power', label: '마력' },
  { key: 'emission', label: '배기규제' },
  { key: 'color', label: '색상' },
];

export const PER_PAGE = 12;

/** 엑셀을 만들어 내려받는다. items: [{ part_no, manufacturer, product_name, quantity, position, vendor }] · title: 파일 이름에 붙일 프리셋 이름 */
export async function downloadCartForm({ form, items, header, title }) {
  const allowed = new Set(CART_FORMS.find((f) => f.id === form)?.header || []);
  const sent = Object.fromEntries(Object.entries(header || {}).filter(([k]) => allowed.has(k)));
  const res = await base44.functions.invoke('cartFormExport', { form, items, header: sent, title: title || '' });
  const data = res?.data || res;
  if (!data?.base64) throw new Error(data?.error || '양식을 만들지 못했습니다.');
  const binary = atob(data.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = data.filename || '양식.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { filename: data.filename, pages: data.pages, count: data.count };
}
