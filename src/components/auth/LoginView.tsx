import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, X } from 'lucide-react';
import { DEMO_ADMIN_CREDENTIALS } from '../../data/demoSeed';
import { usePortal } from '../../services/dataStore';
import { getModalExitDurationMs, useAnimatedPresence } from '../../utils/motionConfig';
import { BrandLogo } from '../common/BrandMark';
import { PwaInstallButton } from '../common/PwaInstall';
import { ThemeToggleButton } from '../common/ThemeToggle';

const PORTAL_STEPS = [
  {
    num: '01',
    title: 'Relatório Mensal',
    description: 'Visão consolidada do desempenho acadêmico a cada ciclo de estudos.',
  },
  {
    num: '02',
    title: 'Redação ENEM C1–C5',
    description: 'Notas por competência, diagnóstico detalhado e registro das folhas corrigidas.',
  },
  {
    num: '03',
    title: 'Frequência e Presença',
    description: 'Diário de aulas transparente com controle de ausências e reposição.',
  },
  {
    num: '04',
    title: 'Metas e Evolução',
    description: 'Acompanhamento individualizado do planejamento e conquistas do ano.',
  },
];

export function LoginView({
  dark,
  onToggleTheme,
}: {
  dark: boolean;
  onToggleTheme: () => void;
}) {
  const { isDemoMode, loginUnified, state } = usePortal();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [testAccountsOpen, setTestAccountsOpen] = useState(false);
  const isTestModalOpen = testAccountsOpen && isDemoMode;
  const testModal = useAnimatedPresence(isTestModalOpen, getModalExitDurationMs);
  const testModalState = isTestModalOpen ? (testModal.isEntering ? 'open' : 'entering') : 'closing';

  useEffect(() => {
    if (!testAccountsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTestAccountsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [testAccountsOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const trimmed = identifier.trim();
      const normalized = trimmed.includes('@') ? trimmed.toLowerCase() : trimmed;
      const res = await loginUnified(normalized, password);
      if (!res.ok) {
        setError(res.error ?? 'Não foi possível validar o acesso.');
      }
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (id: string, pass: string) => {
    setIdentifier(id);
    setPassword(pass);
    setError(null);
    setTestAccountsOpen(false);
    setLoading(true);
    try {
      const res = await loginUnified(id, pass);
      if (!res.ok) {
        setError(res.error ?? 'Não foi possível validar o acesso.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F8FAFC] dark:bg-[#090E1A] text-[#0F172A] dark:text-[#F8FAFC]">
      {/* Header superior limpo (em fluxo flex normal — nunca sobrepõe a manchete) */}
      <header className="w-full pt-[env(safe-area-inset-top)] border-b border-slate-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-[#090E1A]/95 shrink-0 z-30">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2.5 sm:gap-3">
          <BrandLogo size="header" />
          <div className="flex items-center gap-2 shrink-0">
            <PwaInstallButton />
            <ThemeToggleButton dark={dark} onToggle={onToggleTheme} />
          </div>
        </div>
      </header>

      {/* Conteúdo Split-Screen equilibrado */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-48 sm:py-12 lg:py-16 flex items-start sm:items-center z-0">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-16 items-center view-enter">
          {/* Coluna Esquerda (Desktop): Manchete editorial + 4 passos numerados */}
          <section className="hidden lg:flex lg:col-span-6 flex-col justify-center space-y-10 pr-4">
            <div className="space-y-4">
              <h1 className="text-4xl xl:text-[44px] font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] leading-[1.12] text-balance">
                Acompanhe cada passo da sua evolução acadêmica com{' '}
                <span className="text-[#241EA8] dark:text-[#5B68F6]">clareza.</span>
              </h1>
              <p className="text-base text-[#475569] dark:text-[#94A3B8] max-w-lg leading-relaxed">
                Desempenho, redações, frequência e metas reunidos em um só lugar, sob orientação do
                Prof. Felipe Henry.
              </p>
            </div>

            {/* Lista vertical limpa com 4 passos numerados conectados por linha fina */}
            <ol className="relative space-y-7 pl-12">
              <div
                aria-hidden="true"
                className="absolute left-[15px] top-3 bottom-3 w-px bg-slate-200 dark:bg-white/[0.1]"
              />
              {PORTAL_STEPS.map((step) => (
                <li key={step.num} className="relative">
                  <span className="absolute -left-12 top-0.5 w-8 h-8 rounded-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.12] flex items-center justify-center font-mono text-xs font-semibold tabular-nums text-[#241EA8] dark:text-[#7C86FF]">
                    {step.num}
                  </span>
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {step.title}
                    </h2>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* Coluna Direita: Card de Login Único e Unificado */}
          <section className="lg:col-span-6 flex flex-col items-center lg:items-end justify-center w-full">
            {/* Cabeçalho compacto no Mobile (< 1024px) */}
            <div className="lg:hidden text-center max-w-sm mb-4 space-y-1">
              <h1 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] leading-tight text-balance">
                Sua evolução acadêmica com{' '}
                <span className="text-[#241EA8] dark:text-[#5B68F6]">clareza.</span>
              </h1>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Portal de Desempenho Acadêmico · Prof. Felipe Henry
              </p>
            </div>

            <div className="w-full max-w-[440px] bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-5 sm:p-8 shadow-[0_1px_3px_rgba(15,23,42,0.05),0_12px_32px_-12px_rgba(15,23,42,0.08)] dark:shadow-none">
              <div className="mb-5 sm:mb-7 space-y-4 sm:space-y-5 text-center">
                <div className="flex justify-center">
                  <BrandLogo size="card" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                    Acessar Portal
                  </h2>
                  <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                    Entre com o e-mail ou código e a senha fornecidos pelo Prof. Felipe Henry.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="block text-xs font-semibold text-[#0F172A] dark:text-slate-200 mb-1.5"
                  >
                    E-mail ou Código de Acesso
                  </label>
                  <input
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="seu.email@exemplo.com ou PE-2027-0001"
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500 color-transition"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-[#0F172A] dark:text-slate-200 mb-1.5"
                  >
                    Senha
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Digite sua senha"
                      className="w-full min-h-[46px] pl-3.5 pr-12 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1B2436] text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500 color-transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] mt-2 px-4 py-2.5 rounded-xl bg-[#241EA8] hover:bg-[#19147A] dark:bg-[#3B49DF] dark:hover:bg-[#4F5CEB] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 ui-interactive cursor-pointer disabled:opacity-60 shadow-xs"
                >
                  <span>{loading ? 'Entrando...' : 'Entrar no Portal'}</span>
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>
            </div>
          </section>
        </div>
      </main>

      {/* Rodapé discreto */}
      <footer className="w-full border-t border-slate-200/70 dark:border-white/[0.06] shrink-0">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-xs text-slate-500 dark:text-[#94A3B8] flex flex-wrap items-center justify-between gap-3">
          <span>Plataforma Excelência · Prof. Felipe Henry</span>
          {isDemoMode && (
            <button
              type="button"
              onClick={() => setTestAccountsOpen(true)}
              className="text-slate-500 dark:text-[#94A3B8] hover:text-[#241EA8] dark:hover:text-[#7C86FF] underline-offset-4 hover:underline cursor-pointer min-h-[44px] inline-flex items-center"
            >
              Contas de teste
            </button>
          )}
        </div>
      </footer>

      {/* Modal leve de Contas de Teste (somente ao clicar no link discreto do rodapé) */}
      {testModal.shouldRender && (
        <div
          className={`fixed inset-0 z-[60] flex items-center justify-center p-4 ${
            isTestModalOpen ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Contas de teste"
        >
          <div
            data-state={testModalState}
            className={`fixed inset-0 bg-slate-950/75 backdrop-fade ${
              isTestModalOpen ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
            onClick={() => setTestAccountsOpen(false)}
            aria-hidden="true"
          />
          <div
            data-state={testModalState}
            className={`relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden overscroll-contain modal-scroll rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] p-6 shadow-2xl space-y-4 modal-sheet-panel ${
              isTestModalOpen ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  Contas de teste
                </h3>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                  Selecione um acesso para entrar diretamente ou utilize as credenciais no login.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTestAccountsOpen(false)}
                aria-label="Fechar modal de contas de teste"
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] ui-press cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() =>
                  void quickLogin(DEMO_ADMIN_CREDENTIALS.email, DEMO_ADMIN_CREDENTIALS.password)
                }
                className="w-full text-left p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] hover:border-[#241EA8] dark:hover:border-[#3B49DF] bg-slate-50/70 dark:bg-[#1B2436]/60 ui-card-interactive cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    Prof. Felipe Henry
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-[#94A3B8] truncate">
                    {DEMO_ADMIN_CREDENTIALS.email} · {DEMO_ADMIN_CREDENTIALS.password}
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#241EA8] dark:text-[#7C86FF] shrink-0">
                  Entrar
                </span>
              </button>

              {state.students.slice(0, 3).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => void quickLogin(st.studentCode, st.demoPassword ?? '')}
                  className="w-full text-left p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] hover:border-[#241EA8] dark:hover:border-[#3B49DF] bg-white dark:bg-[#1B2436]/30 ui-card-interactive cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {st.fullName.replace(' (Demo)', '')}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-[#94A3B8] truncate">
                      {st.studentCode} · {st.demoPassword}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#241EA8] dark:text-[#7C86FF] shrink-0">
                    Entrar
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
