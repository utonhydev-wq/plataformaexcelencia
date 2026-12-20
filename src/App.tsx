import React from 'react';
import { CheckCircle2, Info, X } from 'lucide-react';
import { LoginView } from './components/auth/LoginView';
import { AdminWorkspace } from './components/admin/AdminWorkspace';
import { StudentWorkspace } from './components/student/StudentWorkspace';
import { useThemeMode } from './components/common/ThemeToggle';
import { PwaInstallBanner, PwaInstallProvider } from './components/common/PwaInstall';
import { SplashScreen } from './components/common/SplashScreen';
import { PortalProvider, usePortal } from './services/dataStore';

function ToastHost() {
  const { toast, dismissToast } = usePortal();
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-4 sm:right-6 z-[70] max-w-sm w-[calc(100vw-2rem)] sm:w-auto no-print"
    >
      <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#0F172A] dark:bg-[#1B2436] text-white border border-white/10 shadow-xl text-xs sm:text-sm">
        {toast.tone === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
        ) : (
          <Info className="w-4 h-4 text-[#06B6D4] shrink-0" />
        )}
        <span className="font-medium leading-snug">{toast.message}</span>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="Fechar notificação"
          className="ml-auto p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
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
