import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Award,
  Bell,
  BookMarked,
  BookOpen,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  Gauge,
  Grid,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Target,
  TrendingUp,
  Users,
  Video,
  X,
} from 'lucide-react';
import { usePortal } from '../../services/dataStore';
import type { AdminModuleId } from '../../types/academic';
import { getActiveLiveClass } from '../../utils/liveClassUtils';
import { useAnimatedPresence } from '../../utils/motionConfig';
import { CustomSelect } from '../CustomSelect';
import { BrandLogo } from '../common/BrandMark';
import { PwaInstallButton } from '../common/PwaInstall';
import { ThemeToggleButton } from '../common/ThemeToggle';
import { LiveClassBanner } from '../live/LiveClassBanner';
import { LiveClassesModule } from '../live/LiveClassesModule';
import { StartLiveClassModal } from '../live/LiveClassModals';
import { AdminOverviewModule } from './AdminOverviewModule';
import { IndividualReportsModule, StudentsModule } from './StudentsModule';
import { AssessmentsModule, CurriculumModule } from './CurriculumAssessmentsModule';
import { EssaysModule } from './EssaysModule';
import { AttendanceModule, QuestionsModule } from './QuestionsAttendanceModule';
import {
  ActivitiesModule,
  BehaviorModule,
  CommentsModule,
  ReadingsModule,
} from './ReadingsActivitiesBehaviorModule';
import {
  DifficultyMapModule,
  GoalsPlanningModule,
  MasteryMapModule,
  ProductivityModule,
} from './MasteryDifficultyProductivityModule';
import {
  AchievementsModule,
  BulletinsModule,
  EvolutionModule,
  NoticesModule,
} from './EvolutionBulletinsModule';
import {
  AlertsModule,
  AuditDiaryModule,
  ExportsModule,
  SettingsModule,
} from './AlertsExportsSettingsAuditModule';

interface NavGroup {
  id: string;
  label: string;
  items: { id: AdminModuleId; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

/**
 * 24 módulos administrativos agrupados em 4 seções enxutas e colapsáveis.
 */
const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    id: 'principal',
    label: 'Principal',
    items: [
      { id: 'overview', label: 'Visão geral', icon: LayoutDashboard },
      { id: 'students', label: 'Gestão de alunos', icon: Users },
      { id: 'individual_reports', label: 'Relatórios individuais', icon: FileBarChart2 },
      { id: 'alerts', label: 'Alertas pedagógicos', icon: AlertTriangle },
    ],
  },
  {
    id: 'academico',
    label: 'Acadêmico',
    items: [
      { id: 'live_classes', label: 'Aulas', icon: Video },
      { id: 'subjects', label: 'Disciplinas e conteúdos', icon: BookOpen },
      { id: 'assessments', label: 'Avaliações e notas', icon: ClipboardCheck },
      { id: 'essays', label: 'Redações (ENEM)', icon: FileText },
      { id: 'questions', label: 'Questões', icon: HelpCircle },
      { id: 'attendance', label: 'Frequência e diário', icon: CalendarCheck },
      { id: 'readings', label: 'Leituras', icon: BookMarked },
      { id: 'activities', label: 'Atividades', icon: Activity },
    ],
  },
  {
    id: 'acompanhamento',
    label: 'Acompanhamento',
    items: [
      { id: 'mastery_map', label: 'Mapa de domínio', icon: Grid },
      { id: 'difficulty_map', label: 'Mapa de dificuldades', icon: AlertCircle },
      { id: 'productivity', label: 'Produtividade', icon: Gauge },
      { id: 'goals_planning', label: 'Metas e planejamento', icon: Target },
      { id: 'evolution', label: 'Evolução comparativa', icon: TrendingUp },
      { id: 'behavior', label: 'Comportamento', icon: ShieldAlert },
      { id: 'comments', label: 'Comentários', icon: MessageSquare },
    ],
  },
  {
    id: 'sistema',
    label: 'Sistema',
    items: [
      { id: 'bulletins', label: 'Boletins acadêmicos', icon: FileSpreadsheet },
      { id: 'achievements', label: 'Conquistas', icon: Award },
      { id: 'notices', label: 'Avisos', icon: Bell },
      { id: 'exports', label: 'Exportações', icon: Download },
      { id: 'settings', label: 'Configurações', icon: Settings },
      { id: 'audit_diary', label: 'Segurança e auditoria', icon: ShieldCheck },
    ],
  },
];

