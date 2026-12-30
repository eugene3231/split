import { followTap } from '@features/split-workspace/components/shared/tapOrigin';
import type { Flood } from '@features/split-workspace/hooks/useFlood';
import { cn } from '@shared/utils/cn';

interface Props {
  flood: Flood;
  className?: string;
}

/**
 * The old ground with the new one spreading over it from the last tap. The tap is in viewport
 * coordinates, so its top left corner has to sit on the viewport's: two layers that both do,
 * such as the page's and the app bar's, spread as one.
 */
export function FloodLayer({ flood, className }: Props) {
  return (
    <div
      aria-hidden
      data-testid="flood"
      className={cn('pointer-events-none inset-0 -z-10 overflow-clip', className)}
      style={{ backgroundColor: flood.from }}
    >
      <div
        key={flood.id}
        ref={followTap}
        className={cn('absolute inset-0', flood.id > 0 && 'motion-safe:animate-flood')}
        style={{ backgroundColor: flood.to }}
      />
    </div>
  );
}
