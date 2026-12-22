// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nContext';
import { DEFAULT_APP_PREFERENCES } from '../types/vault';
import { PrivacyShield } from './PrivacyShield';

let mockLifecycle: 'locked' | 'unlocked' = 'unlocked';
let mockPrivacyScreenOnBlur = true;

vi.mock('../state/VaultContext', () => ({
  useVault: () => ({
    lifecycle: mockLifecycle,
    appPrefs: {
      ...DEFAULT_APP_PREFERENCES,
      language: 'en' as const,
      privacyScreenOnBlur: mockPrivacyScreenOnBlur,
    },
    resolvedLanguage: 'en',
    updatePreferences: vi.fn(),
  }),
}));

describe('PrivacyShield', () => {
  beforeEach(() => {
    mockLifecycle = 'unlocked';
    mockPrivacyScreenOnBlur = true;
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows shield on window blur and hides it on focus when unlocked and enabled', () => {
    render(
      <I18nProvider>
        <PrivacyShield />
      </I18nProvider>
    );

    expect(screen.queryByRole('dialog', { name: 'Privacy screen active' })).not.toBeInTheDocument();

    fireEvent.blur(window);
    expect(screen.getByRole('dialog', { name: 'Privacy screen active' })).toBeInTheDocument();

    fireEvent.focus(window);
    expect(screen.queryByRole('dialog', { name: 'Privacy screen active' })).not.toBeInTheDocument();
  });

  it('shows shield when visibilitychange moves to hidden and clears when visible', () => {
    render(
      <I18nProvider>
        <PrivacyShield />
      </I18nProvider>
    );

    act(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByRole('dialog', { name: 'Privacy screen active' })).toBeInTheDocument();

    act(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.queryByRole('dialog', { name: 'Privacy screen active' })).not.toBeInTheDocument();
  });

  it('does not render when disabled or when vault is locked', () => {
    mockPrivacyScreenOnBlur = false;
    const { rerender } = render(
      <I18nProvider>
        <PrivacyShield />
      </I18nProvider>
    );
    fireEvent.blur(window);
    expect(screen.queryByRole('dialog', { name: 'Privacy screen active' })).not.toBeInTheDocument();

    mockPrivacyScreenOnBlur = true;
    mockLifecycle = 'locked';
    rerender(
      <I18nProvider>
        <PrivacyShield />
      </I18nProvider>
    );
    fireEvent.blur(window);
    expect(screen.queryByRole('dialog', { name: 'Privacy screen active' })).not.toBeInTheDocument();
  });
});