function findGroupForModule(mod: AdminModuleId): string {
  return ADMIN_NAV_GROUPS.find((g) => g.items.some((i) => i.id === mod))?.id ?? 'principal';
}

export function AdminWorkspace({
  dark,
  onToggleTheme,
}: {
  dark: boolean;
  onToggleTheme: () => void;
}) {
  const { state, session, logout, setPreviewAsStudent, allAlerts } = usePortal();
  const [activeModule, setActiveModule] = useState<AdminModuleId>('overview');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [startLiveModalOpen, setStartLiveModalOpen] = useState(false);
  const mobileDrawer = useAnimatedPresence(mobileMenuOpen, 150);
  // Apenas o grupo ativo fica aberto por padrão
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    principal: true,
  });

  const activeNavMeta = ADMIN_NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeModule);
  const openAlertsCount = allAlerts.filter((a) => a.status === 'Pendente').length;
  const hasActiveLiveClass = Boolean(getActiveLiveClass(state.liveClasses ?? []));

  const toggleGroup = (id: string) =>
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));

  const handleSelectModule = (id: AdminModuleId) => {
    setActiveModule(id);
    const grp = findGroupForModule(id);
    setOpenGroups((prev) => ({ ...prev, [grp]: true }));
    setMobileMenuOpen(false);
  };

  const renderSidebarNav = () => (
    <nav
      aria-label="Menu administrativo"
      className="flex-1 overflow-y-auto overflow-x-hidden sidebar-scroll px-3 py-4 space-y-3"
    >
      {ADMIN_NAV_GROUPS.map((group) => {
        const isOpen = Boolean(openGroups[group.id]);
        const hasActiveChild = group.items.some((i) => i.id === activeModule);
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
                  const isActive = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectModule(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full min-h-[44px] lg:min-h-[40px] px-3 py-2 rounded-xl text-[13px] font-medium flex items-center justify-between gap-2 ui-press cursor-pointer ${
                        isActive
                          ? 'bg-[#241EA8] dark:bg-[#3B49DF] text-white font-semibold shadow-xs'
                          : 'text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-[#1B2436]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'alerts' && openAlertsCount > 0 && (
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                            isActive ? 'text-white' : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {openAlertsCount}
                        </span>
                      )}
                      {item.id === 'live_classes' && hasActiveLiveClass && (
                        <span
                          className={`w-2 h-2 rounded-full animate-pulse shrink-0 ${
                            isActive ? 'bg-white' : 'bg-emerald-500'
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

  return (
    <div className="min-h-[100dvh] flex print:block bg-[#F8FAFC] dark:bg-[#090E1A] text-[#0F172A] dark:text-[#F8FAFC]">
      {/* Sidebar Desktop sticky (sem dupla barra de rolagem) */}
      <aside className="hidden lg:flex lg:flex-col w-[248px] shrink-0 sticky top-0 h-[100dvh] bg-white dark:bg-[#111827] border-r border-slate-200/80 dark:border-white/[0.08] no-print print:hidden">
        <div className="h-16 px-4 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center shrink-0">
          <BrandLogo size="sidebar" />
        </div>
        {renderSidebarNav()}
        <div className="p-4 border-t border-slate-200/80 dark:border-white/[0.08] text-xs shrink-0">
          <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
            {session?.displayName ?? 'Prof. Felipe Henry'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
            Administrador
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
          aria-label="Menu de navegação"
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
            {renderSidebarNav()}
            <div className="p-4 border-t border-slate-200/80 dark:border-white/[0.08] text-xs pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                {session?.displayName ?? 'Prof. Felipe Henry'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Administrador</div>
            </div>
          </aside>
        </div>
      )}

      {/* Área Principal rolando naturalmente com a janela */}
      <div className="flex-1 flex flex-col min-w-0 z-0">
        <header className="sticky top-0 z-30 min-h-16 pt-[env(safe-area-inset-top)] bg-white/95 dark:bg-[#090E1A]/95 border-b border-slate-200/80 dark:border-white/[0.08] px-4 sm:px-5 lg:px-6 xl:px-8 flex items-center justify-between gap-3 no-print print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu lateral"
              className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 ui-press cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                {activeNavMeta?.label ?? 'Visão geral'}
              </h1>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate hidden sm:block">
                Plataforma Excelência · Prof. Felipe Henry
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {activeModule !== 'overview' && (
              <div className="hidden sm:block max-w-[220px] sm:max-w-[260px] min-w-[180px]">
                <CustomSelect
                  aria-label="Filtrar por aluno"
                  value={selectedStudentId}
                  onChange={setSelectedStudentId}
                  menuMinWidth={240}
                  options={[
                    { value: 'all', label: 'Todos os alunos' },
                    ...state.students.map((s) => ({
                      value: s.id,
                      label: s.fullName.replace(/\s*\(Demo\)\s*/i, '').trim(),
                    })),
                  ]}
                  className="w-full max-w-[220px] sm:max-w-[260px] !bg-white dark:!bg-[#111827] hover:!bg-slate-50 dark:hover:!bg-[#1B2436] !border-slate-200 dark:!border-white/[0.08] !text-xs font-medium"
                />
              </div>
            )}
            <PwaInstallButton />
            <ThemeToggleButton dark={dark} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Encerrar sessão"
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-[#1B2436] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 ui-press cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-5 lg:px-6 xl:px-8 py-5 xl:py-6 min-w-0 pb-[max(2rem,env(safe-area-inset-bottom))] print:max-w-none print:p-0 print:m-0">
          <LiveClassBanner mode="admin" />
          <div key={activeModule} className="view-enter min-w-0">
          {activeModule === 'overview' && (
            <AdminOverviewModule
              selectedStudentId={selectedStudentId}
              onSelectStudent={setSelectedStudentId}
              onNavigate={handleSelectModule}
              onPreviewStudent={(sid) => setPreviewAsStudent(sid)}
              onOpenStartLiveClass={() => setStartLiveModalOpen(true)}
            />
          )}
          {activeModule === 'students' && (
            <StudentsModule onPreviewStudent={(sid) => setPreviewAsStudent(sid)} />
          )}
          {activeModule === 'individual_reports' && (
            <IndividualReportsModule
              selectedStudentId={selectedStudentId}
              onSelectStudent={setSelectedStudentId}
            />
          )}
          {activeModule === 'live_classes' && (
            <LiveClassesModule
              mode="admin"
              onOpenStartModal={() => setStartLiveModalOpen(true)}
            />
          )}
          {activeModule === 'subjects' && <CurriculumModule />}
          {activeModule === 'assessments' && (
            <AssessmentsModule selectedStudentId={selectedStudentId} />
          )}
          {activeModule === 'essays' && <EssaysModule selectedStudentId={selectedStudentId} />}
          {activeModule === 'questions' && <QuestionsModule selectedStudentId={selectedStudentId} />}
          {activeModule === 'attendance' && (
            <AttendanceModule selectedStudentId={selectedStudentId} />
          )}
          {activeModule === 'readings' && <ReadingsModule selectedStudentId={selectedStudentId} />}
          {activeModule === 'activities' && (
            <ActivitiesModule selectedStudentId={selectedStudentId} />
          )}
          {activeModule === 'behavior' && <BehaviorModule selectedStudentId={selectedStudentId} />}
          {activeModule === 'comments' && <CommentsModule selectedStudentId={selectedStudentId} />}
          {activeModule === 'mastery_map' && (
            <MasteryMapModule selectedStudentId={selectedStudentId} />
          )}
          {activeModule === 'difficulty_map' && (
            <DifficultyMapModule selectedStudentId={selectedStudentId} />
          )}
          {activeModule === 'productivity' && (
            <ProductivityModule selectedStudentId={selectedStudentId} />
          )}
          {activeModule === 'goals_planning' && (
            <GoalsPlanningModule selectedStudentId={selectedStudentId} />
          )}
          {activeModule === 'evolution' && <EvolutionModule selectedStudentId={selectedStudentId} />}
          {activeModule === 'bulletins' && <BulletinsModule selectedStudentId={selectedStudentId} />}
          {activeModule === 'achievements' && (
            <AchievementsModule selectedStudentId={selectedStudentId} />
          )}
          {activeModule === 'notices' && <NoticesModule selectedStudentId={selectedStudentId} />}
          {activeModule === 'alerts' && <AlertsModule selectedStudentId={selectedStudentId} />}
          {activeModule === 'exports' && <ExportsModule selectedStudentId={selectedStudentId} />}
          {activeModule === 'settings' && <SettingsModule />}
          {activeModule === 'audit_diary' && <AuditDiaryModule />}
          </div>
        </main>
      </div>
      <StartLiveClassModal
        open={startLiveModalOpen}
        onClose={() => setStartLiveModalOpen(false)}
      />
    </div>
  );
}
