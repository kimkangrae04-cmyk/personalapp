import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
export default function WorkspaceModal({open,onClose,title,description,children}) {
  return <Dialog.Root open={open} onOpenChange={value=>{if(!value)onClose();}}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" /><Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[96vw] max-w-6xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border bg-white p-5 shadow-xl sm:p-7">
    <Dialog.Title className="pr-10 text-xl font-semibold">{title}</Dialog.Title><Dialog.Description className="mt-2 text-sm text-[#6B7684]">{description}</Dialog.Description>
    <Dialog.Close className="absolute right-4 top-4 rounded-lg p-2 hover:bg-gray-100" aria-label="팝업 닫기"><X className="h-5 w-5" /></Dialog.Close>
    <div className="mt-5">{children}</div>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
