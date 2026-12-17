import type {
  ActivityAction,
  ActivityLogRecord,
  UserActivityRecord,
  UserRole,
  ViewMode,
} from '../types/bushu';

export const SUPERADMIN_EMAIL = 'jrenghaha2@gmail.com';

export const ROLE_LABELS: Record<UserRole, string> = {
  superadmin: 'Superadmin',
  admin: 'Admin',
  user: 'Pengguna',
};

export const ACTIVITY_ACTION_LABELS: Record<ActivityAction, string> = {
  login: 'Masuk',
  progress_sync: 'Sinkron Hafalan',
  quiz_complete: 'Selesai Kuis',
  progress_reset: 'Reset Hafalan',
  role_change: 'Ubah Akses',
};

export const VIEW_MODE_LABELS: Record<ViewMode, string> = {
  catalog: 'Daftar',
  flashcard: 'Flashcard',
  quiz: 'Kuis',
  admin: 'Admin',
};

export interface AdminUserView extends UserActivityRecord {
  role: UserRole;
  knownPercent: number;
  quizAccuracyPercent: number | null;
}

export interface AdminDashboardMetrics {
  totalUsers: number;
  active24h: number;
  active7d: number;
  avgKnownCount: number;
  avgKnownPercent: number;
  totalQuizzes: number;
  overallQuizAccuracy: number | null;
}

export function isSuperAdminEmail(
  email: string | null | undefined,
  emailVerified = true,
): boolean {
  if (!emailVerified || typeof email !== 'string') return false;
  return email.trim().toLowerCase() === SUPERADMIN_EMAIL;
}

export function resolveUserRole(
  email: string | null | undefined,
  emailVerified: boolean | undefined,
  hasAdminRoleDoc: boolean,
): UserRole {
  if (isSuperAdminEmail(email, emailVerified === true)) {
    return 'superadmin';
  }
  if (emailVerified === true && hasAdminRoleDoc) {
    return 'admin';
  }
  return 'user';
}

export function isAdminRole(role: UserRole): boolean {
  return role === 'superadmin' || role === 'admin';
}

export function mergeUsersWithRoles(
  users: readonly UserActivityRecord[],
  adminRoleIds: ReadonlySet<string>,
  totalBushuCount: number,
): AdminUserView[] {
  const safeTotal = Math.max(1, totalBushuCount);
  return users
    .map((user): AdminUserView => {
      const role: UserRole = isSuperAdminEmail(user.email, true)
        ? 'superadmin'
        : adminRoleIds.has(user.uid)
          ? 'admin'
          : 'user';
      const clampedKnown = Math.min(Math.max(0, user.knownCount), safeTotal);
      const knownPercent = Math.round((clampedKnown / safeTotal) * 100);
      const quizAccuracyPercent =
        user.totalQuizQuestions > 0
          ? Math.round((user.totalQuizCorrect / user.totalQuizQuestions) * 100)
          : null;

      return {
        ...user,
        knownCount: clampedKnown,
        role,
        knownPercent,
        quizAccuracyPercent,
      };
    })
    .sort((a, b) => b.lastActiveAtMs - a.lastActiveAtMs || a.uid.localeCompare(b.uid));
}

export function computeAdminMetrics(
  users: readonly UserActivityRecord[],
  totalBushuCount: number,
  nowMs: number = Date.now(),
): AdminDashboardMetrics {
  const totalUsers = users.length;
  if (totalUsers === 0) {
    return {
      totalUsers: 0,
      active24h: 0,
      active7d: 0,
      avgKnownCount: 0,
      avgKnownPercent: 0,
      totalQuizzes: 0,
      overallQuizAccuracy: null,
    };
  }

  const dayMs = 24 * 60 * 60 * 1000;
  const weekMs = 7 * dayMs;
  const safeTotalBushu = Math.max(1, totalBushuCount);

  let active24h = 0;
  let active7d = 0;
  let sumKnown = 0;
  let totalQuizzes = 0;
  let totalCorrect = 0;
  let totalQuestions = 0;

  for (const user of users) {
    const elapsed = nowMs - user.lastActiveAtMs;
    if (user.lastActiveAtMs > 0 && elapsed <= dayMs) {
      active24h += 1;
    }
    if (user.lastActiveAtMs > 0 && elapsed <= weekMs) {
      active7d += 1;
    }
    sumKnown += Math.min(Math.max(0, user.knownCount), safeTotalBushu);
    totalQuizzes += Math.max(0, user.quizCompletedCount);
    totalCorrect += Math.max(0, user.totalQuizCorrect);
    totalQuestions += Math.max(0, user.totalQuizQuestions);
  }

  const avgKnownCount = Math.round((sumKnown / totalUsers) * 10) / 10;
  const avgKnownPercent = Math.round((sumKnown / (totalUsers * safeTotalBushu)) * 100);
  const overallQuizAccuracy =
    totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : null;

  return {
    totalUsers,
    active24h,
    active7d,
    avgKnownCount,
    avgKnownPercent,
    totalQuizzes,
    overallQuizAccuracy,
  };
}

export function filterAdminUsers(
  users: readonly AdminUserView[],
  query: string,
  roleFilter: 'all' | UserRole,
): AdminUserView[] {
  const q = query.trim().toLowerCase();
  return users.filter((u) => {
    if (roleFilter !== 'all' && u.role !== roleFilter) {
      return false;
    }
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q)
    );
  });
}

export function filterActivityLogs(
  logs: readonly ActivityLogRecord[],
  actionFilter: 'all' | ActivityAction,
  query: string,
): ActivityLogRecord[] {
  const q = query.trim().toLowerCase();
  return logs.filter((log) => {
    if (actionFilter !== 'all' && log.action !== actionFilter) {
      return false;
    }
    if (!q) return true;
    return (
      log.displayName.toLowerCase().includes(q) ||
      log.email.toLowerCase().includes(q) ||
      log.detail.toLowerCase().includes(q)
    );
  });
}

export function formatRelativeTimeId(epochMs: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(epochMs) || epochMs <= 0) return 'Belum tercatat';
  const diffSec = Math.floor((nowMs - epochMs) / 1000);
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 30) return `${diffDays} hari lalu`;

  const d = new Date(epochMs);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}
