import React, { useMemo } from 'react';
import { AlertTriangle, ExternalLink, Shield, ShieldAlert } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { OnboardingView } from './components/OnboardingView';
import { PrivacyShield } from './components/PrivacyShield';
import { PwaInstallPrompt } from './components/PwaInstallPrompt';
import { ToastHost } from './components/ToastHost';
import { UnlockView } from './components/UnlockView';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { isEmbeddedInFrame, isRunningInInsecureContext } from './security/runtimeGuard';
import { useVault, VaultProvider } from './state/VaultContext';

const FrameBlockedView: React.FC = () => {
  const { t } = useI18n();
  const topHref = typeof window !== 'undefined' ? window.location.href : '#';

  return (
    <main className="auth-screen">
      <section className="auth-card" role="alert" aria-labelledby="frame-blocked-title">
        <div className="brand-header">
          <div className="brand-mark" aria-hidden="true">
            <ShieldAlert size={22} />
          </div>
          <div>
            <h1 id="frame-blocked-title" className="brand-title">
              {t('security.frameBlockedTitle')}
            </h1>
          </div>
        </div>
        <div className="callout callout-danger">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{t('security.frameBlockedBody')}</span>
        </div>
        <a
          href={topHref}
          target="_top"
          rel="noopener noreferrer"
          className="btn btn-primary"
          style={{ alignSelf: 'flex-start' }}
        >
          <ExternalLink size={15} />
          {t('security.frameBlockedAction')}
        </a>
      </section>
    </main>
  );
};

const SecretsRouter: React.FC = () => {
  const { lifecycle } = useVault();
  const { t } = useI18n();
  const embedded = useMemo(() => isEmbeddedInFrame(), []);
  const insecureContext = useMemo(() => isRunningInInsecureContext(), []);

  if (embedded) {
    return <FrameBlockedView />;
  }

  if (lifecycle === 'loading') {
    return (
      <main className="auth-screen">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-secondary)' }}>
          <Shield size={20} />
          <span>{t('app.loadingVault')}</span>
        </div>
      </main>
    );
  }

  return (
    <>
      {insecureContext && (
        <div className="insecure-context-banner" role="alert">
          <AlertTriangle size={14} style={{ flexShrink: 0 }} />
          <span>{t('security.insecureContextWarning')}</span>
        </div>
      )}
      {lifecycle === 'onboarding' ? (
        <OnboardingView />
      ) : lifecycle === 'locked' ? (
        <UnlockView />
      ) : (
        <AppShell />
      )}
      <PrivacyShield />
      <PwaInstallPrompt hasBottomNav={lifecycle === 'unlocked'} />
    </>
  );
};

export const App: React.FC = () => {
  return (
    <VaultProvider>
      <I18nProvider>
        <SecretsRouter />
        <ToastHost />
      </I18nProvider>
    </VaultProvider>
  );
};

export default App;
