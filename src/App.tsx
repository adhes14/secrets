import React from 'react';
import { Shield } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { OnboardingView } from './components/OnboardingView';
import { ToastHost } from './components/ToastHost';
import { UnlockView } from './components/UnlockView';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { useVault, VaultProvider } from './state/VaultContext';

const SecretsRouter: React.FC = () => {
  const { lifecycle } = useVault();
  const { t } = useI18n();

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

  if (lifecycle === 'onboarding') {
    return <OnboardingView />;
  }

  if (lifecycle === 'locked') {
    return <UnlockView />;
  }

  return <AppShell />;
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
