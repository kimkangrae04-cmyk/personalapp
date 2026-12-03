import { filterParts } from '@/lib/parts';
export const PART_SORTS = [
  {value:'recent',label:'최근 매입 순'},
  {value:'oldest',label:'과거 매입 순'},
  {value:'price-low',label:'매입가 낮은 순'},
  {value:'price-high',label:'매입가 높은 순'}
];
export function selectParts(parts,{query='',vendors=[],manufacturers=[],sort='recent'}={}) {
  const selected=filterParts(parts,query).filter(part=>
    (!vendors.length || part.vendors.some(vendor=>vendors.includes(vendor))) &&
    (!manufacturers.length || manufacturers.includes(part.manufacturer || '')));
  return [...selected].sort((a,b)=>{
    let result=0;
    // 직접 만든 부품(매입 없음)은 만든 날짜로 정렬한다
    const day=part=>String(part.last_date || String(part.created_date || '').slice(0,10));
    if(sort==='recent')result=day(b).localeCompare(day(a));
    else if(sort==='oldest')result=day(a).localeCompare(day(b));
    else if(sort==='price-high'||sort==='price-low'){
      // 매입가가 없는 부품(직접 만든 부품 등)은 어느 쪽이든 맨 뒤로 보낸다
      const price=part=>{const n=Number(part.unit_price);return part.unit_price===''||part.unit_price==null||!Number.isFinite(n)||n<=0?null:n;};
      const pa=price(a),pb=price(b);
      if(pa==null||pb==null)result=(pa==null)-(pb==null);
      else result=sort==='price-low'?pa-pb:pb-pa;
    }
    return result || String(a.part_no || '').localeCompare(String(b.part_no || ''),'ko',{numeric:true}) ||
      String(a.manufacturer || '').localeCompare(String(b.manufacturer || ''),'ko') ||
      String(a.product_name || '').localeCompare(String(b.product_name || ''),'ko');
  });
}
