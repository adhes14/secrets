import React from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { useI18n } from '../i18n/I18nContext';

interface PwaInstallPromptProps {
  hasBottomNav?: boolean;
}

export const PwaInstallPrompt: React.FC<PwaInstallPromptProps> = ({ hasBottomNav = false }) => {
  const { canShow, isIosSafari, triggerInstall, dismiss } = usePwaInstall();
  const { t } = useI18n();

  if (!canShow) {
    return null;
  }

  return (
    <aside
      id="pwa-install-banner"
      className={`pwa-install-banner${hasBottomNav ? ' with-bottom-nav' : ''}`}
      role="dialog"
      aria-live="polite"
      aria-label={t('pwa.installTitle')}
    >
      <div className="pwa-install-icon" aria-hidden="true">
        {isIosSafari ? <Share size={18} /> : <Download size={18} />}
      </div>

      <div className="pwa-install-content">
        <strong className="pwa-install-title">{t('pwa.installTitle')}</strong>
        <p className="pwa-install-desc">
          {isIosSafari ? t('pwa.installIosInstructions') : t('pwa.installDescription')}
        </p>

        {!isIosSafari && (
          <div className="pwa-install-actions">
            <button
              type="button"
              id="pwa-install-btn"
              className="btn btn-primary btn-sm"
              onClick={() => void triggerInstall()}
            >
              {t('pwa.installBtn')}
            </button>
            <button
              type="button"
              id="pwa-dismiss-btn"
              className="btn btn-ghost btn-sm"
              onClick={dismiss}
            >
              {t('pwa.dismissBtn')}
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        id="pwa-close-btn"
        className="icon-btn pwa-install-close"
        aria-label={t('pwa.closeAria')}
        onClick={dismiss}
      >
        <X size={16} />
      </button>
    </aside>
  );
};
