import { fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTapOrigin } from '@features/split-workspace/components/shared/tapOrigin';
import { flyFromTap } from './flyFromTap';

const allowMotion = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }));

function avatarAt(left: number, top: number) {
  const avatar = document.createElement('span');
  avatar.getBoundingClientRect = () => new DOMRect(left, top, 20, 20);
  const animate = vi.fn();
  avatar.animate = animate;
  return { avatar, animate };
}

describe('flyFromTap', () => {
  beforeEach(() => {
    renderHook(() => useTapOrigin());
    fireEvent.click(document.body, { detail: 1, clientX: 60, clientY: 310 });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('starts at the tap and ends in the avatar’s own place', () => {
    allowMotion(true);
    const { avatar, animate } = avatarAt(260, 280);

    flyFromTap(avatar);

    const [frames] = animate.mock.calls[0] as [Keyframe[]];
    expect(frames[0].transform).toBe('translate(-200px, 20px) scale(2)');
    expect(frames.at(-1)?.transform).toBe('none');
  });

  it('stays still when motion is not allowed', () => {
    allowMotion(false);
    const { avatar, animate } = avatarAt(260, 280);

    flyFromTap(avatar);

    expect(animate).not.toHaveBeenCalled();
  });
});
