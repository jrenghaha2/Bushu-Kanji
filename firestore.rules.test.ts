import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';

/**
 * Mirrors and verifies the Firestore rules invariants and "Dirty Dozen"
 * adversarial payloads documented in security_spec.md against firestore.rules.
 */
const rulesSource = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

interface MockAuth {
  uid: string;
  email_verified: boolean;
}

const VALID_ID_RE = /^[a-zA-Z0-9_\-]+$/;
const ALLOWED_KEYS = [
  'ownerId',
  'knownIds',
  'theme',
  'highlightRadical',
  'flashcardIndex',
  'createdAt',
  'updatedAt',
];
const SERVER_TIME = '__SERVER_TIME__';

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_RE.test(id);
}

function isValidPayload(data: Record<string, unknown>, auth: MockAuth | null, userId: string): boolean {
  if (!auth || !auth.email_verified) return false;
  if (!isValidId(userId) || auth.uid !== userId) return false;
  const keys = Object.keys(data);
  if (!ALLOWED_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => ALLOWED_KEYS.includes(k))) return false;
  if (!isValidId(data.ownerId) || data.ownerId !== auth.uid || data.ownerId !== userId) return false;
  if (!Array.isArray(data.knownIds) || data.knownIds.length > 211) return false;
  if (
    data.knownIds.length > 0 &&
    (typeof data.knownIds[0] !== 'string' ||
      data.knownIds[0].length < 1 ||
      data.knownIds[0].length > 16)
  ) {
    return false;
  }
  if (data.theme !== 'light' && data.theme !== 'dark') return false;
  if (typeof data.highlightRadical !== 'boolean') return false;
  if (
    typeof data.flashcardIndex !== 'number' ||
    !Number.isInteger(data.flashcardIndex) ||
    data.flashcardIndex < 0 ||
    data.flashcardIndex > 211
  ) {
    return false;
  }
  return typeof data.createdAt === 'string' && typeof data.updatedAt === 'string';
}

function evaluateCreate(auth: MockAuth | null, userId: string, data: Record<string, unknown>): boolean {
  return (
    isValidPayload(data, auth, userId) &&
    data.createdAt === SERVER_TIME &&
    data.updatedAt === SERVER_TIME
  );
}

function evaluateUpdate(
  auth: MockAuth | null,
  userId: string,
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>,
): boolean {
  if (!isValidPayload(incoming, auth, userId)) return false;
  if (incoming.ownerId !== existing.ownerId) return false;
  if (incoming.createdAt !== existing.createdAt) return false;
  if (incoming.updatedAt !== SERVER_TIME) return false;
  const changed = Object.keys(incoming).filter((k) => incoming[k] !== existing[k]);
  const allowedActionKeys = new Set([
    'knownIds',
    'theme',
    'highlightRadical',
    'flashcardIndex',
    'updatedAt',
  ]);
  return changed.every((k) => allowedActionKeys.has(k));
}

describe('firestore.rules static hardening checks', () => {
  it('enforces rules_version 2, default-deny catch-all, and owner-only access', () => {
    assert.match(rulesSource, /rules_version\s*=\s*'2';/);
    assert.match(rulesSource, /match\s+\/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;/);
    assert.match(rulesSource, /match\s+\/userProgress\/\{userId\}/);
    assert.match(rulesSource, /allow list:\s*if false;/);
    assert.match(rulesSource, /request\.auth\.token\.email_verified\s*==\s*true/);
    assert.match(rulesSource, /listVal\.size\(\)\s*<=\s*211/);
    assert.match(rulesSource, /incoming\(\)\.ownerId\s*==\s*existing\(\)\.ownerId/);
    assert.match(rulesSource, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
    assert.match(rulesSource, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  });
});

describe('Dirty Dozen adversarial payload tests (PERMISSION_DENIED)', () => {
  const userA: MockAuth = { uid: 'user_A_123', email_verified: true };
  const unverifiedA: MockAuth = { uid: 'user_A_123', email_verified: false };
  const validDoc: Record<string, unknown> = {
    ownerId: 'user_A_123',
    knownIds: ['口', '日'],
    theme: 'dark',
    highlightRadical: true,
    flashcardIndex: 2,
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  };

  it('allows valid verified owner create and update', () => {
    assert.equal(evaluateCreate(userA, 'user_A_123', validDoc), true);
    assert.equal(
      evaluateUpdate(userA, 'user_A_123', validDoc, { ...validDoc, knownIds: ['口', '日', '木'] }),
      true,
    );
  });

  it('rejects unverified email, spoofed ownerId, ghost fields, immutable tampering, forged timestamps, array flood, value poisoning, and bad path IDs', () => {
    // 1. Unauthenticated create
    assert.equal(evaluateCreate(null, 'user_A_123', validDoc), false);
    // 2. Unverified email write
    assert.equal(evaluateCreate(unverifiedA, 'user_A_123', validDoc), false);
    // 3. Identity spoofing on create
    assert.equal(evaluateCreate(userA, 'user_A_123', { ...validDoc, ownerId: 'user_B_456' }), false);
    // 4. Cross-user path write
    assert.equal(evaluateCreate(userA, 'user_B_456', { ...validDoc, ownerId: 'user_B_456' }), false);
    // 5. Shadow / ghost field injection
    assert.equal(evaluateCreate(userA, 'user_A_123', { ...validDoc, isAdmin: true }), false);
    // 6. Owner reassignment on update
    assert.equal(
      evaluateUpdate(userA, 'user_A_123', validDoc, { ...validDoc, ownerId: 'user_B_456' }),
      false,
    );
    // 7. Immutable createdAt tampering
    assert.equal(
      evaluateUpdate(userA, 'user_A_123', validDoc, { ...validDoc, createdAt: '2020-01-01' }),
      false,
    );
    // 8. Client-forged updatedAt
    assert.equal(
      evaluateUpdate(userA, 'user_A_123', validDoc, { ...validDoc, updatedAt: '2026-01-01' }),
      false,
    );
    // 9. Array flood (> 211 items)
    assert.equal(
      evaluateUpdate(userA, 'user_A_123', validDoc, {
        ...validDoc,
        knownIds: Array.from({ length: 212 }, (_, i) => `r${i}`),
      }),
      false,
    );
    // 10. Value poisoning (invalid theme & non-string knownIds element)
    assert.equal(
      evaluateUpdate(userA, 'user_A_123', validDoc, { ...validDoc, theme: 'neon' }),
      false,
    );
    assert.equal(
      evaluateUpdate(userA, 'user_A_123', validDoc, { ...validDoc, knownIds: [12345] }),
      false,
    );
    // 11. Path ID poisoning
    assert.equal(evaluateCreate(userA, 'bad$id with spaces', validDoc), false);
  });
});
