import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  ActivityAction,
  ActivityLogRecord,
  AdminRoleRecord,
  UserActivityRecord,
  ViewMode,
} from '../types/bushu';
import { isNotFoundFirestoreError } from './userProgressService';

const USERS_COLLECTION = 'users';
const LOGS_COLLECTION = 'activityLogs';
const ADMIN_ROLES_COLLECTION = 'adminRoles';
const VALID_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const MAX_BUSHU_COUNT = 211;

function assertValidId(id: string): void {
  if (!id || id.length > 128 || !VALID_ID_PATTERN.test(id)) {
    throw new Error('Invalid Firestore document ID');
  }
}

function clampInt(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return min;
  return Math.min(Math.max(Math.floor(value), min), max);
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeViewMode(value: unknown): ViewMode {
  if (value === 'catalog' || value === 'flashcard' || value === 'quiz' || value === 'admin') {
    return value;
  }
  return 'catalog';
}

function sanitizeAction(value: unknown): ActivityAction {
  if (
    value === 'login' ||
    value === 'progress_sync' ||
    value === 'quiz_complete' ||
    value === 'progress_reset' ||
    value === 'role_change'
  ) {
    return value;
  }
  return 'login';
}

function timestampToMs(value: unknown): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function buildInitialProfileDoc(
  uid: string,
  email: string,
  displayName: string,
  photoURL: string,
  knownCount: number,
  viewMode: ViewMode,
  quizPatch?: { completed: number; correct: number; total: number },
) {
  const safeTotal = clampInt(quizPatch?.total ?? 0, 0, 10_000_000);
  const safeCorrect = clampInt(quizPatch?.correct ?? 0, 0, safeTotal);
  return {
    uid,
    email: sanitizeText(email, 254),
    displayName: sanitizeText(displayName, 120),
    photoURL: sanitizeText(photoURL, 512),
    knownCount: clampInt(knownCount, 0, MAX_BUSHU_COUNT),
    quizCompletedCount: clampInt(quizPatch?.completed ?? 0, 0, 100_000),
    totalQuizCorrect: safeCorrect,
    totalQuizQuestions: safeTotal,
    lastViewMode: sanitizeViewMode(viewMode),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastActiveAt: serverTimestamp(),
  };
}

/**
 * Upserts the signed-in user's profile/activity summary in /users/{uid}.
 * Called once per sign-in session.
 */
export async function syncUserSessionProfile(
  user: User,
  knownCount: number,
  viewMode: ViewMode,
): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  assertValidId(user.uid);
  const docPath = `${USERS_COLLECTION}/${user.uid}`;
  const ref = doc(db, USERS_COLLECTION, user.uid);
  const safeDisplayName = sanitizeText(user.displayName ?? '', 120);
  const safePhotoURL = sanitizeText(user.photoURL ?? '', 512);
  const safeEmail = sanitizeText(user.email, 254);
  const safeKnown = clampInt(knownCount, 0, MAX_BUSHU_COUNT);
  const safeMode = sanitizeViewMode(viewMode);

  try {
    await updateDoc(ref, {
      displayName: safeDisplayName,
      photoURL: safePhotoURL,
      email: safeEmail,
      knownCount: safeKnown,
      lastViewMode: safeMode,
      updatedAt: serverTimestamp(),
      lastActiveAt: serverTimestamp(),
    });
  } catch (updateErr) {
    if (isNotFoundFirestoreError(updateErr)) {
      try {
        await setDoc(
          ref,
          buildInitialProfileDoc(
            user.uid,
            safeEmail,
            safeDisplayName,
            safePhotoURL,
            safeKnown,
            safeMode,
          ),
        );
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.CREATE, docPath);
      }
      return;
    }
    handleFirestoreError(updateErr, OperationType.UPDATE, docPath);
  }
}

/**
 * Updates only knownCount & lastActiveAt on /users/{uid} after debounced cloud progress sync.
 */
export async function syncUserKnownActivity(
  user: User,
  knownCount: number,
  viewMode: ViewMode,
): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  assertValidId(user.uid);
  const docPath = `${USERS_COLLECTION}/${user.uid}`;
  const ref = doc(db, USERS_COLLECTION, user.uid);
  const safeKnown = clampInt(knownCount, 0, MAX_BUSHU_COUNT);
  const safeMode = sanitizeViewMode(viewMode);

  try {
    await updateDoc(ref, {
      knownCount: safeKnown,
      lastViewMode: safeMode,
      updatedAt: serverTimestamp(),
      lastActiveAt: serverTimestamp(),
    });
  } catch (updateErr) {
    if (isNotFoundFirestoreError(updateErr)) {
      try {
        await setDoc(
          ref,
          buildInitialProfileDoc(
            user.uid,
            user.email,
            user.displayName ?? '',
            user.photoURL ?? '',
            safeKnown,
            safeMode,
          ),
        );
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.CREATE, docPath);
      }
      return;
    }
    handleFirestoreError(updateErr, OperationType.UPDATE, docPath);
  }
}

