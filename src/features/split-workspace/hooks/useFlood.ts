import { useState } from 'react';

export interface Flood {
  from: string;
  to: string;
  /** Changes with every flood, so it can key the layer that spreads. */
  id: number;
}

/** The colour behind the page and the one it is replacing. */
export function useFlood(color: string): Flood {
  const [flood, setFlood] = useState<Flood>({ from: color, to: color, id: 0 });

  if (flood.to !== color) {
    setFlood({ from: flood.to, to: color, id: flood.id + 1 });
  }

  return flood;
}
