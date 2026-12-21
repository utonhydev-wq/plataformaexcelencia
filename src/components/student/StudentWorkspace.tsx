import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Award,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  Gauge,
  Grid,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Target,
  TrendingUp,
  Video,
  X,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import type { StudentModuleId } from '../../types/academic';
import { getActiveLiveClass } from '../../utils/liveClassUtils';
import { useAnimatedPresence } from '../../utils/motionConfig';
import { BrandLogo } from '../common/BrandMark';
import { PwaInstallButton } from '../common/PwaInstall';
import { ThemeToggleButton } from '../common/ThemeToggle';
import { LiveClassBanner } from '../live/LiveClassBanner';
import { LiveClassesModule } from '../live/LiveClassesModule';
import {
  StudentAttendanceView,
  StudentDashboardView,
  StudentDifficultiesView,
  StudentEssaysView,
  StudentMasteryView,
  StudentPerformanceView,
  StudentQuestionsView,
  StudentReportView,
  StudentSubjectsView,
} from './StudentViewsPrimary';
import {
  StudentAchievementsView,
  StudentActivitiesView,
  StudentBulletinsView,
  StudentGoalsView,
  StudentHistoryView,
  StudentNoticesView,
  StudentPlanningView,
  StudentProductivityView,
  StudentReadingsView,
} from './StudentViewsSecondary';

interface StudentNavGroup {
  id: string;
  label: string;
  items: {
    id: StudentModuleId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
}

/**
 * 18 visões do Ambiente do Estudante agrupadas em 3 categorias limpas e colapsáveis.
 */
const STUDENT_NAV_GROUPS: StudentNavGroup[] = [
  {
    id: 'resumo',
    label: 'Resumo',
    items: [
      { id: 's_dashboard', label: 'Início', icon: LayoutDashboard },
      { id: 's_live_classes', label: 'Aulas', icon: Video },
      { id: 's_report', label: 'Meu relatório 2027', icon: FileBarChart2 },
      { id: 's_bulletins', label: 'Meus boletins', icon: FileSpreadsheet },
      { id: 's_notices', label: 'Meus avisos', icon: Bell },
      { id: 's_history', label: 'Histórico publicado', icon: Clock },
    ],
  },
  {
    id: 'desempenho',
    label: 'Desempenho',
    items: [
      { id: 's_performance', label: 'Meu desempenho', icon: TrendingUp },
      { id: 's_subjects', label: 'Minhas disciplinas', icon: BookOpen },
      { id: 's_essays', label: 'Minhas redações', icon: FileText },
      { id: 's_questions', label: 'Minhas questões', icon: HelpCircle },
      { id: 's_mastery', label: 'Mapa de domínio', icon: Grid },
      { id: 's_difficulties', label: 'Minhas dificuldades', icon: AlertCircle },
    ],
  },
  {
    id: 'rotina',
    label: 'Rotina',
    items: [
      { id: 's_attendance', label: 'Minha frequência', icon: CalendarCheck },
      { id: 's_goals', label: 'Minhas metas', icon: Target },
      { id: 's_planning', label: 'Meu planejamento', icon: Calendar },
      { id: 's_readings', label: 'Minhas leituras', icon: BookMarked },
      { id: 's_activities', label: 'Minhas atividades', icon: Activity },
      { id: 's_productivity', label: 'Minha produtividade', icon: Gauge },
      { id: 's_achievements', label: 'Minhas conquistas', icon: Award },
    ],
  },
];

function findStudentGroup(view: StudentModuleId): string {
  return STUDENT_NAV_GROUPS.find((g) => g.items.some((i) => i.id === view))?.id ?? 'resumo';
}

export function StudentWorkspace({
  studentId,
  isTeacherPreview = false,
  dark,
  onToggleTheme,
}: {
  studentId: string;
  isTeacherPreview?: boolean;
  dark: boolean;
  onToggleTheme: () => void;
}) {
  const { state, logout, setPreviewAsStudent } = usePortal();
  const [activeView, setActiveView] = useState<StudentModuleId>('s_dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileDrawer = useAnimatedPresence(mobileMenuOpen, 150);
  // Apenas o grupo ativo aberto por padrão
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    resumo: true,
  });

