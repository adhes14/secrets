import React from 'react';
import { Shield } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { OnboardingView } from './components/OnboardingView';
import { ToastHost } from './components/ToastHost';
import { UnlockView } from './components/UnlockView';
import { useVault, VaultProvider } from './state/VaultContext';

const SecretsRouter: React.FC = () => {
  const { lifecycle } = useVault();

  if (lifecycle === 'loading') {
    return (
      <main className="auth-screen">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-secondary)' }}>
          <Shield size={20} />
          <span>Loading encrypted vault...</span>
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
      <SecretsRouter />
      <ToastHost />
    </VaultProvider>
  );
};

export default App;
