// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nContext';
import { createInitialSyncMeta } from '../storage/db';
import { DEFAULT_APP_PREFERENCES } from '../types/vault';
import { UnlockView } from './UnlockView';

const unlockVaultMock = vi.fn();

vi.mock('../state/VaultContext', () => ({
  useVault: () => ({
    unlockVault: unlockVaultMock,
    resetLocalVault: vi.fn().mockResolvedValue(undefined),
    syncMeta: createInitialSyncMeta(),
    isOnline: true,
    appPrefs: { ...DEFAULT_APP_PREFERENCES, language: 'en' as const },
    resolvedLanguage: 'en',
    updatePreferences: vi.fn(),
  }),
}));

describe('UnlockView security hardening', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    unlockVaultMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('applies exponential cooldown after 3 consecutive failed unlock attempts', async () => {
    unlockVaultMock.mockRejectedValue(new Error('Incorrect master password'));

    render(
      <I18nProvider>
        <UnlockView />
      </I18nProvider>
    );

    const input = screen.getByLabelText('Master Password');
    const submit = () => screen.getByRole('button', { name: /Unlock Vault|Wait/i });

    expect(input).toHaveAttribute('spellcheck', 'false');
    expect(input).toHaveAttribute('autocorrect', 'off');
    expect(input).toHaveAttribute('autocapitalize', 'none');

    fireEvent.change(input, { target: { value: 'wrong-password' } });

    for (let i = 0; i < 3; i += 1) {
      await act(async () => {
        fireEvent.click(submit());
        await Promise.resolve();
      });
    }

    expect(screen.getByText(/Please wait 5s/i)).toBeInTheDocument();
    expect(submit()).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(submit()).not.toBeDisabled();

    await act(async () => {
      fireEvent.click(submit());
      await Promise.resolve();
    });
    expect(screen.getByText(/Please wait 15s/i)).toBeInTheDocument();
  });
});
