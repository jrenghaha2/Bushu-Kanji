import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowUp, Cloud, LogIn, LogOut, RotateCcw, Shield, Trash2, X } from 'lucide-react';
import { TIER_OPTIONS } from '../data/bushuData';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { BushuItem, UserRole } from '../types/bushu';
import { isAdminRole, ROLE_LABELS } from '../utils/adminLogic';
import { computeProgress } from '../utils/bushuLogic';

interface ProgressMenuModalProps {
  isOpen: boolean;
  items: readonly BushuItem[];
  knownSet: ReadonlySet<string>;
  savedScrollY: number;
  user: User | null;
  userRole: UserRole;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  isSyncingCloud: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onClose: () => void;
  onOpenAdmin: () => void;
  onClearKnown: () => void;
  onScrollToTop: () => void;
}

export function ProgressMenuModal({
  isOpen,
  items,
  knownSet,
  savedScrollY,
  user,
  userRole,
  authReady,
  authBusy,
  authError,
  isSyncingCloud,
  onSignIn,
  onSignOut,
  onClose,
  onOpenAdmin,
  onClearKnown,
  onScrollToTop,
}: ProgressMenuModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useFocusTrap(dialogRef, isOpen);

  useEffect(() => {
    if (!isOpen) {
      setConfirmReset(false);
      return;
    }
    closeRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const overall = computeProgress(items.length, knownSet.size);
  const tierBreakdown = TIER_OPTIONS.filter((t) => t.key !== 'ALL').map((tier) => {
    const tierItems = items.filter((it) => it.tierKey === tier.key);
    const tierKnown = tierItems.filter((it) => knownSet.has(it.id)).length;
    return {
      key: tier.key,
      label: tier.label,
      ...computeProgress(tierItems.length, tierKnown),
    };
  });

  const userInitial = (user?.displayName || user?.email || 'U').slice(0, 1).toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B100F]/60 p-0 sm:items-center sm:p-4 dark:bg-black/78"
      role="dialog"
      aria-modal="true"
      aria-labelledby="progress-menu-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#DCE4E0] bg-white shadow-2xl sm:rounded-3xl dark:border-[#24332E] dark:bg-[#121A18]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E6ECE9] px-5 py-4 sm:px-6 dark:border-[#1E2B27]">
          <h2
            id="progress-menu-title"
            className="font-[var(--font-display)] text-lg font-bold text-[#111A17] dark:text-[#EFF4F2]"
          >
            Progres & Akun Cloud
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup menu progres"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCE4E0] bg-[#F6F9F7] text-[#3B4C47] transition-colors hover:text-[#111A17] dark:border-[#263531] dark:bg-[#192320] dark:text-[#B2C2BD] dark:hover:text-[#EFF4F2]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          {/* Cloud Account Card */}
          <div className="rounded-2xl border border-[#DCE4E0] bg-[#F6F9F7] p-4 dark:border-[#24332E] dark:bg-[#17211E]">
            {user ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 shrink-0 rounded-full border border-[#DCE4E0] object-cover dark:border-[#2A3B36]"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0F766E] text-sm font-bold text-white dark:bg-[#2DD4BF] dark:text-[#071513]">
                      {userInitial}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="truncate text-sm font-bold text-[#111A17] dark:text-[#EFF4F2]">
                        {user.displayName || 'Pengguna Google'}
                      </span>
                      {isAdminRole(userRole) && (
                        <span
                          className={`shrink-0 text-[11px] font-bold ${
                            userRole === 'superadmin'
                              ? 'text-[#D94826] dark:text-[#FB6D48]'
                              : 'text-[#0F766E] dark:text-[#2DD4BF]'
                          }`}
                        >
                          · {ROLE_LABELS[userRole]}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-[#5A6D67] dark:text-[#8FA39D]">
                      {user.email}
                    </div>
                    <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E] dark:text-[#2DD4BF]">
                      <Cloud className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {isSyncingCloud ? 'Menyinkronkan ke cloud…' : 'Hafalan tersinkron ke cloud'}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={onSignOut}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-semibold text-[#3C4F49] transition-colors hover:border-[#D94826]/50 hover:text-[#B8381A] disabled:opacity-50 dark:border-[#2A3A35] dark:bg-[#111917] dark:text-[#C0CFC9] dark:hover:border-[#FB6D48]/50 dark:hover:text-[#FF8C6E]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Keluar</span>
                </button>
              </div>
            ) : (
              <div>
                <div className="flex items-start gap-2.5">
                  <Cloud
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E] dark:text-[#2DD4BF]"
                    aria-hidden="true"
                  />
                  <div>
                    <div className="text-sm font-bold text-[#111A17] dark:text-[#EFF4F2]">
                      Simpan Hafalan ke Cloud
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#52655F] dark:text-[#96AAA4]">
                      Masuk dengan akun Google agar progres hafalanmu tersimpan otomatis dan bisa
                      dilanjutkan di perangkat lain.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!authReady || authBusy}
                  onClick={onSignIn}
                  className="mt-3.5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56] disabled:opacity-60 dark:bg-[#14B8A6] dark:text-[#071513] dark:hover:bg-[#2DD4BF]"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>{authBusy ? 'Menghubungkan…' : 'Masuk dengan Google'}</span>
                </button>
              </div>
            )}

            {authError && (
              <p className="mt-2.5 text-xs font-medium text-[#B8381A] dark:text-[#FF8C6E]">
                {authError}
              </p>
            )}
          </div>

          {/* Overall Mastery */}
          <div className="mt-4 rounded-2xl border border-[#DCE4E0] bg-white p-4 dark:border-[#24332E] dark:bg-[#141C1A]">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold text-[#3C4F49] dark:text-[#9EB1AB]">
                Total Hafalan
              </span>
              <span className="font-[var(--font-mono)] text-xl font-bold text-[#0F766E] tabular-nums dark:text-[#2DD4BF]">
                {overall.percent}%
              </span>
            </div>
            <div className="mt-1 font-[var(--font-mono)] text-xs text-[#647771] tabular-nums dark:text-[#849993]">
              {overall.known} dari {overall.total} bushu ditandai sudah hafal
            </div>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#E1E9E5] dark:bg-[#23322E]">
              <div
                className="h-full rounded-full bg-[#0F766E] transition-all duration-300 dark:bg-[#2DD4BF]"
                style={{ width: `${overall.percent}%` }}
              />
            </div>
          </div>

          {/* Tier Breakdown */}
          <div className="mt-5 space-y-3">
            <h3 className="text-xs font-bold tracking-wider text-[#5A6D67] uppercase dark:text-[#899E98]">
              Rincian Per Tingkat Frekuensi
            </h3>
            {tierBreakdown.map((row) => (
              <div key={row.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1E2C28] dark:text-[#DCE6E3]">
                    {row.label}
                  </span>
                  <span className="font-[var(--font-mono)] text-[#5F726C] tabular-nums dark:text-[#899E98]">
                    {row.known}/{row.total} ({row.percent}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E6ECE9] dark:bg-[#1F2C28]">
                  <div
                    className="h-full rounded-full bg-[#0F766E] transition-all duration-300 dark:bg-[#2DD4BF]"
                    style={{ width: `${row.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Quick Actions */}
          <div className="mt-6 space-y-2.5 border-t border-[#E6ECE9] pt-5 dark:border-[#1E2B27]">
            {isAdminRole(userRole) && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="flex w-full items-center justify-between rounded-xl border border-[#D94826]/35 bg-[#FDF6F4] px-4 py-2.5 text-sm font-semibold text-[#B8381A] transition-colors hover:bg-[#FCEBE7] dark:border-[#FB6D48]/35 dark:bg-[#231411] dark:text-[#FF8C6E] dark:hover:bg-[#2F1A15]"
              >
                <span className="inline-flex items-center gap-2">
                  <Shield className="h-4 w-4" aria-hidden="true" />
                  <span>Buka Panel Admin</span>
                </span>
                <span className="text-xs font-bold opacity-85">{ROLE_LABELS[userRole]}</span>
              </button>
            )}

            {savedScrollY > 120 && (
              <button
                type="button"
                onClick={onScrollToTop}
                className="flex w-full items-center justify-between rounded-xl border border-[#DCE4E0] bg-white px-4 py-2.5 text-sm font-semibold text-[#23322D] transition-colors hover:border-[#0F766E]/50 hover:text-[#0F766E] dark:border-[#263531] dark:bg-[#17211E] dark:text-[#DCE6E3] dark:hover:border-[#2DD4BF]/50 dark:hover:text-[#2DD4BF]"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  Kembali ke baris paling atas
                </span>
                <span className="font-[var(--font-mono)] text-xs text-[#6B7E78] tabular-nums">
                  {savedScrollY}px
                </span>
              </button>
            )}

            {knownSet.size > 0 && !confirmReset && (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex w-full items-center gap-2 rounded-xl border border-[#F1D4CD] bg-[#FDF6F4] px-4 py-2.5 text-sm font-semibold text-[#B8381A] transition-colors hover:bg-[#FCEBE7] dark:border-[#4A251D] dark:bg-[#231411] dark:text-[#FF8C6E] dark:hover:bg-[#2F1A15]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Reset semua progres hafal</span>
              </button>
            )}

            {confirmReset && (
              <div className="rounded-xl border border-[#D94826]/40 bg-[#FDF6F4] p-3.5 dark:border-[#FB6D48]/40 dark:bg-[#231411]">
                <p className="text-xs font-medium text-[#7F2410] dark:text-[#FFB49F]">
                  Hapus seluruh {knownSet.size} tanda hafal
                  {user ? ' di perangkat ini dan di cloud?' : ' yang tersimpan di perangkat ini?'}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClearKnown();
                      setConfirmReset(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#D94826] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B8381A]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Ya, reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg border border-[#D4DFDA] bg-white px-3 py-1.5 text-xs font-semibold text-[#3C4F49] dark:border-[#2C3C37] dark:bg-[#17211E] dark:text-[#C0CFC9]"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-[#E6ECE9] bg-[#F7FAF8] px-5 py-3.5 sm:px-6 dark:border-[#1E2B27] dark:bg-[#0F1614]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#111A17] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#253530] dark:bg-[#EFF4F2] dark:text-[#0B100F] dark:hover:bg-[#D5E2DE]"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
