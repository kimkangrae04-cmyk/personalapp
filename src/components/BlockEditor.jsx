import { Plus } from 'lucide-react';
import VendorBlock from '@/components/VendorBlock';
import { emptyBlock } from '@/lib/purchases';
import { formItemOptions } from '@/lib/item-links';

export default function BlockEditor({ blocks, onChange, vendors, allowUndecided = true }) {
  const formItems = formItemOptions(blocks);
  return (
    <div className="space-y-3">
      {blocks.map((block, index) => (
        <VendorBlock
          key={block.key}
          block={block}
          index={index}
          vendors={vendors}
          formItems={formItems}
          allowUndecided={allowUndecided}
          onChange={(next) => onChange(blocks.map((b) => (b.key === block.key ? next : b)))}
          onRemove={() => onChange(blocks.length > 1 ? blocks.filter((b) => b.key !== block.key) : blocks)}
        />
      ))}
      <button
        type="button"
        onClick={() => onChange([...blocks, emptyBlock()])}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#CFD6DE] bg-white/60 px-4 py-3.5 text-[13px] font-medium text-[#5C6672] transition hover:border-[#13406E] hover:text-[#13406E]"
      >
        <Plus className="h-4 w-4" /> 거래처 추가
      </button>
    </div>
  );
}