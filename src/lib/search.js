// 검색 도우미: 대소문자와 띄어쓰기·점·하이픈·슬래시 차이를 무시하고 찾는다.
// 예) "8106101 6793", "81061016793", "81.06101-6793" 모두 같은 품번으로 찾는다.
export const looseKey = (value) => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s.\-_/·,()]+/g, '');

/** values 중 하나라도 query 를 포함하면 true (그대로 비교 + 구분자 무시 비교) */
export function matchesQuery(values, query) {
  const raw = String(query ?? '').trim().toLowerCase();
  if (!raw) return true;
  const loose = looseKey(raw);
  return values.some((value) => {
    if (value === null || value === undefined || value === '') return false;
    const text = String(value).toLowerCase();
    return text.includes(raw) || (loose && looseKey(text).includes(loose));
  });
}

/** 매입 품목의 정품(OEM) 번호 전체 (맨 앞이 대표) */
export function itemOemNumbers(item = {}) {
  const seen = new Set(), out = [];
  for (const raw of [item.oem_part_no, ...(Array.isArray(item.oem_part_nos) ? item.oem_part_nos : [])]) {
    const value = String(raw ?? '').trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
  }
  return out;
}
