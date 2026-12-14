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

describe('Firestore security rules (/userProgress/{userId})', () => {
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

  it('denies unauthenticated get, list, and create', async () => {
    await seedUserDoc('alice_123');
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    await assertFails(getDoc(doc(unauthDb, 'userProgress', 'alice_123')));
    await assertFails(getDocs(collection(unauthDb, 'userProgress')));
    await assertFails(
      setDoc(doc(unauthDb, 'userProgress', 'alice_123'), buildValidCreatePayload('alice_123')),
    );
  });

  it('denies authenticated users with unverified email', async () => {
    await seedUserDoc('alice_123');
    const unverifiedDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: false })
      .firestore();

    await assertFails(getDoc(doc(unverifiedDb, 'userProgress', 'alice_123')));
    await assertFails(
      setDoc(doc(unverifiedDb, 'userProgress', 'alice_123'), buildValidCreatePayload('alice_123')),
    );
  });

  it('denies collection list queries even for verified users', async () => {
    await seedUserDoc('alice_123');
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();

    await assertFails(getDocs(collection(aliceDb, 'userProgress')));
  });

  it('denies reading, creating, updating, or deleting another user document', async () => {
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

  it('denies create with spoofed ownerId, extra fields, fake createdAt, or fake updatedAt', async () => {
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();
    const aliceDoc = doc(aliceDb, 'userProgress', 'alice_123');

    // Spoofed ownerId
    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('bob_456')));

    // Extra unauthorized field
    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('alice_123', { isAdmin: true })));

    // Fake client-supplied createdAt
    await assertFails(
      setDoc(
        aliceDoc,
        buildValidCreatePayload('alice_123', { createdAt: Timestamp.fromMillis(12345) }),
      ),
    );

    // Fake client-supplied updatedAt
    await assertFails(
      setDoc(
        aliceDoc,
        buildValidCreatePayload('alice_123', { updatedAt: Timestamp.fromMillis(12345) }),
      ),
    );

    // Invalid knownUpdatedAt (negative)
    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('alice_123', { knownUpdatedAt: -1 })));

    // Invalid knownIds element at boundary index
    await assertFails(
      setDoc(aliceDoc, buildValidCreatePayload('alice_123', { knownIds: ['口', 123] })),
    );
  });

  it('allows valid create, get, update, and delete by verified owner', async () => {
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

  it('denies update that mutates ownerId, createdAt, flashcardIndex, or uses fake updatedAt', async () => {
    await seedUserDoc('alice_123');
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();
    const aliceDoc = doc(aliceDb, 'userProgress', 'alice_123');

    // Mutate ownerId
    await assertFails(
      updateDoc(aliceDoc, {
        ownerId: 'bob_456',
        updatedAt: serverTimestamp(),
      }),
    );

    // Mutate createdAt
    await assertFails(
      updateDoc(aliceDoc, {
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Mutate flashcardIndex (local-only)
    await assertFails(
      updateDoc(aliceDoc, {
        flashcardIndex: 5,
        updatedAt: serverTimestamp(),
      }),
    );

    // Fake updatedAt (not request.time)
    await assertFails(
      updateDoc(aliceDoc, {
        knownIds: ['水'],
        knownUpdatedAt: 2000,
        updatedAt: Timestamp.fromMillis(2000),
      }),
    );
  });

  it('allows theme-only update on a legacy document lacking knownUpdatedAt when knownUpdatedAt is added', async () => {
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

  it('denies create or update with negative or non-integer knownUpdatedAt', async () => {
    const aliceDb = testEnv
      .authenticatedContext('alice_123', { email: 'alice@example.com', email_verified: true })
      .firestore();
    const aliceDoc = doc(aliceDb, 'userProgress', 'alice_123');

    // Negative integer on create
    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('alice_123', { knownUpdatedAt: -10 })));
    // Non-integer float on create
    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('alice_123', { knownUpdatedAt: 1234.5 })));
    // Non-numeric string on create
    await assertFails(setDoc(aliceDoc, buildValidCreatePayload('alice_123', { knownUpdatedAt: '1234' })));

    await seedUserDoc('alice_123');

    // Negative integer on update
    await assertFails(
      updateDoc(aliceDoc, {
        knownIds: ['口', '水'],
        knownUpdatedAt: -1,
        updatedAt: serverTimestamp(),
      }),
    );
    // Non-integer float on update
    await assertFails(
      updateDoc(aliceDoc, {
        knownIds: ['口', '水'],
        knownUpdatedAt: 2000.75,
        updatedAt: serverTimestamp(),
      }),
    );
  });
});
