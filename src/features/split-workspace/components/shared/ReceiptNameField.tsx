import { useRef } from 'react';
import { Icon } from './Icon';

interface Props {
  name: string;
  onRename: (name: string) => void;
}

export function ReceiptNameField({ name, onRename }: Props) {
  const ref = useRef<HTMLSpanElement>(null);

  const commit = () => {
    const text = ref.current?.textContent?.trim();
    if (text) onRename(text);
    else if (ref.current) ref.current.textContent = name;
  };

  return (
    <span className="inline-flex w-fit max-w-full items-center gap-1">
      <span
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            ref.current?.blur();
          }
          if (e.key === 'Escape') {
            if (ref.current) ref.current.textContent = name;
            ref.current?.blur();
          }
        }}
        className="-mx-1 cursor-text rounded border border-transparent bg-transparent px-1 text-sm font-bold whitespace-nowrap text-white/80 transition-colors outline-none hover:border-outline-variant focus:border-primary"
      >
        {name}
      </span>
      <Icon name="edit" className="flex-shrink-0 !text-xs text-white/60 opacity-60" />
    </span>
  );
}
