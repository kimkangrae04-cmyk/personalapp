const normalize=value=>String(value || '').trim().toLowerCase().replace(/\s+/g,'');
function distance(a,b) {
  let previous=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const current=[i];
    for(let j=1;j<=b.length;j++)current[j]=Math.min(current[j-1]+1,previous[j]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1));
    previous=current;
  }
  return previous[b.length];
}
export function manufacturerMatches(items,value) {
  const q=normalize(value),seen=new Set(),ranked=[];
  for(const item of items){
    const name=normalize(item.name);if(!name || seen.has(name))continue;seen.add(name);
    let rank=0;
    if(q){
      if(name===q)rank=0;
      else if(name.startsWith(q))rank=1;
      else if(name.includes(q))rank=2;
      else if(q.length>=3 && distance(name,q)<=Math.max(1,Math.floor(Math.max(name.length,q.length)*0.25)))rank=3;
      else continue;
    }
    ranked.push({item,rank});
  }
  return ranked.sort((a,b)=>a.rank-b.rank || a.item.name.localeCompare(b.item.name,'ko')).map(entry=>entry.item);
}
