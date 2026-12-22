import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';

export const PrivacyShield: React.FC = () => {
  const { lifecycle, appPrefs } = useVault();
  const { t } = useI18n();
  const enabled = lifecycle === 'unlocked' && appPrefs.privacyScreenOnBlur;

  const [obscured, setObscured] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setObscured(false);
      return undefined;
    }

    const showShield = () => setObscured(true);
    const hideShield = () => setObscured(false);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        showShield();
      } else {
        hideShield();
      }
    };

    const onPageShow = () => {
      if (document.visibilityState === 'visible') {
        hideShield();
      }
    };

    window.addEventListener('blur', showShield);
    window.addEventListener('pagehide', showShield);
    window.addEventListener('focus', hideShield);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (document.visibilityState === 'hidden') {
      showShield();
    }

    return () => {
      window.removeEventListener('blur', showShield);
      window.removeEventListener('pagehide', showShield);
      window.removeEventListener('focus', hideShield);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled]);

  if (!enabled || !obscured) {
    return null;
  }

  return (
    <div
      id="privacy-shield-overlay"
      className="privacy-shield"
      role="dialog"
      aria-modal="true"
      aria-label={t('privacy.shieldTitle')}
    >
      <div className="privacy-shield-content">
        <div className="privacy-shield-icon" aria-hidden="true">
          <Shield size={32} />
        </div>
        <div className="privacy-shield-title">{t('app.name')}</div>
        <p className="privacy-shield-text">{t('privacy.shieldSubtitle')}</p>
      </div>
    </div>
  );
};
