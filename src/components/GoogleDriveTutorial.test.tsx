// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nContext';
import { DEFAULT_APP_PREFERENCES, type ResolvedLanguage } from '../types/vault';
import { DRIVE_APPDATA_SCOPE, GoogleDriveTutorial } from './GoogleDriveTutorial';

const copySecretMock = vi.fn().mockResolvedValue(undefined);
let activeLang: ResolvedLanguage = 'es';

vi.mock('../state/VaultContext', () => ({
  useVault: () => ({
    copySecret: copySecretMock,
    appPrefs: { ...DEFAULT_APP_PREFERENCES, language: activeLang },
    resolvedLanguage: activeLang,
    updatePreferences: vi.fn().mockResolvedValue(undefined),
  }),
}));

describe('GoogleDriveTutorial', () => {
  beforeEach(() => {
    activeLang = 'es';
    copySecretMock.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders the friendly 7-step Spanish tutorial with current origin and scope', () => {
    render(
      <I18nProvider>
        <GoogleDriveTutorial />
      </I18nProvider>
    );

    expect(
      screen.getByText('Conecta tu propio Google Drive en pocos minutos')
    ).toBeInTheDocument();
    expect(screen.getByText('Progreso: 0 de 7 pasos completados')).toBeInTheDocument();
    expect(screen.getByText(DRIVE_APPDATA_SCOPE)).toBeInTheDocument();
    expect(screen.getByTestId('tutorial-current-origin')).toHaveTextContent(
      window.location.origin
    );
  });

  it('tracks step completion progress interactively and completes at 100%', () => {
    render(
      <I18nProvider>
        <GoogleDriveTutorial />
      </I18nProvider>
    );

    for (let step = 1; step <= 7; step += 1) {
      const btn = screen.getByRole('button', {
        name: `Marcar paso ${step} como completado`,
      });
      fireEvent.click(btn);
      expect(btn).toHaveAttribute('aria-pressed', 'true');
    }

    expect(
      screen.getByText('¡Todo listo! Ya puedes pegar tu Client ID y conectar.')
    ).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('copies the Drive scope and current origin via copySecret', () => {
    render(
      <I18nProvider>
        <GoogleDriveTutorial />
      </I18nProvider>
    );

    fireEvent.click(document.getElementById('tutorial-copy-scope-btn')!);
    expect(copySecretMock).toHaveBeenCalledWith(DRIVE_APPDATA_SCOPE, 'Alcance de Drive', false);

    fireEvent.click(document.getElementById('tutorial-copy-origin-btn')!);
    expect(copySecretMock).toHaveBeenCalledWith(
      window.location.origin,
      'Origen de la app',
      false
    );
  });

  it('toggles troubleshooting FAQ and triggers onGoToInput callback', () => {
    const onGoToInput = vi.fn();
    render(
      <I18nProvider>
        <GoogleDriveTutorial onGoToInput={onGoToInput} />
      </I18nProvider>
    );

    expect(
      screen.queryByText('Error 400: origin_mismatch o redirect_uri_mismatch')
    ).not.toBeInTheDocument();

    fireEvent.click(document.getElementById('tutorial-faq-toggle-btn')!);
    expect(
      screen.getByText('Error 400: origin_mismatch o redirect_uri_mismatch')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Error 403: access_denied (Acceso bloqueado)')
    ).toBeInTheDocument();

    fireEvent.click(document.getElementById('tutorial-go-to-input-btn')!);
    expect(onGoToInput).toHaveBeenCalledTimes(1);
  });
});
