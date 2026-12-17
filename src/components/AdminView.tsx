import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Users,
  X,
} from 'lucide-react';
import type { ActivityAction, ActivityLogRecord, AdminRoleRecord, UserActivityRecord, UserRole } from '../types/bushu';
import {
  fetchAdminDashboardData,
  grantAdminRole,
  revokeAdminRole,
} from '../services/adminActivityService';
import {
  ACTIVITY_ACTION_LABELS,
  computeAdminMetrics,
  filterActivityLogs,
  filterAdminUsers,
  formatRelativeTimeId,
  mergeUsersWithRoles,
  ROLE_LABELS,
  VIEW_MODE_LABELS,
  type AdminUserView,
} from '../utils/adminLogic';

interface AdminViewProps {
  currentUser: User;
  currentUserRole: UserRole;
  currentKnownCount: number;
  totalBushuCount: number;
}

type AdminTab = 'users' | 'logs';

const ROLE_FILTER_OPTIONS: readonly { key: 'all' | UserRole; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'superadmin', label: 'Superadmin' },
  { key: 'admin', label: 'Admin' },
  { key: 'user', label: 'Pengguna' },
];

const ACTION_FILTER_OPTIONS: readonly { key: 'all' | ActivityAction; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'login', label: 'Masuk' },
  { key: 'quiz_complete', label: 'Kuis' },
  { key: 'progress_sync', label: 'Hafalan' },
  { key: 'progress_reset', label: 'Reset' },
  { key: 'role_change', label: 'Akses' },
];

