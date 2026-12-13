// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nContext';
import { DEFAULT_APP_PREFERENCES, type ResolvedLanguage } from '../types/vault';
import { OnboardingView } from './OnboardingView';

const createNewVaultMock = vi.fn().mockResolvedValue(undefined);
let activeLang: ResolvedLanguage = 'es';

vi.mock('../state/VaultContext', () => ({
  useVault: () => ({
    createNewVault: createNewVaultMock,
    restoreFromDriveOnOnboarding: vi.fn().mockResolvedValue(undefined),
    restoreFromEncryptedBackup: vi.fn().mockResolvedValue(undefined),
    effectiveClientId: '',
    isOnline: true,
    appPrefs: { ...DEFAULT_APP_PREFERENCES, language: activeLang },
    resolvedLanguage: activeLang,
    updatePreferences: vi.fn().mockResolvedValue(undefined),
  }),
}));

describe('OnboardingView', () => {
  beforeEach(() => {
    activeLang = 'es';
    createNewVaultMock.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders plain-language explanation of the app and its security in Spanish', () => {
    render(
      <I18nProvider>
        <OnboardingView />
      </I18nProvider>
    );

    expect(screen.getByText('¿Qué es Secrets y qué tan seguro es?')).toBeInTheDocument();
    expect(screen.getByText('Solo tú tienes la llave')).toBeInTheDocument();
    expect(screen.getByText('Protección preparada para el futuro')).toBeInTheDocument();
  });

  it('enforces the 12-character minimum and rejects trivial master passwords', () => {
    render(
      <I18nProvider>
        <OnboardingView />
      </I18nProvider>
    );

    const pwInput = screen.getByLabelText('Contraseña maestra');
    const confirmInput = screen.getByLabelText('Confirmar contraseña maestra');
    const submitBtn = screen.getByRole('button', { name: 'Crear bóveda cifrada' });

    fireEvent.change(pwInput, { target: { value: 'corta12345' } });
    fireEvent.change(confirmInput, { target: { value: 'corta12345' } });
    fireEvent.click(submitBtn);
    expect(
      screen.getByText('Usa una contraseña maestra de al menos 12 caracteres.')
    ).toBeInTheDocument();
    expect(createNewVaultMock).not.toHaveBeenCalled();

    fireEvent.change(pwInput, { target: { value: '123456789012' } });
    fireEvent.change(confirmInput, { target: { value: '123456789012' } });
    fireEvent.click(submitBtn);
    expect(
      screen.getByText('Evita caracteres repetidos o secuencias simples como "123456" o "abcdef".')
    ).toBeInTheDocument();
    expect(createNewVaultMock).not.toHaveBeenCalled();
  });

  it('suggests a strong passphrase and passes selected KDF profile to createNewVault', () => {
    render(
      <I18nProvider>
        <OnboardingView />
      </I18nProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sugerir frase segura' }));
    const pwInput = screen.getByLabelText('Contraseña maestra') as HTMLInputElement;
    const confirmInput = screen.getByLabelText('Confirmar contraseña maestra') as HTMLInputElement;
    expect(pwInput.value.length).toBeGreaterThanOrEqual(12);
    expect(confirmInput.value).toBe(pwInput.value);

    fireEvent.click(screen.getByRole('button', { name: 'Nivel de protección (avanzado)' }));
    fireEvent.change(screen.getByLabelText('Fuerza de derivación de clave (Argon2id)'), {
      target: { value: 'high' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Crear bóveda cifrada' }));
    expect(createNewVaultMock).toHaveBeenCalledWith(pwInput.value, 'high');
  });

  it('renders a responsive compact language selector inside the onboarding header', () => {
    render(
      <I18nProvider>
        <OnboardingView />
      </I18nProvider>
    );

    const select = screen.getByLabelText('Idioma de la aplicación');
    expect(select).toHaveClass('select', 'language-select-compact');
    expect(select.parentElement).toHaveClass('language-selector-compact');
  });
});