  const student = state.students.find((s) => s.id === studentId);
  const activeMeta = STUDENT_NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeView);

  if (!student) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-6 text-center bg-[#F8FAFC] dark:bg-[#090E1A]">
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-[#94A3B8]">
            Cadastro de estudante não localizado.
          </p>
          <button
            type="button"
            onClick={() => (isTeacherPreview ? setPreviewAsStudent(undefined) : void logout())}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241EA8] dark:bg-[#3B49DF] text-white text-xs font-semibold cursor-pointer"
          >
            Voltar
          </button>
        </div>
      </div>
    );
  }

  const unreadNotices = state.notices.filter(
    (n) =>
      n.isPublished &&
      (n.studentId === null || n.studentId === student.id) &&
      !n.readByStudentIds.includes(student.id)
  ).length;
  const hasActiveLiveClass = Boolean(getActiveLiveClass(state.liveClasses ?? []));

  const handleSelectView = (view: StudentModuleId) => {
    setActiveView(view);
    const grp = findStudentGroup(view);
    setOpenGroups((prev) => ({ ...prev, [grp]: true }));
    setMobileMenuOpen(false);
  };

  const toggleGroup = (id: string) =>
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));

  const renderNav = () => (
    <nav
      aria-label="Menu do estudante"
      className="flex-1 overflow-y-auto overflow-x-hidden sidebar-scroll px-3 py-4 space-y-3"
    >
      {STUDENT_NAV_GROUPS.map((group) => {
        const isOpen = Boolean(openGroups[group.id]);
        const hasActiveChild = group.items.some((i) => i.id === activeView);
        return (
          <div key={group.id} className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup(group.id)}
              aria-expanded={isOpen}
              className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg flex items-center justify-between text-xs font-semibold color-transition cursor-pointer ${
                hasActiveChild
                  ? 'text-[#0F172A] dark:text-[#F8FAFC]'
                  : 'text-slate-500 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              <span>{group.label}</span>
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 opacity-70" />
              )}
            </button>

            {isOpen && (
              <div className="space-y-0.5 pl-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectView(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full min-h-[44px] lg:min-h-[40px] px-3 py-2 rounded-xl text-[13px] font-medium flex items-center justify-between gap-2 ui-press cursor-pointer ${
                        active
                          ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white font-semibold shadow-xs'
                          : 'text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-[#1B2436]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 's_notices' && unreadNotices > 0 && (
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                            active ? 'text-white' : 'text-[#241EA8] dark:text-[#7C86FF]'
                          }`}
                        >
                          {unreadNotices}
                        </span>
                      )}
                      {item.id === 's_live_classes' && hasActiveLiveClass && (
                        <span
                          className={`w-2 h-2 rounded-full animate-pulse shrink-0 ${
                            active ? 'bg-white' : 'bg-emerald-500'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  const cleanStudentName = student.fullName.replace(' (Demo)', '');

  return (
    <div className="min-h-[100dvh] flex print:block bg-[#F8FAFC] dark:bg-[#090E1A] text-[#0F172A] dark:text-[#F8FAFC]">
      {/* Sidebar Desktop sticky */}
      <aside className="hidden lg:flex lg:flex-col w-[248px] shrink-0 sticky top-0 h-[100dvh] bg-white dark:bg-[#111827] border-r border-slate-200/80 dark:border-white/[0.08] no-print print:hidden">
        <div className="h-16 px-4 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center shrink-0">
          <BrandLogo size="sidebar" />
        </div>
        {renderNav()}
        <div className="p-4 border-t border-slate-200/80 dark:border-white/[0.08] text-xs shrink-0">
          <div className="font-mono text-[11px] font-bold text-[#241EA8] dark:text-[#7C86FF]">
            {student.studentCode}
          </div>
          <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate mt-0.5">
            {cleanStudentName}
          </div>
        </div>
      </aside>

      {/* Drawer Mobile / Tablet (< 1024px) */}
      {mobileDrawer.shouldRender && (
        <div
          className={`fixed inset-0 z-40 lg:hidden flex opacity-100 no-print ${
            mobileMenuOpen ? '' : 'pointer-events-none'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Menu do estudante"
        >
          <div
            data-state={mobileDrawer.state}
            className={`absolute inset-0 bg-slate-950/75 backdrop-fade ${
              mobileDrawer.state === 'open' ? 'opacity-100' : 'opacity-0'
            }`}
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            data-state={mobileDrawer.state}
            className="relative w-[272px] max-w-[85vw] bg-white dark:bg-[#111827] border-r border-slate-200/80 dark:border-white/[0.08] flex flex-col h-[100dvh] pt-[env(safe-area-inset-top)] shadow-2xl z-10 sidebar-drawer-panel"
          >
            <div className="h-16 px-4 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
              <BrandLogo size="sidebar" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="min-h-[44px] min-w-[44px] -mr-1 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1B2436] ui-press cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNav()}
            <div className="p-4 border-t border-slate-200/80 dark:border-white/[0.08] text-xs pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="font-mono text-[11px] font-bold text-[#241EA8] dark:text-[#7C86FF]">
                {student.studentCode}
              </div>
              <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                {cleanStudentName}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Área Principal */}
      <div className="flex-1 flex flex-col min-w-0 z-0">
        {isTeacherPreview && (
          <div className="bg-[#241EA8] dark:bg-[#3B49DF] text-white px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
            <span>
              Pré-visualização como aluno: <strong>{cleanStudentName}</strong> ({student.studentCode})
            </span>
            <button
              type="button"
              onClick={() => setPreviewAsStudent(undefined)}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white text-[#241EA8] font-semibold inline-flex items-center gap-1.5 ui-interactive cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar ao Painel do Professor
            </button>
          </div>
        )}

        <header className="sticky top-0 z-30 min-h-16 pt-[env(safe-area-inset-top)] bg-white/95 dark:bg-[#090E1A]/95 border-b border-slate-200/80 dark:border-white/[0.08] px-4 sm:px-5 lg:px-6 xl:px-8 flex items-center justify-between gap-3 no-print print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu do aluno"
              className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 ui-press cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                {activeMeta?.label ?? 'Início'}
              </h1>
              <div className="text-[11px] font-mono text-slate-500 dark:text-[#94A3B8] truncate hidden sm:block">
                {student.studentCode} · {cleanStudentName}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PwaInstallButton />
            <ThemeToggleButton dark={dark} onToggle={onToggleTheme} />
            {!isTeacherPreview && (
              <button
                type="button"
                onClick={() => void logout()}
                aria-label="Sair do portal"
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-[#1B2436] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 ui-press cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-5 lg:px-6 xl:px-8 py-5 xl:py-6 min-w-0 pb-[max(2rem,env(safe-area-inset-bottom))] print:max-w-none print:p-0 print:m-0">
          <LiveClassBanner mode="student" student={student} />
          <div key={activeView} className="view-enter min-w-0">
          {activeView === 's_dashboard' && (
            <StudentDashboardView student={student} onNavigate={handleSelectView} />
          )}
          {activeView === 's_live_classes' && (
            <LiveClassesModule mode="student" student={student} />
          )}
          {activeView === 's_report' && <StudentReportView student={student} />}
          {activeView === 's_performance' && <StudentPerformanceView student={student} />}
          {activeView === 's_subjects' && <StudentSubjectsView student={student} />}
          {activeView === 's_mastery' && <StudentMasteryView student={student} />}
          {activeView === 's_difficulties' && <StudentDifficultiesView student={student} />}
          {activeView === 's_essays' && <StudentEssaysView student={student} />}
          {activeView === 's_questions' && <StudentQuestionsView student={student} />}
          {activeView === 's_attendance' && <StudentAttendanceView student={student} />}
          {activeView === 's_readings' && <StudentReadingsView student={student} />}
          {activeView === 's_activities' && <StudentActivitiesView student={student} />}
          {activeView === 's_planning' && <StudentPlanningView student={student} />}
          {activeView === 's_goals' && <StudentGoalsView student={student} />}
          {activeView === 's_productivity' && <StudentProductivityView student={student} />}
          {activeView === 's_achievements' && <StudentAchievementsView student={student} />}
          {activeView === 's_bulletins' && <StudentBulletinsView student={student} />}
          {activeView === 's_notices' && <StudentNoticesView student={student} />}
          {activeView === 's_history' && (
            <StudentHistoryView student={student} isPreview={isTeacherPreview} />
          )}
          </div>
        </main>
      </div>
    </div>
  );
}
