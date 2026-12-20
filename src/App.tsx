import React, { useRef } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { LoginView } from './components/auth/LoginView';
import { AdminWorkspace } from './components/admin/AdminWorkspace';
import { StudentWorkspace } from './components/student/StudentWorkspace';
import { useThemeMode } from './components/common/ThemeToggle';
import { PwaInstallBanner, PwaInstallProvider } from './components/common/PwaInstall';
import { SplashScreen } from './components/common/SplashScreen';
import { PortalProvider, usePortal, type ToastTone } from './services/dataStore';
import { useAnimatedPresence } from './utils/motionConfig';

function ToastHost() {
  const { toast, dismissToast } = usePortal();
  const lastToastRef = useRef<{ id: number; message: string; tone: ToastTone } | null>(toast);
  if (toast) lastToastRef.current = toast;
  const activeToast = toast ?? lastToastRef.current;

  const { shouldRender, isEntering } = useAnimatedPresence(Boolean(toast), 200);
  if (!shouldRender || !activeToast) return null;

  const isError = activeToast.tone === 'error';
  const isWarning = activeToast.tone === 'warning';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-4 sm:right-6 z-[70] max-w-md w-[calc(100vw-2rem)] sm:w-auto pointer-events-none no-print"
    >
      <div
        className={`flex items-center gap-3 px-4 py-3 rounded-xl shadow-xl text-xs sm:text-sm border toast-motion ${
          isEntering
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-3 pointer-events-none'
        } ${
          isError
            ? 'bg-red-600 dark:bg-red-700 text-white border-red-400/40'
            : isWarning
              ? 'bg-amber-950 text-amber-50 border-amber-500/40'
              : 'bg-[#0F172A] dark:bg-[#1B2436] text-white border-white/10'
        }`}
      >
        {isError ? (
          <AlertCircle className="w-4 h-4 text-white shrink-0" />
        ) : isWarning ? (
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
        ) : activeToast.tone === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
        ) : (
          <Info className="w-4 h-4 text-[#06B6D4] shrink-0" />
        )}
        <span className="font-medium leading-snug">{activeToast.message}</span>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="Fechar notificação"
          className={`ml-auto p-1 rounded-lg ui-press cursor-pointer shrink-0 ${
            isError ? 'text-red-100 hover:text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function PortalRouter() {
  const { session, authChecked } = usePortal();
  const { dark, toggle } = useThemeMode();

  let content: React.ReactNode;
  if (!session) {
    content = <LoginView dark={dark} onToggleTheme={toggle} />;
  } else if (session.role === 'admin') {
    content = session.previewAsStudentId ? (
      <StudentWorkspace
        studentId={session.previewAsStudentId}
        isTeacherPreview={true}
        dark={dark}
        onToggleTheme={toggle}
      />
    ) : (
      <AdminWorkspace dark={dark} onToggleTheme={toggle} />
    );
  } else {
    content = (
      <StudentWorkspace
        studentId={session.studentId ?? ''}
        isTeacherPreview={false}
        dark={dark}
        onToggleTheme={toggle}
      />
    );
  }

  return (
    <>
      {content}
      <PwaInstallBanner />
      <ToastHost />
      <SplashScreen authChecked={authChecked} />
    </>
  );
}

export default function App() {
  return (
    <PortalProvider>
      <PwaInstallProvider>
        <PortalRouter />
      </PwaInstallProvider>
    </PortalProvider>
  );
}
