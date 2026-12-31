import { useRef } from 'react';

interface SplitResizerProps {
  orientation: 'vertical' | 'horizontal';
  ariaLabel: string;
  ariaValueNow?: number;
  ariaValueMin?: number;
  ariaValueMax?: number;
  className?: string;
  onDragDelta: (deltaPx: number) => void;
  onDoubleClickReset?: () => void;
}

/**
 * Accessible pointer + keyboard draggable splitter handle for resizing adjacent panes.
 */
export function SplitResizer({
  orientation,
  ariaLabel,
  ariaValueNow,
  ariaValueMin,
  ariaValueMax,
  className = '',
  onDragDelta,
  onDoubleClickReset,
}: SplitResizerProps) {
  const draggingRef = useRef(false);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    draggingRef.current = true;
    let lastPos = orientation === 'vertical' ? e.clientX : e.clientY;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = orientation === 'vertical' ? 'col-resize' : 'row-resize';
    document.body.style.userSelect = 'none';

    const onMove = (moveEvent: PointerEvent) => {
      if (!draggingRef.current) return;
      const nextPos = orientation === 'vertical' ? moveEvent.clientX : moveEvent.clientY;
      const delta = nextPos - lastPos;
      if (delta !== 0) {
        lastPos = nextPos;
        onDragDelta(delta);
      }
    };

    const onUp = () => {
      draggingRef.current = false;
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 16;
    if (orientation === 'vertical') {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        onDragDelta(step);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onDragDelta(-step);
      }
    } else {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        onDragDelta(step);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        onDragDelta(-step);
      }
    }
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-orientation={orientation}
      aria-valuenow={ariaValueNow}
      aria-valuemin={ariaValueMin}
      aria-valuemax={ariaValueMax}
      className={`split-resizer split-resizer-${orientation} ${className}`.trim()}
      title="Drag to resize (double-click to reset)"
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onDoubleClick={onDoubleClickReset}
    >
      <span className="split-resizer-grip" aria-hidden="true" />
    </div>
  );
}