export function AdminView({
  currentUser,
  currentUserRole,
  currentKnownCount,
  totalBushuCount,
}: AdminViewProps) {
  const isSuperAdmin = currentUserRole === 'superadmin';

  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastLoadedAt, setLastLoadedAt] = useState<number>(0);

  const [rawUsers, setRawUsers] = useState<UserActivityRecord[]>([]);
  const [rawLogs, setRawLogs] = useState<ActivityLogRecord[]>([]);
  const [adminRoles, setAdminRoles] = useState<AdminRoleRecord[]>([]);

  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [logSearch, setLogSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | ActivityAction>('all');

  const [confirmTargetUid, setConfirmTargetUid] = useState<string | null>(null);
  const [roleBusyUid, setRoleBusyUid] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadData = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const snapshot = await fetchAdminDashboardData(isSuperAdmin);
        setRawUsers(snapshot.users);
        setRawLogs(snapshot.logs);
        setAdminRoles(snapshot.adminRoles);
        setLastLoadedAt(Date.now());
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          setError(
            'Akses ditolak oleh Firestore Rules. Pastikan akun ini terverifikasi dan aturan keamanan sudah di-deploy.',
          );
        } else {
          setError('Gagal memuat data aktivitas pengguna dari Firestore. Coba muat ulang.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isSuperAdmin],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const adminRoleIdSet = useMemo(
    () => new Set(adminRoles.map((r) => r.userId)),
    [adminRoles],
  );

  const usersWithRoles = useMemo(
    () => mergeUsersWithRoles(rawUsers, adminRoleIdSet, totalBushuCount),
    [rawUsers, adminRoleIdSet, totalBushuCount],
  );

  const metrics = useMemo(
    () => computeAdminMetrics(rawUsers, totalBushuCount, lastLoadedAt || Date.now()),
    [rawUsers, totalBushuCount, lastLoadedAt],
  );

  const filteredUsers = useMemo(
    () => filterAdminUsers(usersWithRoles, userSearch, roleFilter),
    [usersWithRoles, userSearch, roleFilter],
  );

  const filteredLogs = useMemo(
    () => filterActivityLogs(rawLogs, actionFilter, logSearch),
    [rawLogs, actionFilter, logSearch],
  );

  const handleToggleAdminRole = useCallback(
    async (target: AdminUserView) => {
      if (!isSuperAdmin || target.role === 'superadmin') return;
      setRoleBusyUid(target.uid);
      setActionFeedback(null);
      try {
        if (target.role === 'admin') {
          await revokeAdminRole(
            currentUser,
            { uid: target.uid, email: target.email, displayName: target.displayName },
            currentKnownCount,
          );
          setActionFeedback({
            type: 'success',
            message: `Akses Admin untuk ${target.displayName || target.email} telah dicabut.`,
          });
        } else {
          await grantAdminRole(
            currentUser,
            { uid: target.uid, email: target.email, displayName: target.displayName },
            currentKnownCount,
          );
          setActionFeedback({
            type: 'success',
            message: `${target.displayName || target.email} kini memiliki akses Admin.`,
          });
        }
        setConfirmTargetUid(null);
        await loadData(true);
      } catch {
        setActionFeedback({
          type: 'error',
          message: 'Gagal memperbarui peran pengguna. Coba lagi beberapa saat.',
        });
      } finally {
        setRoleBusyUid(null);
      }
    },
    [isSuperAdmin, currentUser, currentKnownCount, loadData],
  );

  const nowMs = lastLoadedAt || Date.now();

  return (
    <section
      aria-label="Panel Admin pemantauan aktivitas pengguna"
      className="mx-auto max-w-6xl px-3 pt-5 pb-20 sm:px-6"
    >
      {/* Top Admin Header Row */}
      <div className="flex flex-col gap-4 border-b border-[#DCE4E0] pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-[#22302B]">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5A6D67] dark:text-[#8EA19B]">
            <span
              className={
                isSuperAdmin
                  ? 'text-[#D94826] dark:text-[#FB6D48]'
                  : 'text-[#0F766E] dark:text-[#2DD4BF]'
              }
            >
              {isSuperAdmin ? 'Akses Superadmin' : 'Akses Admin'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-[var(--font-mono)]">{currentUser.email}</span>
            {lastLoadedAt > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>Dimuat {formatRelativeTimeId(lastLoadedAt, Date.now())}</span>
              </>
            )}
          </div>
          <h1 className="mt-1.5 font-[var(--font-display)] text-2xl font-extrabold tracking-tight text-[#111A17] sm:text-3xl dark:text-[#EFF4F2]">
            Pantauan Aktivitas Pengguna
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#52655F] dark:text-[#96AAA4]">
            Pantau progres hafalan bushu, penyelesaian kuis, dan riwayat aktivitas akun terdaftar
            secara hemat kuota.
          </p>
        </div>

        <button
          type="button"
          disabled={loading || refreshing}
          onClick={() => void loadData(true)}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#DCE4E0] bg-white px-4 text-sm font-semibold whitespace-nowrap text-[#111A17] transition-colors hover:border-[#0F766E] hover:text-[#0F766E] disabled:opacity-60 dark:border-[#24322E] dark:bg-[#141C1A] dark:text-[#EFF4F2] dark:hover:border-[#2DD4BF] dark:hover:text-[#2DD4BF]"
        >
          <RefreshCw
            className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{refreshing ? 'Memuat…' : 'Muat Ulang'}</span>
        </button>
      </div>

      {/* 4-Column KPI Summary Strip */}
      <div className="mt-5 grid grid-cols-2 divide-y divide-[#E4ECE9] overflow-hidden rounded-2xl border border-[#DCE4E0] bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-[#202E2A] dark:border-[#24322E] dark:bg-[#141C1A]">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-[#5A6D67] dark:text-[#8EA19B]">
            Pengguna Terdaftar
          </div>
          <div className="mt-1.5 font-[var(--font-mono)] text-2xl font-bold text-[#111A17] tabular-nums dark:text-[#EFF4F2]">
            {loading ? '—' : metrics.totalUsers}
          </div>
          <div className="mt-1 font-[var(--font-mono)] text-xs text-[#647771] tabular-nums dark:text-[#849993]">
            Aktif 7 hari: {loading ? '—' : metrics.active7d}
          </div>
        </div>

        <div className="border-l border-[#E4ECE9] p-4 sm:border-l-0 sm:p-5 dark:border-[#202E2A]">
          <div className="text-xs font-medium text-[#5A6D67] dark:text-[#8EA19B]">
            Aktif 24 Jam
          </div>
          <div className="mt-1.5 font-[var(--font-mono)] text-2xl font-bold text-[#0F766E] tabular-nums dark:text-[#2DD4BF]">
            {loading ? '—' : metrics.active24h}
          </div>
          <div className="mt-1 font-[var(--font-mono)] text-xs text-[#647771] tabular-nums dark:text-[#849993]">
            {loading || metrics.totalUsers === 0
              ? 'Belum ada sesi'
              : `${Math.round((metrics.active24h / metrics.totalUsers) * 100)}% dari total`}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-[#5A6D67] dark:text-[#8EA19B]">
            Rata-rata Hafalan
          </div>
          <div className="mt-1.5 font-[var(--font-mono)] text-2xl font-bold text-[#111A17] tabular-nums dark:text-[#EFF4F2]">
            {loading ? '—' : metrics.avgKnownCount}
            <span className="text-sm font-normal text-[#647771] dark:text-[#849993]">
              /{totalBushuCount}
            </span>
          </div>
          <div className="mt-1 font-[var(--font-mono)] text-xs text-[#647771] tabular-nums dark:text-[#849993]">
            {loading ? '—' : `${metrics.avgKnownPercent}% penguasaan`}
          </div>
        </div>

        <div className="border-l border-[#E4ECE9] p-4 sm:border-l-0 sm:p-5 dark:border-[#202E2A]">
          <div className="text-xs font-medium text-[#5A6D67] dark:text-[#8EA19B]">
            Total Kuis Selesai
          </div>
          <div className="mt-1.5 font-[var(--font-mono)] text-2xl font-bold text-[#D94826] tabular-nums dark:text-[#FB6D48]">
            {loading ? '—' : metrics.totalQuizzes}
          </div>
          <div className="mt-1 font-[var(--font-mono)] text-xs text-[#647771] tabular-nums dark:text-[#849993]">
            {loading
              ? '—'
              : metrics.overallQuizAccuracy !== null
                ? `Akurasi rata-rata: ${metrics.overallQuizAccuracy}%`
                : 'Belum ada hasil kuis'}
          </div>
        </div>
      </div>

      {/* Action feedback notice */}
      {actionFeedback && (
        <div
          role="status"
          className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${
            actionFeedback.type === 'success'
              ? 'border-[#0F766E]/35 bg-[#ECF8F5] text-[#0A4D47] dark:border-[#2DD4BF]/35 dark:bg-[#0F2A26] dark:text-[#CCFBF1]'
              : 'border-[#D94826]/40 bg-[#FDF1EE] text-[#8E2A14] dark:border-[#FB6D48]/40 dark:bg-[#2C1612] dark:text-[#FED7CC]'
          }`}
        >
          <span>{actionFeedback.message}</span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            aria-label="Tutup notifikasi"
            className="shrink-0 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="mt-5 rounded-2xl border border-[#D94826]/40 bg-[#FDF6F4] p-5 dark:border-[#FB6D48]/40 dark:bg-[#231411]"
        >
          <p className="text-sm font-semibold text-[#8E2A14] dark:text-[#FFB49F]">{error}</p>
          <button
            type="button"
            onClick={() => void loadData(true)}
            className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#D94826] px-3.5 text-xs font-semibold text-white hover:bg-[#B8381A]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Coba Muat Ulang</span>
          </button>
        </div>
      )}

      {/* Workspace Tabs & Filter Toolbar */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Bagian panel admin"
          className="inline-flex items-center gap-1 rounded-xl border border-[#DCE4E0] bg-white p-1 dark:border-[#24322E] dark:bg-[#141C1A]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'users'}
            onClick={() => setActiveTab('users')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
              activeTab === 'users'
                ? 'bg-[#0F766E] text-white shadow-xs dark:bg-[#14B8A6] dark:text-[#071513]'
                : 'text-[#4B5D57] hover:text-[#111A17] dark:text-[#9CB0A9] dark:hover:text-[#EFF4F2]'
            }`}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Daftar Pengguna</span>
            <span className="font-[var(--font-mono)] text-xs opacity-80 tabular-nums">
              ({rawUsers.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'logs'}
            onClick={() => setActiveTab('logs')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
              activeTab === 'logs'
                ? 'bg-[#0F766E] text-white shadow-xs dark:bg-[#14B8A6] dark:text-[#071513]'
                : 'text-[#4B5D57] hover:text-[#111A17] dark:text-[#9CB0A9] dark:hover:text-[#EFF4F2]'
            }`}
          >
            <Activity className="h-4 w-4" aria-hidden="true" />
            <span>Log Aktivitas</span>
            <span className="font-[var(--font-mono)] text-xs opacity-80 tabular-nums">
              ({rawLogs.length})
            </span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#647771] dark:text-[#849993]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={activeTab === 'users' ? userSearch : logSearch}
            onChange={(e) =>
              activeTab === 'users' ? setUserSearch(e.target.value) : setLogSearch(e.target.value)
            }
            placeholder={
              activeTab === 'users'
                ? 'Cari nama atau email pengguna…'
                : 'Cari aktivitas, nama, atau email…'
            }
            aria-label={activeTab === 'users' ? 'Cari pengguna' : 'Cari log aktivitas'}
            className="h-10 w-full rounded-xl border border-[#DCE4E0] bg-white pr-3 pl-9 text-sm text-[#111A17] placeholder:text-[#7A8D87] focus:border-[#0F766E] focus:outline-none dark:border-[#24322E] dark:bg-[#141C1A] dark:text-[#EFF4F2] dark:placeholder:text-[#6C8079] dark:focus:border-[#2DD4BF]"
          />
        </div>
      </div>

      {/* Secondary Filter Bar */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {activeTab === 'users'
          ? ROLE_FILTER_OPTIONS.map((opt) => {
              const active = roleFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRoleFilter(opt.key)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'border-[#111A17] bg-[#111A17] text-white dark:border-[#EFF4F2] dark:bg-[#EFF4F2] dark:text-[#0B100F]'
                      : 'border-[#DCE4E0] bg-white text-[#4B5D57] hover:border-[#0F766E]/45 hover:text-[#111A17] dark:border-[#24322E] dark:bg-[#141C1A] dark:text-[#9CB0A9] dark:hover:text-[#EFF4F2]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })
          : ACTION_FILTER_OPTIONS.map((opt) => {
              const active = actionFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActionFilter(opt.key)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'border-[#111A17] bg-[#111A17] text-white dark:border-[#EFF4F2] dark:bg-[#EFF4F2] dark:text-[#0B100F]'
                      : 'border-[#DCE4E0] bg-white text-[#4B5D57] hover:border-[#0F766E]/45 hover:text-[#111A17] dark:border-[#24322E] dark:bg-[#141C1A] dark:text-[#9CB0A9] dark:hover:text-[#EFF4F2]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
      </div>

      {/* Main Content Panel */}
      <div className="mt-4 overflow-hidden rounded-2xl border border-[#DCE4E0] bg-white dark:border-[#24322E] dark:bg-[#141C1A]">
        {loading ? (
          <div className="divide-y divide-[#E8EFEC] dark:divide-[#1F2D29]">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 animate-pulse rounded-full bg-[#E6ECE9] dark:bg-[#202E2A]" />
                  <div className="space-y-2">
                    <div className="h-3.5 w-36 animate-pulse rounded bg-[#E6ECE9] dark:bg-[#202E2A]" />
                    <div className="h-3 w-48 animate-pulse rounded bg-[#EEF3F1] dark:bg-[#1B2724]" />
                  </div>
                </div>
                <div className="h-3.5 w-20 animate-pulse rounded bg-[#E6ECE9] dark:bg-[#202E2A]" />
              </div>
            ))}
          </div>
        ) : activeTab === 'users' ? (
          filteredUsers.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="font-[var(--font-display)] text-base font-bold text-[#111A17] dark:text-[#EFF4F2]">
                {rawUsers.length === 0
                  ? 'Belum ada data pengguna tercatat'
                  : 'Tidak ada pengguna yang cocok dengan filter'}
              </p>
              <p className="mt-1 text-xs text-[#5A6D67] dark:text-[#8EA19B]">
                {rawUsers.length === 0
                  ? 'Pengguna akan otomatis muncul di sini saat mereka masuk dengan Google.'
                  : 'Ubah kata kunci pencarian atau pilih filter peran lainnya.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E4ECE9] bg-[#F8FBFA] text-xs font-semibold text-[#5A6D67] dark:border-[#202E2A] dark:bg-[#101715] dark:text-[#8EA19B]">
                    <th className="px-4 py-3 sm:px-5">Pengguna</th>
                    <th className="px-3 py-3">Peran</th>
                    <th className="px-3 py-3">Hafalan</th>
                    <th className="px-3 py-3">Kuis</th>
                    <th className="px-3 py-3">Mode</th>
                    <th className="px-3 py-3 text-right">Aktif Terakhir</th>
                    {isSuperAdmin && <th className="px-4 py-3 text-right sm:px-5">Kelola Akses</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EFEC] text-sm dark:divide-[#1F2D29]">
                  {filteredUsers.map((u) => {
                    const initial = (u.displayName || u.email || 'U').slice(0, 1).toUpperCase();
                    const isConfirming = confirmTargetUid === u.uid;
                    const isBusy = roleBusyUid === u.uid;

                    return (
                      <tr
                        key={u.uid}
                        className="transition-colors hover:bg-[#F8FBFA] dark:hover:bg-[#182320]"
                      >
                        <td className="px-4 py-3.5 sm:px-5">
                          <div className="flex items-center gap-3">
                            {u.photoURL ? (
                              <img
                                src={u.photoURL}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-8 w-8 shrink-0 rounded-full border border-[#DCE4E0] object-cover dark:border-[#283833]"
                              />
                            ) : (
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0F766E]/15 text-xs font-bold text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]">
                                {initial}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-[#111A17] dark:text-[#EFF4F2]">
                                {u.displayName || 'Pengguna Google'}
                              </div>
                              <div className="truncate font-[var(--font-mono)] text-xs text-[#5A6D67] dark:text-[#8EA19B]">
                                {u.email}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-bold ${
                              u.role === 'superadmin'
                                ? 'text-[#D94826] dark:text-[#FB6D48]'
                                : u.role === 'admin'
                                  ? 'text-[#0F766E] dark:text-[#2DD4BF]'
                                  : 'text-[#5A6D67] dark:text-[#8EA19B]'
                            }`}
                          >
                            {u.role !== 'user' && (
                              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{ROLE_LABELS[u.role]}</span>
                          </span>
                        </td>

                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2 font-[var(--font-mono)] text-xs tabular-nums">
                            <span className="font-semibold text-[#111A17] dark:text-[#EFF4F2]">
                              {u.knownCount}/{totalBushuCount}
                            </span>
                            <span className="text-[#647771] dark:text-[#849993]">
                              {u.knownPercent}%
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-[#E6ECE9] dark:bg-[#22312C]">
                            <div
                              className="h-full rounded-full bg-[#0F766E] dark:bg-[#2DD4BF]"
                              style={{ width: `${u.knownPercent}%` }}
                            />
                          </div>
                        </td>

                        <td className="px-3 py-3.5 font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
                          {u.quizCompletedCount > 0 ? (
                            <span className="text-[#111A17] dark:text-[#EFF4F2]">
                              {u.quizCompletedCount} sesi
                              {u.quizAccuracyPercent !== null && (
                                <span className="text-[#5A6D67] dark:text-[#8EA19B]">
                                  {' '}
                                  · {u.quizAccuracyPercent}%
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-[#7A8D87] dark:text-[#6E827C]">Belum kuis</span>
                          )}
                        </td>

                        <td className="px-3 py-3.5 text-xs whitespace-nowrap text-[#52655F] dark:text-[#96AAA4]">
                          {VIEW_MODE_LABELS[u.lastViewMode]}
                        </td>

                        <td className="px-3 py-3.5 text-right font-[var(--font-mono)] text-xs whitespace-nowrap text-[#5A6D67] tabular-nums dark:text-[#8EA19B]">
                          {formatRelativeTimeId(u.lastActiveAtMs, nowMs)}
                        </td>

                        {isSuperAdmin && (
                          <td className="px-4 py-3.5 text-right whitespace-nowrap sm:px-5">
                            {u.role === 'superadmin' ? (
                              <span className="text-xs font-medium text-[#7A8D87] dark:text-[#6E827C]">
                                Pemilik Utama
                              </span>
                            ) : isConfirming ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleToggleAdminRole(u)}
                                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50 ${
                                    u.role === 'admin'
                                      ? 'bg-[#D94826] hover:bg-[#B8381A]'
                                      : 'bg-[#0F766E] hover:bg-[#0B5D56] dark:bg-[#14B8A6] dark:text-[#071513]'
                                  }`}
                                >
                                  {isBusy ? 'Menyimpan…' : 'Ya'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmTargetUid(null)}
                                  className="rounded-lg border border-[#DCE4E0] px-2.5 py-1 text-xs font-semibold text-[#4B5D57] hover:text-[#111A17] dark:border-[#263531] dark:text-[#9CB0A9]"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : u.role === 'admin' ? (
                              <button
                                type="button"
                                onClick={() => setConfirmTargetUid(u.uid)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#F1D4CD] bg-[#FDF6F4] px-2.5 py-1.5 text-xs font-semibold text-[#B8381A] transition-colors hover:bg-[#FCEBE7] dark:border-[#4A251D] dark:bg-[#231411] dark:text-[#FF8C6E]"
                              >
                                <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Cabut Admin</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmTargetUid(u.uid)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#0F766E]/40 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F766E] transition-colors hover:bg-[#0F766E]/10 dark:border-[#2DD4BF]/40 dark:bg-[#141C1A] dark:text-[#2DD4BF]"
                              >
                                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Jadikan Admin</span>
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : filteredLogs.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-[var(--font-display)] text-base font-bold text-[#111A17] dark:text-[#EFF4F2]">
              {rawLogs.length === 0
                ? 'Belum ada log aktivitas tercatat'
                : 'Tidak ada log yang cocok dengan filter'}
            </p>
            <p className="mt-1 text-xs text-[#5A6D67] dark:text-[#8EA19B]">
              {rawLogs.length === 0
                ? 'Aktivitas masuk akun, sinkron hafalan, dan penyelesaian kuis akan muncul di sini.'
                : 'Coba ubah jenis aktivitas atau kata kunci pencarian.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#E8EFEC] dark:divide-[#1F2D29]">
            {filteredLogs.map((log) => (
              <li
                key={log.id}
                className="flex flex-col gap-1.5 px-4 py-3.5 transition-colors hover:bg-[#F8FBFA] sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5 dark:hover:bg-[#182320]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span
                      className={`font-bold ${
                        log.action === 'role_change' || log.action === 'progress_reset'
                          ? 'text-[#D94826] dark:text-[#FB6D48]'
                          : log.action === 'quiz_complete'
                            ? 'text-[#0F766E] dark:text-[#2DD4BF]'
                            : 'text-[#111A17] dark:text-[#EFF4F2]'
                      }`}
                    >
                      {ACTIVITY_ACTION_LABELS[log.action]}
                    </span>
                    <span aria-hidden="true" className="text-[#8FA39D]">
                      ·
                    </span>
                    <span className="font-semibold text-[#1E2C28] dark:text-[#DCE6E3]">
                      {log.displayName || 'Pengguna Google'}
                    </span>
                    <span className="truncate font-[var(--font-mono)] text-[#647771] dark:text-[#849993]">
                      ({log.email})
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm text-[#3B4E48] dark:text-[#A8BAB4]">{log.detail}</p>
                </div>

                <div className="flex shrink-0 items-center gap-3 font-[var(--font-mono)] text-xs text-[#647771] tabular-nums sm:flex-col sm:items-end sm:gap-0.5 dark:text-[#849993]">
                  <span>{formatRelativeTimeId(log.createdAtMs, nowMs)}</span>
                  <span className="text-[11px]">
                    Hafal {log.knownCount}/{totalBushuCount}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
