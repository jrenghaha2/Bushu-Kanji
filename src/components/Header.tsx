import type { User } from 'firebase/auth';
import { BarChart3, Layers, LayoutGrid, ListChecks, LogIn, Moon, Shield, Sun } from 'lucide-react';
import type { ThemeMode, UserRole, ViewMode } from '../types/bushu';
import { isAdminRole } from '../utils/adminLogic';

interface HeaderProps {
  viewMode: ViewMode;
  onChangeView: (mode: ViewMode) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenProgressMenu: (triggerEl: HTMLElement | null) => void;
  knownCount: number;
  totalCount: number;
  user: User | null;
  userRole: UserRole;
  authReady: boolean;
  authBusy: boolean;
  onSignIn: () => void;
}

export function Header({
  viewMode,
  onChangeView,
  theme,
  onToggleTheme,
  onOpenProgressMenu,
  knownCount,
  totalCount,
  user,
  userRole,
  authReady,
  authBusy,
  onSignIn,
}: HeaderProps) {
  const userInitial = (user?.displayName || user?.email || 'U').slice(0, 1).toUpperCase();
  const canAccessAdmin = isAdminRole(userRole);

  return (
    <header className="sticky top-0 z-30 border-b border-[#DCE4E0]/90 bg-[#F3F6F4]/88 backdrop-blur-md transition-colors dark:border-[#222F2B]/90 dark:bg-[#0B100F]/88">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-1.5 px-2.5 sm:gap-3 sm:px-6">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex shrink-0 items-center gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#D94826]/30 bg-[#D94826] text-white shadow-xs sm:h-9 sm:w-9 dark:border-[#FB6D48]/35 dark:bg-[#E04F2E]"
            aria-hidden="true"
          >
            <span className="font-[var(--font-jp)] text-sm leading-none font-bold sm:text-base" lang="ja">
              部
            </span>
          </div>
          <div className="hidden items-baseline gap-2 md:flex">
            <span className="font-[var(--font-display)] text-lg font-bold tracking-tight whitespace-nowrap text-[#111A17] dark:text-[#EFF4F2]">
              Bushu Studio
            </span>
            <span
              className="hidden font-[var(--font-jp)] text-xs font-medium text-[#5A6C66] lg:inline dark:text-[#8EA19B]"
              lang="ja"
            >
              部首
            </span>
          </div>
        </div>

        {/* Zone 2: Center Navigation */}
        <nav
          aria-label="Navigasi tampilan"
          className="flex min-w-0 items-center gap-0.5 rounded-xl border border-[#DCE4E0] bg-white/80 p-0.5 sm:gap-1 sm:p-1 dark:border-[#24322E] dark:bg-[#141C1A]/90"
        >
          <button
            type="button"
            onClick={() => onChangeView('catalog')}
            aria-current={viewMode === 'catalog' ? 'page' : undefined}
            className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:text-sm ${
              viewMode === 'catalog'
                ? 'bg-[#0F766E] text-white shadow-xs dark:bg-[#14B8A6] dark:text-[#071513]'
                : 'text-[#4B5D57] hover:text-[#111A17] dark:text-[#9CB0A9] dark:hover:text-[#EFF4F2]'
            }`}
          >
            <LayoutGrid className="hidden h-3.5 w-3.5 sm:block sm:h-4 sm:w-4" aria-hidden="true" />
            <span>Daftar</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('flashcard')}
            aria-current={viewMode === 'flashcard' ? 'page' : undefined}
            className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:text-sm ${
              viewMode === 'flashcard'
                ? 'bg-[#0F766E] text-white shadow-xs dark:bg-[#14B8A6] dark:text-[#071513]'
                : 'text-[#4B5D57] hover:text-[#111A17] dark:text-[#9CB0A9] dark:hover:text-[#EFF4F2]'
            }`}
          >
            <Layers className="hidden h-3.5 w-3.5 sm:block sm:h-4 sm:w-4" aria-hidden="true" />
            <span>Flashcard</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('quiz')}
            aria-current={viewMode === 'quiz' ? 'page' : undefined}
            className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:text-sm ${
              viewMode === 'quiz'
                ? 'bg-[#0F766E] text-white shadow-xs dark:bg-[#14B8A6] dark:text-[#071513]'
                : 'text-[#4B5D57] hover:text-[#111A17] dark:text-[#9CB0A9] dark:hover:text-[#EFF4F2]'
            }`}
          >
            <ListChecks className="hidden h-3.5 w-3.5 sm:block sm:h-4 sm:w-4" aria-hidden="true" />
            <span>Kuis</span>
          </button>
          {canAccessAdmin && (
            <button
              type="button"
              onClick={() => onChangeView('admin')}
              aria-current={viewMode === 'admin' ? 'page' : undefined}
              aria-label="Panel Admin"
              title={userRole === 'superadmin' ? 'Panel Superadmin' : 'Panel Admin'}
              className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:text-sm ${
                viewMode === 'admin'
                  ? 'bg-[#D94826] text-white shadow-xs dark:bg-[#E04F2E] dark:text-white'
                  : 'text-[#B8381A] hover:bg-[#FDF1EE] hover:text-[#8E2A14] dark:text-[#FB6D48] dark:hover:bg-[#2C1612] dark:hover:text-[#FFB49F]'
              }`}
            >
              <Shield className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Admin</span>
            </button>
          )}
          <button
            type="button"
            onClick={(e) => onOpenProgressMenu(e.currentTarget)}
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-xs font-medium whitespace-nowrap text-[#4B5D57] transition-colors hover:bg-[#ECF2EF] hover:text-[#111A17] sm:gap-1.5 sm:px-2.5 sm:text-sm dark:text-[#9CB0A9] dark:hover:bg-[#1D2A26] dark:hover:text-[#EFF4F2]"
            aria-label="Buka menu progres belajar dan akun"
          >
            <BarChart3 className="h-3.5 w-3.5 text-[#0F766E] sm:h-4 sm:w-4 dark:text-[#2DD4BF]" aria-hidden="true" />
            <span className="hidden lg:inline">Progres</span>
            <span className="font-[var(--font-mono)] text-[11px] text-[#5A6C66] tabular-nums sm:text-xs dark:text-[#8EA19B]">
              {knownCount}/{totalCount}
            </span>
          </button>
        </nav>

        {/* Zone 3: Account Auth & Theme Actions */}
        <div className="flex shrink-0 items-center gap-1.5">
          {user ? (
            <button
              type="button"
              onClick={(e) => onOpenProgressMenu(e.currentTarget)}
              aria-label={`Akun ${user.displayName || user.email || 'pengguna'}`}
              title={`Masuk sebagai ${user.displayName || user.email}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#0F766E]/35 bg-white px-1.5 text-xs font-semibold text-[#111A17] transition-colors hover:border-[#0F766E] sm:h-9 sm:px-2.5 dark:border-[#2DD4BF]/35 dark:bg-[#141C1A] dark:text-[#EFF4F2] dark:hover:border-[#2DD4BF]"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-5 w-5 rounded-full object-cover sm:h-6 sm:w-6"
                />
              ) : (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0F766E] text-[11px] font-bold text-white sm:h-6 sm:w-6 dark:bg-[#2DD4BF] dark:text-[#071513]">
                  {userInitial}
                </span>
              )}
              <span className="hidden max-w-[92px] truncate sm:inline">
                {user.displayName?.split(' ')[0] || 'Akun'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!authReady || authBusy}
              onClick={onSignIn}
              aria-label="Masuk dengan Google untuk simpan progres"
              title="Masuk dengan Google"
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] px-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B5D56] disabled:opacity-60 sm:h-9 sm:px-3 sm:text-sm dark:bg-[#14B8A6] dark:text-[#071513] dark:hover:bg-[#2DD4BF]"
            >
              <LogIn className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{authBusy ? 'Masuk…' : 'Masuk'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            title={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#DCE4E0] bg-white text-[#2F403B] transition-colors hover:border-[#0F766E]/45 hover:text-[#0F766E] sm:h-9 sm:w-9 dark:border-[#24322E] dark:bg-[#141C1A] dark:text-[#C4D3CE] dark:hover:border-[#2DD4BF]/50 dark:hover:text-[#2DD4BF]"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
