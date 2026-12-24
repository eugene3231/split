import type { ComponentProps } from 'react';
import { cn } from '@shared/utils/cn';

interface FilePickerProps extends Omit<ComponentProps<'input'>, 'type'> {
  icon: string;
  label: string;
}

export function FilePicker({ icon, label, className, ...inputProps }: FilePickerProps) {
  return (
    <label
      className={cn(
        'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold whitespace-nowrap transition-colors focus-within:ring-2 focus-within:ring-primary/30 focus-within:ring-offset-2',
        className,
      )}
    >
      <span aria-hidden="true" className="material-symbols-outlined text-xl max-[359px]:hidden!">
        {icon}
      </span>
      {label}
      <input type="file" className="sr-only" {...inputProps} />
    </label>
  );
}
