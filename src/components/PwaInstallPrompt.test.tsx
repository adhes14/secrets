// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DISMISS_COOLDOWN_MS, DISMISS_STORAGE_KEY } from '../hooks/usePwaInstall';
import { I18nProvider } from '../i18n/I18nContext';
import { DEFAULT_APP_PREFERENCES } from '../types/vault';
import { PwaInstallPrompt } from './PwaInstallPrompt';

vi.mock('../state/VaultContext', () => ({
  useVault: () => ({
    appPrefs: { ...DEFAULT_APP_PREFERENCES, language: 'es' },
    resolvedLanguage: 'es',
    updatePreferences: vi.fn().mockResolvedValue(undefined),
  }),
}));

const originalUserAgent = navigator.userAgent;

function mockMatchMedia(mobile: boolean, standalone = false) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => {
    const matches =
      query === '(max-width: 860px)'
        ? mobile
        : query === '(display-mode: standalone)'
          ? standalone
          : false;
    return {
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
  });
}

function setUserAgent(ua: string) {
  Object.defineProperty(window.navigator, 'userAgent', {
    value: ua,
    configurable: true,
  });
}

function dispatchBeforeInstallPrompt(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const promptMock = vi.fn().mockResolvedValue(undefined);
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  };
  event.prompt = promptMock;
  event.userChoice = Promise.resolve({ outcome, platform: 'web' });
  act(() => {
    window.dispatchEvent(event);
  });
  return { event, promptMock };
}

describe('PwaInstallPrompt', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
    );
    mockMatchMedia(true, false);
  });

  afterEach(() => {
    cleanup();
    setUserAgent(originalUserAgent);
    vi.restoreAllMocks();
  });

  it('does not render on desktop viewports', () => {
    mockMatchMedia(false, false);
    render(
      <I18nProvider>
        <PwaInstallPrompt />
      </I18nProvider>
    );

    dispatchBeforeInstallPrompt();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not render when already running in standalone mode', () => {
    mockMatchMedia(true, true);
    render(
      <I18nProvider>
        <PwaInstallPrompt />
      </I18nProvider>
    );

    dispatchBeforeInstallPrompt();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not render when dismissed within cooldown period', () => {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now() - 1000));
    render(
      <I18nProvider>
        <PwaInstallPrompt />
      </I18nProvider>
    );

    dispatchBeforeInstallPrompt();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders again after cooldown period expires', () => {
    window.localStorage.setItem(
      DISMISS_STORAGE_KEY,
      String(Date.now() - DISMISS_COOLDOWN_MS - 1000)
    );
    render(
      <I18nProvider>
        <PwaInstallPrompt />
      </I18nProvider>
    );

    dispatchBeforeInstallPrompt();
    expect(screen.getByRole('dialog', { name: 'Instalar Secrets' })).toBeInTheDocument();
  });

  it('triggers native install prompt on mobile when Install button is clicked', async () => {
    render(
      <I18nProvider>
        <PwaInstallPrompt hasBottomNav />
      </I18nProvider>
    );

    const { promptMock } = dispatchBeforeInstallPrompt('accepted');
    const dialog = screen.getByRole('dialog', { name: 'Instalar Secrets' });
    expect(dialog).toHaveClass('with-bottom-nav');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Instalar' }));
    });

    expect(promptMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('dismisses and persists timestamp in localStorage', () => {
    render(
      <I18nProvider>
        <PwaInstallPrompt />
      </I18nProvider>
    );

    dispatchBeforeInstallPrompt();
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.localStorage.getItem(DISMISS_STORAGE_KEY)).not.toBeNull();
  });

  it('shows manual Add to Home Screen instructions on iOS Safari', () => {
    setUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
    );
    render(
      <I18nProvider>
        <PwaInstallPrompt />
      </I18nProvider>
    );

    expect(
      screen.getByText('Toca Compartir y elige "Añadir a pantalla de inicio" para instalar.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Instalar' })).not.toBeInTheDocument();
  });
});
