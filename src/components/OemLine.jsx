import { partKey } from '@/lib/parts';
import { usePartOems, withOem } from '@/lib/part-oem';
import { itemOemNumbers } from '@/lib/search';

/** 매입 품목의 대표 정품(OEM) 번호를 품번 밑에 작게 보여준다(부품 목록과 같은 대표 번호). */
export default function OemLine({ item, className = '' }) {
  const oems = usePartOems();
  if (!item || (!item.part_no && !item.product_name)) return null;
  const numbers = withOem({ item_oem_numbers: itemOemNumbers(item) }, oems.get(partKey(item))).oem_numbers;
  if (!numbers.length) return null;
  return <span className={'mt-0.5 block text-[11.5px] leading-4 text-[#8A93A0] tabular-nums ' + className} title={'정품(OEM) 번호: ' + numbers.join(', ')}>
    OEM {numbers[0]}{numbers.length > 1 && <span className="ml-1 text-[#AFB6C0]">+{numbers.length - 1}</span>}
  </span>;
}
