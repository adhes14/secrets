import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_STORAGE_KEY = 'secrets.pwaInstallDismissedAt';
const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const MOBILE_MEDIA_QUERY = '(max-width: 860px)';

function getIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(display-mode: standalone)').matches;
  }
  return false;
}

function getIsMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
  }
  return window.innerWidth <= 860;
}

function getIsIosSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const isIosDevice = /iphone|ipad|ipod/i.test(ua);
  const isOtherIosBrowser = /crios|fxios|edgios|opios/i.test(ua);
  const isSafari = /safari/i.test(ua);
  return isIosDevice && isSafari && !isOtherIosBrowser;
}

function isDismissedRecently(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    if (!Number.isFinite(timestamp)) return false;
    return Date.now() - timestamp < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export interface UsePwaInstallResult {
  canShow: boolean;
  isIosSafari: boolean;
  hasNativePrompt: boolean;
  triggerInstall: () => Promise<void>;
  dismiss: () => void;
}

export function usePwaInstall(): UsePwaInstallResult {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(() => getIsMobileViewport());
  const [isStandalone, setIsStandalone] = useState<boolean>(() => getIsStandalone());
  const [dismissed, setDismissed] = useState<boolean>(() => isDismissedRecently());
  const [iosSafari] = useState<boolean>(() => getIsIosSafari());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }

    const mobileMq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const standaloneMq = window.matchMedia('(display-mode: standalone)');

    const handleMobileChange = (event: MediaQueryListEvent) => {
      setIsMobile(event.matches);
    };
    const handleStandaloneChange = (event: MediaQueryListEvent) => {
      setIsStandalone(event.matches);
    };

    setIsMobile(mobileMq.matches);
    setIsStandalone(getIsStandalone());

    if (typeof mobileMq.addEventListener === 'function') {
      mobileMq.addEventListener('change', handleMobileChange);
      standaloneMq.addEventListener('change', handleStandaloneChange);
      return () => {
        mobileMq.removeEventListener('change', handleMobileChange);
        standaloneMq.removeEventListener('change', handleStandaloneChange);
      };
    }

    return undefined;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const dismiss = useCallback(() => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }, []);

  const triggerInstall = useCallback(async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (outcome === 'accepted') {
      setIsStandalone(true);
    } else {
      dismiss();
    }
  }, [deferredPrompt, dismiss]);

  const hasNativePrompt = deferredPrompt !== null;
  const canShow = isMobile && !isStandalone && !dismissed && (hasNativePrompt || iosSafari);

  return {
    canShow,
    isIosSafari: iosSafari && !hasNativePrompt,
    hasNativePrompt,
    triggerInstall,
    dismiss,
  };
}

export { DISMISS_STORAGE_KEY, DISMISS_COOLDOWN_MS };
