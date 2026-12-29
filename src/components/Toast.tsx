import { useForgeStore } from '../store/useForgeStore';

export function Toast() {
  const toasts = useForgeStore((s) => s.toasts);
  const dismissToast = useForgeStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-region" aria-live="polite" aria-atomic="true">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="toast-pill glass-surface glass-menu"
          role="status"
          onClick={() => dismissToast(toast.id)}
        >
          {toast.text}
        </div>
      ))}
    </div>
  );
}


