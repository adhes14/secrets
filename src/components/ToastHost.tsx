import React from 'react';
import { ClipboardCheck, X } from 'lucide-react';
import { useVault } from '../state/VaultContext';

export const ToastHost: React.FC = () => {
  const { toasts, dismissToast, clipboardCountdown, clipboardLabel, clearClipboardNow } = useVault();

  return (
    <div className="toast-stack" aria-live="polite">
      {clipboardCountdown > 0 && (
        <div className="clipboard-pill" role="status" id="clipboard-countdown-pill">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <ClipboardCheck size={15} />
            <span>
              {clipboardLabel ?? 'Secret'} clears in <strong>{clipboardCountdown}s</strong>
            </span>
          </span>
          <button
            type="button"
            className="btn btn-sm"
            id="clear-clipboard-now-btn"
            onClick={() => void clearClipboardNow()}
          >
            Clear now
          </button>
        </div>
      )}

      {toasts.map((toast) => (
        <div key={toast.id} className={`toast-item toast-${toast.kind}`} role="status">
          <span>{toast.text}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Dismiss notification"
            onClick={() => dismissToast(toast.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
};
