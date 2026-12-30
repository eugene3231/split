import type { ComponentProps } from 'react';
import { cn } from '@shared/utils/cn';
import type { IconName } from './iconNames';

interface Props extends Omit<ComponentProps<'span'>, 'children'> {
  name: IconName;
}

export function Icon({ name, className, ...props }: Props) {
  return (
    <span aria-hidden="true" className={cn('material-symbols-outlined', className)} {...props}>
      {name}
    </span>
  );
}
