import { after, before, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-bushu-studio';
const RULES = readFileSync('firestore.rules', 'utf8');
const SUPERADMIN_UID = 'superadmin_rasen';
const SUPERADMIN_EMAIL = 'jrenghaha2@gmail.com';

function buildValidCreatePayload(ownerId: string, overrides: Record<string, unknown> = {}) {
  return {
    ownerId,
    knownIds: ['口', '水'],
    knownUpdatedAt: 1734123456789,
    theme: 'light',
    highlightRadical: true,
    flashcardIndex: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function buildValidUserProfilePayload(
  uid: string,
  email: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    uid,
    email,
    displayName: 'Pengguna Uji',
    photoURL: '',
    knownCount: 5,
    quizCompletedCount: 0,
    totalQuizCorrect: 0,
    totalQuizQuestions: 0,
    lastViewMode: 'catalog',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastActiveAt: serverTimestamp(),
    ...overrides,
  };
}

function buildValidActivityLogPayload(
  uid: string,
  email: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    uid,
    email,
    displayName: 'Pengguna Uji',
    action: 'login',
    detail: 'Masuk dengan akun Google',
    knownCount: 5,
    quizCorrect: 0,
    quizTotal: 0,
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

function buildValidAdminRolePayload(
  userId: string,
  grantedBy: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    userId,
    email: 'moderator@example.com',
    displayName: 'Moderator',
    role: 'admin',
    grantedBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

describe('Firestore security rules (progress, users, activityLogs, adminRoles)', () => {
  let testEnv: RulesTestEnvironment;

  before(async () => {
    const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
    let host = '127.0.0.1';
    let port = 8080;
    if (emulatorHost) {
      const [h, p] = emulatorHost.split(':');
      if (h) host = h;
      if (p && Number.isFinite(Number(p))) port = Number(p);
    }

    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host,
        port,
        rules: RULES,
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  after(async () => {
    await testEnv.cleanup();
  });

  async function seedUserDoc(uid: string) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(doc(adminDb, 'userProgress', uid), {
        ownerId: uid,
        knownIds: ['口'],
        knownUpdatedAt: 1000,
        theme: 'light',
        highlightRadical: true,
        flashcardIndex: 0,
        createdAt: Timestamp.fromMillis(1000),
        updatedAt: Timestamp.fromMillis(1000),
      });
    });
  }

  async function seedUserProfile(uid: string, email: string) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(doc(adminDb, 'users', uid), {
        uid,
        email,
        displayName: 'Seed User',
        photoURL: '',
        knownCount: 10,
        quizCompletedCount: 2,
        totalQuizCorrect: 16,
        totalQuizQuestions: 20,
        lastViewMode: 'catalog',
        createdAt: Timestamp.fromMillis(1000),
        updatedAt: Timestamp.fromMillis(1000),
        lastActiveAt: Timestamp.fromMillis(1000),
      });
    });
  }

  async function seedActivityLog(logId: string, uid: string, email: string) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(doc(adminDb, 'activityLogs', logId), {
        uid,
        email,
        displayName: 'Seed User',
        action: 'quiz_complete',
        detail: 'Selesai kuis Kanji → Bushu (8/10)',
        knownCount: 10,
        quizCorrect: 8,
        quizTotal: 10,
        createdAt: Timestamp.fromMillis(2000),
      });
    });
  }

  async function seedAdminRole(uid: string, email: string) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(doc(adminDb, 'adminRoles', uid), {
        userId: uid,
        email,
        displayName: 'Delegated Admin',
        role: 'admin',
        grantedBy: SUPERADMIN_UID,
        createdAt: Timestamp.fromMillis(1000),
        updatedAt: Timestamp.fromMillis(1000),
      });
    });
  }

  it('denies unauthenticated get, list, and create on userProgress', async () => {
    await seedUserDoc('alice_123');
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    await assertFails(getDoc(doc(unauthDb, 'userProgress', 'alice_123')));
    await assertFails(getDocs(collection(unauthDb, 'userProgress')));
    await assertFails(
      setDoc(doc(unauthDb, 'userProgress', 'alice_123'), buildValidCreatePayload('alice_123')),
    );
  });

  it('denies authenticated users with unverified email on userProgress', async () => {
    await seedUserDoc('alice_123');
    const unverifiedDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: false })
      .firestore();

    await assertFails(getDoc(doc(unverifiedDb, 'userProgress', 'alice_123')));
    await assertFails(
      setDoc(doc(unverifiedDb, 'userProgress', 'alice_123'), buildValidCreatePayload('alice_123')),
    );
  });

  it('denies collection list queries on userProgress even for verified users', async () => {
    await seedUserDoc('alice_123');
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();

    await assertFails(getDocs(collection(aliceDb, 'userProgress')));
  });

  it('denies reading, creating, updating, or deleting another userProgress document', async () => {
    await seedUserDoc('bob_456');
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();

    await assertFails(getDoc(doc(aliceDb, 'userProgress', 'bob_456')));
    await assertFails(
      setDoc(doc(aliceDb, 'userProgress', 'bob_456'), buildValidCreatePayload('bob_456')),
    );
    await assertFails(
      updateDoc(doc(aliceDb, 'userProgress', 'bob_456'), {
        knownIds: ['口'],
        knownUpdatedAt: 2000,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(aliceDb, 'userProgress', 'bob_456')));
  });

  it('denies create on userProgress with spoofed ownerId, extra fields, fake timestamps, or bad types', async () => {
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();
    const aliceDoc = doc(aliceDb, 'userProgress', 'alice_123');

    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('bob_456')));
    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('alice_123', { isAdmin: true })));
    await assertFails(
      setDoc(
        aliceDoc,
        buildValidCreatePayload('alice_123', { createdAt: Timestamp.fromMillis(12345) }),
      ),
    );
    await assertFails(
      setDoc(
        aliceDoc,
        buildValidCreatePayload('alice_123', { updatedAt: Timestamp.fromMillis(12345) }),
      ),
    );
    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('alice_123', { knownUpdatedAt: -1 })));
    await assertFails(
      setDoc(aliceDoc, buildValidCreatePayload('alice_123', { knownIds: ['口', 123] })),
    );
  });

  it('allows valid create, get, update, and delete on userProgress by verified owner', async () => {
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();
    const aliceDoc = doc(aliceDb, 'userProgress', 'alice_123');

    await assertSucceeds(setDoc(aliceDoc, buildValidCreatePayload('alice_123')));
    await assertSucceeds(getDoc(aliceDoc));

    await assertSucceeds(
      updateDoc(aliceDoc, {
        knownIds: ['口', '水', '木'],
        knownUpdatedAt: 1734123499999,
        theme: 'dark',
        highlightRadical: false,
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(deleteDoc(aliceDoc));
  });

  it('denies update on userProgress that mutates ownerId, createdAt, flashcardIndex, or uses fake updatedAt', async () => {
    await seedUserDoc('alice_123');
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();
    const aliceDoc = doc(aliceDb, 'userProgress', 'alice_123');

    await assertFails(
      updateDoc(aliceDoc, {
        ownerId: 'bob_456',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(aliceDoc, {
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(aliceDoc, {
        flashcardIndex: 5,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(aliceDoc, {
        knownIds: ['水'],
        knownUpdatedAt: 2000,
        updatedAt: Timestamp.fromMillis(2000),
      }),
    );
  });

  it('allows theme-only update on legacy userProgress doc when knownUpdatedAt is added', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(doc(adminDb, 'userProgress', 'alice_123'), {
        ownerId: 'alice_123',
        knownIds: ['口'],
        theme: 'light',
        highlightRadical: true,
        flashcardIndex: 0,
        createdAt: Timestamp.fromMillis(1000),
        updatedAt: Timestamp.fromMillis(1000),
      });
    });

    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();
    const aliceDoc = doc(aliceDb, 'userProgress', 'alice_123');

    await assertSucceeds(
      updateDoc(aliceDoc, {
        theme: 'dark',
        knownUpdatedAt: 1734123456789,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('denies negative or non-integer knownUpdatedAt on userProgress', async () => {
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();
    const aliceDoc = doc(aliceDb, 'userProgress', 'alice_123');

    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('alice_123', { knownUpdatedAt: -10 })));
    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('alice_123', { knownUpdatedAt: 1234.5 })));
    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('alice_123', { knownUpdatedAt: '1234' })));

    await seedUserDoc('alice_123');

    await assertFails(
      updateDoc(aliceDoc, {
        knownIds: ['口', '水'],
        knownUpdatedAt: -1,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(aliceDoc, {
        knownIds: ['口', '水'],
        knownUpdatedAt: 2000.75,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('enforces RBAC on /users: owner manages own profile, admins can list/read, regular users blocked from PII & role escalation', async () => {
    await seedUserProfile('bob_456', 'bob@example.com');
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();

    // Regular user can create & read their own profile
    await assertSucceeds(
      setDoc(
        doc(aliceDb, 'users', 'alice_123'),
        buildValidUserProfilePayload('alice_123', 'alice@example.com'),
      ),
    );
    await assertSucceeds(getDoc(doc(aliceDb, 'users', 'alice_123')));

    // Regular user cannot update with ghost role field or spoofed email
    await assertFails(
      setDoc(
        doc(aliceDb, 'users', 'alice_123'),
        buildValidUserProfilePayload('alice_123', 'alice@example.com', { role: 'superadmin' }),
      ),
    );
    await assertFails(
      updateDoc(doc(aliceDb, 'users', 'alice_123'), {
        email: 'spoof@example.com',
        updatedAt: serverTimestamp(),
        lastActiveAt: serverTimestamp(),
      }),
    );

    // Regular user cannot read another user's profile or list /users
    await assertFails(getDoc(doc(aliceDb, 'users', 'bob_456')));
    await assertFails(getDocs(collection(aliceDb, 'users')));

    // Valid owner update succeeds
    await assertSucceeds(
      updateDoc(doc(aliceDb, 'users', 'alice_123'), {
        knownCount: 12,
        lastViewMode: 'flashcard',
        updatedAt: serverTimestamp(),
        lastActiveAt: serverTimestamp(),
      }),
    );

    // Verified superadmin can read and list all /users
    const superAdminDb = testEnv
      .authenticatedContext(SUPERADMIN_UID, { email: SUPERADMIN_EMAIL, email_verified: true })
      .firestore();
    await assertSucceeds(getDoc(doc(superAdminDb, 'users', 'bob_456')));
    await assertSucceeds(getDocs(collection(superAdminDb, 'users')));

    // Unverified superadmin email spoof is strictly DENIED
    const spoofedSuperAdminDb = testEnv
      .authenticatedContext('attacker_999', { email: SUPERADMIN_EMAIL, email_verified: false })
      .firestore();
    await assertFails(getDocs(collection(spoofedSuperAdminDb, 'users')));
    await assertFails(getDoc(doc(spoofedSuperAdminDb, 'users', 'bob_456')));
  });

  it('enforces RBAC on /activityLogs: append-only for owners, readable only by admins, role_change restricted to superadmin', async () => {
    await seedActivityLog('log_001', 'bob_456', 'bob@example.com');
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();

    // Regular user can append their own login/quiz log
    await assertSucceeds(
      setDoc(
        doc(aliceDb, 'activityLogs', 'log_alice_1'),
        buildValidActivityLogPayload('alice_123', 'alice@example.com'),
      ),
    );

    // Regular user cannot spoof uid/email or forge role_change log
    await assertFails(
      setDoc(
        doc(aliceDb, 'activityLogs', 'log_alice_spoof'),
        buildValidActivityLogPayload('bob_456', 'alice@example.com'),
      ),
    );
    await assertFails(
      setDoc(
        doc(aliceDb, 'activityLogs', 'log_alice_role'),
        buildValidActivityLogPayload('alice_123', 'alice@example.com', { action: 'role_change' }),
      ),
    );

    // Regular user cannot read, list, update, or delete activity logs
    await assertFails(getDoc(doc(aliceDb, 'activityLogs', 'log_001')));
    await assertFails(getDocs(collection(aliceDb, 'activityLogs')));
    await assertFails(
      updateDoc(doc(aliceDb, 'activityLogs', 'log_alice_1'), { detail: 'tampered' }),
    );
    await assertFails(deleteDoc(doc(aliceDb, 'activityLogs', 'log_alice_1')));

    // Superadmin can list logs, write role_change logs, and delete logs, but cannot update immutable logs
    const superAdminDb = testEnv
      .authenticatedContext(SUPERADMIN_UID, { email: SUPERADMIN_EMAIL, email_verified: true })
      .firestore();
    await assertSucceeds(getDocs(collection(superAdminDb, 'activityLogs')));
    await assertSucceeds(
      setDoc(
        doc(superAdminDb, 'activityLogs', 'log_role_1'),
        buildValidActivityLogPayload(SUPERADMIN_UID, SUPERADMIN_EMAIL, { action: 'role_change' }),
      ),
    );
    await assertFails(
      updateDoc(doc(superAdminDb, 'activityLogs', 'log_001'), { detail: 'tampered' }),
    );
    await assertSucceeds(deleteDoc(doc(superAdminDb, 'activityLogs', 'log_001')));
  });

  it('enforces superadmin-only writes on /adminRoles and grants read-only monitoring to delegated admins', async () => {
    await seedUserProfile('bob_456', 'bob@example.com');
    await seedActivityLog('log_002', 'bob_456', 'bob@example.com');

    const superAdminDb = testEnv
      .authenticatedContext(SUPERADMIN_UID, { email: SUPERADMIN_EMAIL, email_verified: true })
      .firestore();
    const modDb = testEnv
      .authenticatedContext('mod_789', { email: 'moderator@example.com', email_verified: true })
      .firestore();
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();

    // Regular user cannot self-grant admin role or list adminRoles
    await assertFails(
      setDoc(
        doc(aliceDb, 'adminRoles', 'alice_123'),
        buildValidAdminRolePayload('alice_123', 'alice_123'),
      ),
    );
    await assertFails(getDocs(collection(aliceDb, 'adminRoles')));

    // Superadmin grants admin role to mod_789
    await assertSucceeds(
      setDoc(
        doc(superAdminDb, 'adminRoles', 'mod_789'),
        buildValidAdminRolePayload('mod_789', SUPERADMIN_UID),
      ),
    );

    // Delegated admin can read their own adminRole doc, and can monitor /users & /activityLogs
    await assertSucceeds(getDoc(doc(modDb, 'adminRoles', 'mod_789')));
    await assertSucceeds(getDocs(collection(modDb, 'users')));
    await assertSucceeds(getDocs(collection(modDb, 'activityLogs')));

    // Delegated admin CANNOT promote others, list /adminRoles, or delete logs
    await assertFails(getDocs(collection(modDb, 'adminRoles')));
    await assertFails(
      setDoc(
        doc(modDb, 'adminRoles', 'alice_123'),
        buildValidAdminRolePayload('alice_123', 'mod_789'),
      ),
    );
    await assertFails(deleteDoc(doc(modDb, 'activityLogs', 'log_002')));

    // Superadmin revokes admin role; access is synchronously revoked
    await seedAdminRole('mod_789', 'moderator@example.com');
    await assertSucceeds(deleteDoc(doc(superAdminDb, 'adminRoles', 'mod_789')));
    await assertFails(getDocs(collection(modDb, 'users')));
    await assertFails(getDocs(collection(modDb, 'activityLogs')));
  });
});
