import { itemOemNumbers, matchesQuery } from '@/lib/search';
import { partKey } from '@/lib/parts';

export function selectHistory(items, key = '') {
  return items.filter(item => !key || partKey(item) === key).sort((a,b) =>
    String(b.purchase_date || '').localeCompare(String(a.purchase_date || '')) ||
    String(b.updated_date || b.created_date || '').localeCompare(String(a.updated_date || a.created_date || '')) ||
    String(b.id || '').localeCompare(String(a.id || '')));
}

export function filterHistory(items, {query = '', vendor = '', start = '', end = ''}) {
  const q = query.trim().toLowerCase();
  return items.filter(item =>
    (!vendor || item.vendor_name === vendor) &&
    (!start || item.purchase_date >= start) && (!end || item.purchase_date <= end) &&
    (!q || matchesQuery([item.part_no,...itemOemNumbers(item),item.manufacturer,item.product_name,item.vendor_name,item.memo,item.purchase_date,String(item.unit_price ?? '')], query)));
}

export function vendorPrices(items) {
  const map = new Map();
  for (const item of selectHistory(items)) {
    const vendor = item.vendor_name || '거래처 미지정';
    const price = Number(item.unit_price) || 0;
    if (!map.has(vendor)) map.set(vendor, {vendor, latest_date:item.purchase_date, latest_price:price, min:price, max:price, count:0, quantity:0});
    const group = map.get(vendor);
    group.min = Math.min(group.min,price); group.max = Math.max(group.max,price);
    group.count++; group.quantity += Number(item.quantity) || 0;
  }
  return [...map.values()].sort((a,b)=>a.vendor.localeCompare(b.vendor,'ko'));
}
