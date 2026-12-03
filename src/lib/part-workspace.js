import { base44 } from '@/api/base44Client';
import { loadAll, loadReturns } from '@/lib/catalog';
import { buildParts, loadManualParts, loadPurchaseHistory, mergeManualParts, partKey } from '@/lib/parts';
import { queryClientInstance } from '@/lib/query-client';

export function compatibilityPairs(keys) {
  const unique=[...new Set(keys)].sort(),pairs=[];
  for(let i=0;i<unique.length;i++)for(let j=i+1;j<unique.length;j++)pairs.push([unique[i],unique[j]]);
  return pairs;
}
// 부품 연결 종류: compatible(상호 호환) · sibling(형제·자매, 예: 좌측/우측 상시등) ·
// dependency(의존, 예: 터보 가스켓 → 고정 볼트). dependency 는 part_key_a 가 part_key_b 를 필요로 한다.
export const RELATIONS = {
  compatible:{label:'상호 호환',text:'서로 바꿔 쓸 수 있는 부품으로 연결합니다.'},
  sibling:{label:'형제(자매) 부품',text:'좌측·우측처럼 짝이 되는 부품으로 연결합니다. 서로 바꿔 쓰는 부품은 아닙니다.'},
  dependency:{label:'의존 부품',text:'주 부품을 교체할 때 함께 필요한 부품(예: 가스켓을 고정하는 볼트)으로 연결합니다.'},
};
export const relationOf=edge=>edge.relation==='sibling'||edge.relation==='dependency'?edge.relation:'compatible';
export function linkedKeys(edges,key,relation='compatible') {
  return [...new Set(edges.filter(edge=>relationOf(edge)===relation).flatMap(edge=>edge.part_key_a===key?[edge.part_key_b]:edge.part_key_b===key?[edge.part_key_a]:[]))].filter(value=>value!==key);
}
/** 한 부품의 연결을 종류별로: 호환, 형제, 필요한 부품(needs), 이 부품을 필요로 하는 부품(usedBy) */
export function relatedParts(edges,key) {
  const pick=(list,fn)=>list.map(edge=>({edge,key:fn(edge)})).filter(row=>row.key&&row.key!==key);
  const of=relation=>edges.filter(edge=>relationOf(edge)===relation);
  const other=edge=>edge.part_key_a===key?edge.part_key_b:edge.part_key_b===key?edge.part_key_a:null;
  return {
    compatible:pick(of('compatible'),other),
    sibling:pick(of('sibling'),other),
    needs:pick(of('dependency'),edge=>edge.part_key_a===key?edge.part_key_b:null),
    usedBy:pick(of('dependency'),edge=>edge.part_key_b===key?edge.part_key_a:null),
  };
}
export async function loadCompatibility() {return loadAll('PartCompatibility');}
// 매입 입력의 부품 연결 화면 등에서 쓰는 연결 목록(양방향으로 본다)
export const PART_LINKS_QUERY=['part-links'];
export const refreshPartLinks=()=>queryClientInstance.invalidateQueries({queryKey:PART_LINKS_QUERY});
/** 부품 연결. dependency 는 mainKey 가 나머지 부품을 필요로 한다. 만든 연결 수를 돌려준다. */
export async function linkParts(keys,relation='compatible',mainKey='') {
  const unique=[...new Set(keys)];
  if(unique.length<2)throw new Error('연결할 부품을 두 개 이상 선택해 주세요.');
  if(relation==='dependency'&&!unique.includes(mainKey))throw new Error('의존 연결의 주 부품을 골라 주세요.');
  const existing=await loadCompatibility();
  const id=(rel,a,b)=>JSON.stringify([rel,...(rel==='dependency'?[a,b]:[a,b].sort())]);
  const have=new Set(existing.map(edge=>id(relationOf(edge),edge.part_key_a,edge.part_key_b)));
  const pairs=relation==='dependency'?unique.filter(key=>key!==mainKey).map(key=>[mainKey,key]):compatibilityPairs(unique);
  const missing=pairs.filter(([a,b])=>!have.has(id(relation,a,b)));
  for(let i=0;i<missing.length;i+=100)await base44.entities.PartCompatibility.bulkCreate(missing.slice(i,i+100).map(([part_key_a,part_key_b])=>({part_key_a,part_key_b,...(relation==='compatible'?{}:{relation})})));
  refreshPartLinks();
  return missing.length;
}
export async function unlinkParts(edgeId) {
  await base44.entities.PartCompatibility.delete(edgeId);
  refreshPartLinks();
}
export function vendorChangePlan(purchases,returns,changes) {
  const plan=[],purchaseTargets=new Map();
  for(const change of changes) {
    if(!change.target)continue;
    for(const item of purchases) {
      if(partKey(item)!==change.key || (change.source && item.vendor_name!==change.source) || item.vendor_name===change.target)continue;
      if(purchaseTargets.has(item.id) && purchaseTargets.get(item.id)!==change.target)throw new Error('같은 매입 기록에 서로 다른 거래처를 지정했습니다.');
      purchaseTargets.set(item.id,change.target);
    }
  }
  for(const [id,target]of purchaseTargets)plan.push({entity:'PurchaseItem',id,patch:{vendor_name:target}});
  for(const item of returns)if(purchaseTargets.has(item.source_purchase_id))plan.push({entity:'ReturnItem',id:item.id,patch:{vendor_name:purchaseTargets.get(item.source_purchase_id)}});
  return plan;
}
export async function changeVendors(changes,onProgress) {
  const [purchases,returns]=await Promise.all([loadPurchaseHistory(),loadReturns()]);
  const plan=vendorChangePlan(purchases,returns,changes);let completed=0;
  try {
    for(const action of plan){await base44.entities[action.entity].update(action.id,action.patch);completed++;onProgress?.(completed,plan.length);}
  } catch(error){throw new Error(`일부 수정됨 (${completed}/${plan.length}건). 저장된 변경은 유지됩니다. 목록을 새로 확인한 후 다시 시도하세요. ${error.message || ''}`);}
  finally{queryClientInstance.invalidateQueries({queryKey:['purchase-candidates']});}
  return plan.length;
}
export async function partDetail(key) {
  const [purchases,returns,edges,manual]=await Promise.all([loadPurchaseHistory(),loadReturns(),loadCompatibility(),loadManualParts().catch(()=>[])]);
  return {purchases:purchases.filter(item=>partKey(item)===key).sort((a,b)=>String(b.purchase_date).localeCompare(String(a.purchase_date))||String(b.created_date || '').localeCompare(String(a.created_date || ''))),
    returns:returns.filter(item=>(item.part_key || partKey(item))===key),edges,parts:mergeManualParts(buildParts(purchases),manual)};
}