/**
 * Appends a discrete event log entry to /activityLogs.
 */
export async function recordActivityLog(
  user: User,
  input: {
    action: ActivityAction;
    detail: string;
    knownCount: number;
    quizCorrect?: number;
    quizTotal?: number;
  },
): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  assertValidId(user.uid);
  const ref = doc(collection(db, LOGS_COLLECTION));
  const docPath = `${LOGS_COLLECTION}/${ref.id}`;
  const safeQuizTotal = clampInt(input.quizTotal ?? 0, 0, MAX_BUSHU_COUNT);
  const safeQuizCorrect = clampInt(input.quizCorrect ?? 0, 0, safeQuizTotal);

  try {
    await setDoc(ref, {
      uid: user.uid,
      email: sanitizeText(user.email, 254),
      displayName: sanitizeText(user.displayName ?? '', 120),
      action: sanitizeAction(input.action),
      detail: sanitizeText(input.detail, 240),
      knownCount: clampInt(input.knownCount, 0, MAX_BUSHU_COUNT),
      quizCorrect: safeQuizCorrect,
      quizTotal: safeQuizTotal,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

/**
 * Records quiz completion counters on /users/{uid} and logs 'quiz_complete'.
 */
export async function recordUserQuizCompletion(
  user: User,
  summary: {
    modeLabel: string;
    correct: number;
    total: number;
    accuracyPercent: number;
  },
  knownCount: number,
): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  assertValidId(user.uid);
  const safeTotal = clampInt(summary.total, 0, MAX_BUSHU_COUNT);
  const safeCorrect = clampInt(summary.correct, 0, safeTotal);
  const userDocPath = `${USERS_COLLECTION}/${user.uid}`;
  const userRef = doc(db, USERS_COLLECTION, user.uid);

  try {
    await updateDoc(userRef, {
      quizCompletedCount: increment(1),
      totalQuizCorrect: increment(safeCorrect),
      totalQuizQuestions: increment(safeTotal),
      lastViewMode: 'quiz',
      updatedAt: serverTimestamp(),
      lastActiveAt: serverTimestamp(),
    });
  } catch (updateErr) {
    if (isNotFoundFirestoreError(updateErr)) {
      try {
        await setDoc(
          userRef,
          buildInitialProfileDoc(
            user.uid,
            user.email,
            user.displayName ?? '',
            user.photoURL ?? '',
            knownCount,
            'quiz',
            { completed: 1, correct: safeCorrect, total: safeTotal },
          ),
        );
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.CREATE, userDocPath);
      }
    } else {
      handleFirestoreError(updateErr, OperationType.UPDATE, userDocPath);
    }
  }

  await recordActivityLog(user, {
    action: 'quiz_complete',
    detail: `Kuis ${summary.modeLabel}: ${safeCorrect}/${safeTotal} (${summary.accuracyPercent}%)`,
    knownCount,
    quizCorrect: safeCorrect,
    quizTotal: safeTotal,
  });
}

/**
 * Checks whether a signed-in user has a delegated admin role document at /adminRoles/{uid}.
 */
export async function fetchIsDelegatedAdmin(uid: string): Promise<boolean> {
  assertValidId(uid);
  const docPath = `${ADMIN_ROLES_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, ADMIN_ROLES_COLLECTION, uid));
    return snap.exists() && snap.data()?.role === 'admin';
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export interface AdminDashboardSnapshot {
  users: UserActivityRecord[];
  logs: ActivityLogRecord[];
  adminRoles: AdminRoleRecord[];
}

/**
 * Loads bounded, one-time admin monitoring data (max 100 users, 100 recent logs, 50 roles).
 */
export async function fetchAdminDashboardData(
  includeAdminRoles: boolean,
): Promise<AdminDashboardSnapshot> {
  const usersQuery = query(
    collection(db, USERS_COLLECTION),
    orderBy('lastActiveAt', 'desc'),
    limit(100),
  );
  const logsQuery = query(
    collection(db, LOGS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(100),
  );

  let users: UserActivityRecord[] = [];
  let logs: ActivityLogRecord[] = [];
  let adminRoles: AdminRoleRecord[] = [];

  try {
    const usersSnap = await getDocs(usersQuery);
    users = usersSnap.docs.map((docSnap) => {
      const raw = docSnap.data() as Record<string, unknown>;
      const totalQ = clampInt(raw.totalQuizQuestions, 0, 10_000_000);
      return {
        uid: typeof raw.uid === 'string' ? raw.uid : docSnap.id,
        email: sanitizeText(raw.email, 254),
        displayName: sanitizeText(raw.displayName, 120),
        photoURL: sanitizeText(raw.photoURL, 512),
        knownCount: clampInt(raw.knownCount, 0, MAX_BUSHU_COUNT),
        quizCompletedCount: clampInt(raw.quizCompletedCount, 0, 100_000),
        totalQuizCorrect: clampInt(raw.totalQuizCorrect, 0, totalQ),
        totalQuizQuestions: totalQ,
        lastViewMode: sanitizeViewMode(raw.lastViewMode),
        createdAtMs: timestampToMs(raw.createdAt),
        updatedAtMs: timestampToMs(raw.updatedAt),
        lastActiveAtMs: timestampToMs(raw.lastActiveAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, USERS_COLLECTION);
  }

  try {
    const logsSnap = await getDocs(logsQuery);
    logs = logsSnap.docs.map((docSnap) => {
      const raw = docSnap.data() as Record<string, unknown>;
      const quizTotal = clampInt(raw.quizTotal, 0, MAX_BUSHU_COUNT);
      return {
        id: docSnap.id,
        uid: sanitizeText(raw.uid, 128),
        email: sanitizeText(raw.email, 254),
        displayName: sanitizeText(raw.displayName, 120),
        action: sanitizeAction(raw.action),
        detail: sanitizeText(raw.detail, 240),
        knownCount: clampInt(raw.knownCount, 0, MAX_BUSHU_COUNT),
        quizCorrect: clampInt(raw.quizCorrect, 0, quizTotal),
        quizTotal,
        createdAtMs: timestampToMs(raw.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, LOGS_COLLECTION);
  }

  if (includeAdminRoles) {
    try {
      const rolesSnap = await getDocs(query(collection(db, ADMIN_ROLES_COLLECTION), limit(50)));
      adminRoles = rolesSnap.docs.map((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        return {
          userId: typeof raw.userId === 'string' ? raw.userId : docSnap.id,
          email: sanitizeText(raw.email, 254),
          displayName: sanitizeText(raw.displayName, 120),
          role: 'admin',
          grantedBy: sanitizeText(raw.grantedBy, 128),
          createdAtMs: timestampToMs(raw.createdAt),
          updatedAtMs: timestampToMs(raw.updatedAt),
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, ADMIN_ROLES_COLLECTION);
    }
  }

  return { users, logs, adminRoles };
}

/**
 * Superadmin-only: grants delegated admin access to a user and records an audit log.
 */
export async function grantAdminRole(
  superAdminUser: User,
  target: { uid: string; email: string; displayName: string },
  superAdminKnownCount: number,
): Promise<void> {
  assertValidId(target.uid);
  assertValidId(superAdminUser.uid);
  const docPath = `${ADMIN_ROLES_COLLECTION}/${target.uid}`;
  try {
    await setDoc(doc(db, ADMIN_ROLES_COLLECTION, target.uid), {
      userId: target.uid,
      email: sanitizeText(target.email, 254),
      displayName: sanitizeText(target.displayName, 120),
      role: 'admin',
      grantedBy: superAdminUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }

  await recordActivityLog(superAdminUser, {
    action: 'role_change',
    detail: `Memberikan akses Admin ke ${target.displayName || target.email}`,
    knownCount: superAdminKnownCount,
  });
}

/**
 * Superadmin-only: revokes delegated admin access from a user and records an audit log.
 */
export async function revokeAdminRole(
  superAdminUser: User,
  target: { uid: string; email: string; displayName: string },
  superAdminKnownCount: number,
): Promise<void> {
  assertValidId(target.uid);
  const docPath = `${ADMIN_ROLES_COLLECTION}/${target.uid}`;
  try {
    await deleteDoc(doc(db, ADMIN_ROLES_COLLECTION, target.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }

  await recordActivityLog(superAdminUser, {
    action: 'role_change',
    detail: `Mencabut akses Admin dari ${target.displayName || target.email}`,
    knownCount: superAdminKnownCount,
  });
}
