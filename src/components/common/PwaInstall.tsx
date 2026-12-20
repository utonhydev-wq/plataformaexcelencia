import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import {
  detectIsIOS,
  detectIsStandalone,
  isDismissalActive,
  readPwaDismissedAt,
  savePwaDismissedNow,
} from '../../utils/pwaHelpers';
import { getModalExitDurationMs, useAnimatedPresence } from '../../utils/motionConfig';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaInstallContextValue {
  isStandalone: boolean;
  isIOS: boolean;
  hasNativePrompt: boolean;
  bannerVisible: boolean;
  guideOpen: boolean;
  triggerInstall: () => Promise<void>;
  dismissBanner: () => void;
  closeGuide: () => void;
}

const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

export function PwaInstallProvider({ children }: { children: React.ReactNode }) {
  const { notify } = usePortal();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => detectIsStandalone());
  const [isIOS] = useState<boolean>(() => {
    if (typeof navigator === 'undefined') return false;
    return detectIsIOS(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  });
  const [isDismissed, setIsDismissed] = useState<boolean>(() =>
    isDismissalActive(readPwaDismissedAt())
  );
  const [delayElapsed, setDelayElapsed] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  // Listen for native install prompt & installed confirmation
  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setGuideOpen(false);
      notify('Aplicativo instalado com sucesso!', 'success');
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    let mediaQuery: MediaQueryList | null = null;
    const onDisplayModeChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) {
        setIsStandalone(true);
        setGuideOpen(false);
      }
    };
    if (typeof window.matchMedia === 'function') {
      mediaQuery = window.matchMedia('(display-mode: standalone)');
      if (mediaQuery.matches) {
        setIsStandalone(true);
      }
      mediaQuery.addEventListener?.('change', onDisplayModeChange);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      mediaQuery?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, [notify]);

  // Show smart install banner 2.5 seconds after opening the portal
  useEffect(() => {
    if (isStandalone || isDismissed) return;
    const timer = window.setTimeout(() => {
      setDelayElapsed(true);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [isStandalone, isDismissed]);

  // Close guide modal on Escape
  useEffect(() => {
    if (!guideOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setGuideOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  const dismissBanner = useCallback(() => {
    savePwaDismissedNow();
    setIsDismissed(true);
  }, []);

  const closeGuide = useCallback(() => {
    setGuideOpen(false);
  }, []);

  const triggerInstall = useCallback(async () => {
    if (isStandalone) return;

    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setDeferredPrompt(null);
          setIsDismissed(true);
        }
      } catch {
        setGuideOpen(true);
      }
      return;
    }

    // iOS Safari or browsers without an active beforeinstallprompt event open the step-by-step guide
    setGuideOpen(true);
  }, [deferredPrompt, isStandalone]);

  const value = useMemo<PwaInstallContextValue>(
    () => ({
      isStandalone,
      isIOS,
      hasNativePrompt: Boolean(deferredPrompt),
      bannerVisible: !isStandalone && !isDismissed && delayElapsed && !guideOpen,
      guideOpen,
      triggerInstall,
      dismissBanner,
      closeGuide,
    }),
    [
      isStandalone,
      isIOS,
      deferredPrompt,
      isDismissed,
      delayElapsed,
      guideOpen,
      triggerInstall,
      dismissBanner,
      closeGuide,
    ]
  );

  return (
    <PwaInstallContext.Provider value={value}>
      {children}
      <PwaInstallGuideModal />
    </PwaInstallContext.Provider>
  );
}

export function usePwaInstall(): PwaInstallContextValue {
  const ctx = useContext(PwaInstallContext);
  if (!ctx) {
    throw new Error('usePwaInstall must be used within PwaInstallProvider');
  }
  return ctx;
}

export function PwaInstallButton() {
  const { isStandalone, triggerInstall } = usePwaInstall();

  if (isStandalone) return null;

  return (
    <button
      type="button"
      onClick={() => void triggerInstall()}
      aria-label="Baixar App da Plataforma Excelência"
      title="Instalar aplicativo na tela inicial"
      className="min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#241EA8]/25 dark:border-[#7C86FF]/30 bg-[#241EA8]/[0.08] dark:bg-[#3B49DF]/18 hover:bg-[#241EA8]/[0.14] dark:hover:bg-[#3B49DF]/28 text-[11px] sm:text-xs font-semibold text-[#241EA8] dark:text-[#C7CEFF] inline-flex items-center gap-1 sm:gap-1.5 ui-press cursor-pointer whitespace-nowrap shrink-0"
    >
      <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
      <span>Baixar App</span>
    </button>
  );
}

export function PwaInstallBanner() {
  const { bannerVisible, isIOS, triggerInstall, dismissBanner } = usePwaInstall();
  const { shouldRender, isEntering } = useAnimatedPresence(bannerVisible, 200);

  if (!shouldRender) return null;

  return (
    <aside
      role="region"
      aria-label="Instalar aplicativo da Plataforma Excelência"
      className={`fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:bottom-20 left-3 right-3 sm:left-auto sm:right-6 sm:w-[392px] z-40 no-print toast-motion ${
        isEntering
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.12] shadow-2xl shadow-slate-900/15 dark:shadow-black/50 p-3.5 sm:p-4">
        <div className="flex items-start gap-3.5">
          <img
            src="/icon-192.png?v=2"
            alt="Ícone Plataforma Excelência"
            width={44}
            height={44}
            className="w-11 h-11 rounded-xl shrink-0 shadow-sm"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-snug">
                Instale o App da Plataforma Excelência
              </h2>
              <button
                type="button"
                onClick={dismissBanner}
                aria-label="Fechar aviso de instalação"
                className="-mt-1.5 -mr-1.5 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] ui-press cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              Acesse seu relatório, redações e frequência direto da tela inicial.
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void triggerInstall()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#241EA8] hover:bg-[#1D188B] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CF0] text-white text-xs font-semibold inline-flex items-center gap-1.5 ui-interactive cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{isIOS ? 'Como instalar no iPhone' : 'Instalar agora'}</span>
              </button>
              <button
                type="button"
                onClick={dismissBanner}
                className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] ui-press cursor-pointer whitespace-nowrap"
              >
                Agora não
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

function PwaInstallGuideModal() {
  const { guideOpen, isIOS, closeGuide } = usePwaInstall();
  const { shouldRender, isEntering } = useAnimatedPresence(guideOpen, getModalExitDurationMs);

  if (!shouldRender) return null;

  const modalState = guideOpen ? (isEntering ? 'open' : 'entering') : 'closing';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      className={`fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] no-print ${
        guideOpen ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      <div
        data-state={modalState}
        className={`fixed inset-0 bg-slate-950/75 backdrop-fade ${
          guideOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
        onClick={closeGuide}
        aria-hidden="true"
      />
      <div
        data-state={modalState}
        className={`relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden overscroll-contain modal-scroll rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.1] shadow-2xl modal-sheet-panel ${
          guideOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icon-192.png?v=2"
              alt="Ícone Plataforma Excelência"
              width={36}
              height={36}
              className="w-9 h-9 rounded-lg shrink-0 shadow-sm"
            />
            <div className="min-w-0">
              <h2
                id="pwa-install-guide-title"
                className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate"
              >
                {isIOS ? 'Instalar no iPhone ou iPad' : 'Instalar App na Tela Inicial'}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                Portal Plataforma Excelência
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeGuide}
            aria-label="Fechar instruções de instalação"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {isIOS ? (
            <ol className="space-y-3">
              <li className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-white/[0.07] p-3.5">
                <span className="w-8 h-8 rounded-lg bg-[#241EA8]/10 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#9EA6FF] flex items-center justify-center shrink-0">
                  <Share className="w-4 h-4" />
                </span>
                <div className="text-xs sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] leading-relaxed">
                  <span className="font-mono text-[11px] font-semibold text-[#241EA8] dark:text-[#8E97FF] mr-1.5">
                    01.
                  </span>
                  Toque no ícone de <strong>Compartilhar</strong> (quadrado com seta para cima na barra do Safari).
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-white/[0.07] p-3.5">
                <span className="w-8 h-8 rounded-lg bg-[#241EA8]/10 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#9EA6FF] flex items-center justify-center shrink-0">
                  <PlusSquare className="w-4 h-4" />
                </span>
                <div className="text-xs sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] leading-relaxed">
                  <span className="font-mono text-[11px] font-semibold text-[#241EA8] dark:text-[#8E97FF] mr-1.5">
                    02.
                  </span>
                  Role para baixo e toque em <strong>&ldquo;Adicionar à Tela de Início&rdquo;</strong>.
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-white/[0.07] p-3.5">
                <span className="w-8 h-8 rounded-lg bg-[#22C55E]/15 text-[#16A34A] dark:text-[#4ADE80] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
                <div className="text-xs sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] leading-relaxed">
                  <span className="font-mono text-[11px] font-semibold text-[#16A34A] dark:text-[#4ADE80] mr-1.5">
                    03.
                  </span>
                  Toque em <strong>&ldquo;Adicionar&rdquo;</strong> no canto superior direito para concluir.
                </div>
              </li>
            </ol>
          ) : (
            <ol className="space-y-3">
              <li className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-white/[0.07] p-3.5">
                <span className="w-8 h-8 rounded-lg bg-[#241EA8]/10 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#9EA6FF] flex items-center justify-center shrink-0">
                  <MoreVertical className="w-4 h-4" />
                </span>
                <div className="text-xs sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] leading-relaxed">
                  <span className="font-mono text-[11px] font-semibold text-[#241EA8] dark:text-[#8E97FF] mr-1.5">
                    01.
                  </span>
                  Clique no menu do navegador <strong>(⋮)</strong> no canto superior direito — ou no ícone de instalação na barra de endereços.
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-white/[0.07] p-3.5">
                <span className="w-8 h-8 rounded-lg bg-[#241EA8]/10 dark:bg-[#3B49DF]/20 text-[#241EA8] dark:text-[#9EA6FF] flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </span>
                <div className="text-xs sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] leading-relaxed">
                  <span className="font-mono text-[11px] font-semibold text-[#241EA8] dark:text-[#8E97FF] mr-1.5">
                    02.
                  </span>
                  Selecione <strong>&ldquo;Instalar aplicativo&rdquo;</strong> ou <strong>&ldquo;Adicionar à tela inicial&rdquo;</strong> e confirme.
                </div>
              </li>
            </ol>
          )}

          <button
            type="button"
            onClick={closeGuide}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#241EA8] hover:bg-[#1D188B] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CF0] text-white text-sm font-semibold ui-interactive cursor-pointer"
          >
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
}
