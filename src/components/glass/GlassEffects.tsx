import { useEffect } from 'react';

/**
 * Drives the liquid-glass sheen and subtle tilt from the pointer position.
 *
 * Uses event delegation so existing components only need a CSS class; no
 * per-component handlers or state updates are required.
 */
export function GlassEffects() {
  useEffect(() => {
    const root = document.documentElement;
    const reducedMotion =
      root.ownerDocument.defaultView?.matchMedia?.(
        '(prefers-reduced-motion: reduce)',
      )?.matches ?? false;

    let frame = 0;
    let current: HTMLElement | null = null;

    const reset = (element: HTMLElement | null) => {
      if (!element) return;
      element.style.removeProperty('--glass-x');
      element.style.removeProperty('--glass-y');
      element.style.removeProperty('--glass-glare');
      element.style.removeProperty('--glass-tilt-x');
      element.style.removeProperty('--glass-tilt-y');
    };

    const onPointerMove = (event: PointerEvent) => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const target = event.target;
        if (!(target instanceof Element)) return;

        const element = target.closest<HTMLElement>(
          '.glass-interactive, .glass-surface',
        );
        if (element !== current) {
          reset(current);
          current = element;
        }
        if (!element) return;

        const rect = element.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;

        const x = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
        const y = Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1);

        element.style.setProperty('--glass-x', `${(x * 100).toFixed(1)}%`);
        element.style.setProperty('--glass-y', `${(y * 100).toFixed(1)}%`);
        element.style.setProperty('--glass-glare', '0.75');

        if (!reducedMotion) {
          element.style.setProperty('--glass-tilt-x', `${((0.5 - y) * 6).toFixed(2)}deg`);
          element.style.setProperty('--glass-tilt-y', `${((x - 0.5) * 6).toFixed(2)}deg`);
        }
      });
    };

    const onPointerOut = (event: PointerEvent) => {
      if (!current) return;
      const next = event.relatedTarget;
      if (next instanceof Node && current.contains(next)) return;
      reset(current);
      current = null;
    };

    const onWindowBlur = () => {
      reset(current);
      current = null;
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerout', onPointerOut, { passive: true });
    window.addEventListener('blur', onWindowBlur);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      reset(current);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerout', onPointerOut);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  return null;
}
