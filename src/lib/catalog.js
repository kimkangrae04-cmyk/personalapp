import { isPlanned } from '@/lib/purchase-status';
import { queryClientInstance } from '@/lib/query-client';
import { base44 } from '@/api/base44Client';
import { loadPurchaseHistory, partKey } from '@/lib/parts';
import { itemOemNumbers, matchesQuery } from '@/lib/search';
export const normalizeName = value => String(value || '').trim().toLowerCase();
export async function loadAll(entity, query = {}, sort = '-created_date') {
  const items=[], seen=new Set(); let cursor;
  do {
    const page=await base44.entities[entity].filter(query,{sort,limit:500,...(cursor?{cursor}:{})});
    items.push(...(page.items || []));
    if(!page.has_more) break;
    if(!page.next_cursor || seen.has(page.next_cursor)) throw new Error('전체 기록을 불러오지 못했습니다. 다시 시도해 주세요.');
    cursor=page.next_cursor;seen.add(cursor);
  } while(true);
  return items;
}
export async function ensureManufacturers(names) {
  const unique=new Map(names.map(name=>[normalizeName(name),String(name || '').trim()]).filter(([key])=>key));
  if(!unique.size)return;
  const existing=await loadAll('Manufacturer');
  const have=new Set(existing.map(item=>normalizeName(item.name)));
  const missing=[...unique].filter(([key])=>!have.has(key)).map(([,name])=>({name}));
  if(missing.length){await base44.entities.Manufacturer.bulkCreate(missing);queryClientInstance.invalidateQueries({queryKey:['manufacturers']});}
}
export async function manufacturerList() {
  const [saved,purchases]=await Promise.all([loadAll('Manufacturer'),loadPurchaseHistory()]);
  const map=new Map(saved.map(item=>[normalizeName(item.name),{...item,count:0}]));
  purchases.forEach(item=>{
    // 매입 건수는 제조사 칸 기준. 정품(OEM) 제조사는 목록에만 보이고 건수에는 넣지 않는다.
    for(const name of [item.manufacturer,item.oem_manufacturer]){
      const key=normalizeName(name);if(!key)continue;
      if(!map.has(key))map.set(key,{id:key,name,count:0});
    }
    const key=normalizeName(item.manufacturer);
    if(key)map.get(key).count++;
  });
  return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name,'ko'));
}
// 매입 입력 후보: 모든 거래처의 매입 품목에서 찾는다(부품마다 하나). 각 후보에는 그 부품을 산 매입처 목록(vendors)을 붙인다.
// 지금 고른 거래처에서 산 적 있는 부품은 앞에 두고, 채울 값(단가 등)은 그 거래처의 최근 매입을 쓴다.
// extra(item): 품번·제품명 칸에서 함께 찾을 글자(닉네임 등)
export function purchaseCandidates(items, query, field, vendor='', extra=null) {
  const q=normalizeName(query);if(!q)return [];
  const v=normalizeName(vendor);
  const sorted=[...items].sort((a,b)=>String(b.purchase_date).localeCompare(String(a.purchase_date)) || String(b.updated_date || b.created_date || '').localeCompare(String(a.updated_date || a.created_date || '')));
  const groups=new Map();
  for(const item of sorted) {
    // 품번 칸에서는 정품(OEM) 번호로도 찾는다. 띄어쓰기·점·하이픈 차이는 무시한다.
    const more=extra && (field==='part_no' || field==='product_name')?extra(item):[];
    if(!matchesQuery(field==='part_no'?[item.part_no,...itemOemNumbers(item),...more]:[item[field],...more],query))continue;
    const key=partKey(item);
    if(!groups.has(key))groups.set(key,{latest:item,fromVendor:null,vendors:[],oems:[]});
    const group=groups.get(key);
    for(const n of itemOemNumbers(item))if(n && !group.oems.includes(n))group.oems.push(n);
    const name=String(item.vendor_name || '').trim();
    if(name && !group.vendors.includes(name))group.vendors.push(name);
    if(v && !group.fromVendor && normalizeName(item.vendor_name)===v)group.fromVendor=item;
  }
  const list=[...groups.values()];
  const ordered=v?[...list.filter(g=>g.fromVendor),...list.filter(g=>!g.fromVendor)]:list;
  return ordered.slice(0,5).map(group=>({...(group.fromVendor || group.latest),vendors:group.vendors,all_oem_numbers:group.oems,boughtFromVendor:Boolean(group.fromVendor)}));
}
export function candidatePatch(item) {
  return {part_no:item.part_no || '',manufacturer:item.manufacturer || '',oem_part_no:itemOemNumbers(item)[0] || '',oem_part_nos:itemOemNumbers(item),oem_manufacturer:item.oem_manufacturer || '',product_name:item.product_name || '',
    quantity:String(item.quantity ?? ''),unit_price:String(item.unit_price ?? ''),memo:''}; // 비고는 매입마다 다르므로 후보를 골라도 가져오지 않는다(이전 비고는 '이전 매입'에서 본다)
}
export async function loadReturns(query={}) {return loadAll('ReturnItem',query,'-return_date');}
export function remainingQuantity(source, returns) {
  if(isPlanned(source))return 0;
  return Math.max(0,(Number(source.quantity)||0)-returns.filter(item=>item.source_purchase_id===source.id).reduce((sum,item)=>sum+(Number(item.quantity)||0),0));
}
export function collectReturns(date, blocks, purchases, returns) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))throw new Error('반품 날짜를 확인해 주세요.');
  const allocated=new Map(), rows=[];
  for(const block of blocks)for(const item of block.items) {
    if(!item.source_purchase_id)throw new Error('각 반품 행에서 기존 매입 품목을 선택해 주세요.');
    const source=purchases.find(row=>row.id===item.source_purchase_id && row.vendor_name===block.vendor);
    if(source && isPlanned(source))throw new Error('매입 예정은 매입 확인 후 반품할 수 있습니다.');
    if(!source)throw new Error('선택한 거래처의 매입 품목을 확인해 주세요.');
    const quantity=Number(item.quantity);
    if(String(item.quantity).trim()==='' || !Number.isFinite(quantity) || quantity<=0)throw new Error('반품 수량은 0보다 큰 숫자를 입력해 주세요.');
    if(date<source.purchase_date)throw new Error('매입일보다 앞선 날짜로 반품할 수 없습니다.');
    const used=(allocated.get(source.id)||0)+quantity;
    if(used>remainingQuantity(source,returns)+1e-9)throw new Error('기존 반품을 제외한 매입 수량보다 많이 반품할 수 없습니다.');
    allocated.set(source.id,used);
    rows.push({return_date:date,source_purchase_id:source.id,source_purchase_date:source.purchase_date,
      part_key:partKey(source),vendor_name:source.vendor_name,part_no:source.part_no || '',
      manufacturer:source.manufacturer || '',product_name:source.product_name || '',quantity,
      unit_price:Number(source.unit_price)||0,memo:String(item.memo || '').trim()});
  }
  if(!rows.length)throw new Error('반품 품목을 추가해 주세요.');
  return rows;
}
export async function saveReturns(date,blocks) {
  const [purchases,returns]=await Promise.all([loadPurchaseHistory(),loadReturns()]);
  const rows=collectReturns(date,blocks,purchases,returns);
  await base44.entities.ReturnItem.bulkCreate(rows);
  queryClientInstance.invalidateQueries({queryKey:['part-returns']});
  return rows.length;
}
