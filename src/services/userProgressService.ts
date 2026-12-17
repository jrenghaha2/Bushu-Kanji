import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { ThemeMode } from '../types/bushu';
import { MAX_KNOWN_IDS, sanitizeKnownIds } from '../utils/bushuLogic';

const COLLECTION_NAME = 'userProgress';
const VALID_UID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export interface CloudUserProgress {
  ownerId: string;
  knownIds: string[];
  knownUpdatedAt: number;
  theme: ThemeMode;
  highlightRadical: boolean;
}

export interface SaveProgressInput {
  knownIds: string[];
  knownUpdatedAt: number;
  theme: ThemeMode;
  highlightRadical: boolean;
}

function assertValidUid(uid: string): void {
  if (!uid || uid.length > 128 || !VALID_UID_PATTERN.test(uid)) {
    throw new Error('Invalid Firebase UID format');
  }
}

function sanitizeKnownUpdatedAt(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.floor(value);
  }
  return 0;
}

export function normalizeCloudPayload(
  uid: string,
  input: SaveProgressInput,
  validIds: ReadonlySet<string>,
): CloudUserProgress {
  assertValidUid(uid);
  const safeKnownIds = sanitizeKnownIds(input.knownIds, validIds).slice(0, MAX_KNOWN_IDS);
  const safeKnownUpdatedAt = sanitizeKnownUpdatedAt(input.knownUpdatedAt);
  const safeTheme: ThemeMode = input.theme === 'dark' ? 'dark' : 'light';
  const safeHighlight = Boolean(input.highlightRadical);

  return {
    ownerId: uid,
    knownIds: safeKnownIds,
    knownUpdatedAt: safeKnownUpdatedAt,
    theme: safeTheme,
    highlightRadical: safeHighlight,
  };
}

export function isNotFoundFirestoreError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  if ('code' in error && (error as { code?: unknown }).code === 'not-found') {
    return true;
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return msg.includes('not-found') || msg.includes('no document to update');
  }
  return false;
}

export function subscribeUserProgress(
  uid: string,
  validIds: ReadonlySet<string>,
  onUpdate: (cloudData: CloudUserProgress | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  assertValidUid(uid);
  const docPath = `${COLLECTION_NAME}/${uid}`;
  const docRef = doc(db, COLLECTION_NAME, uid);

  return onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onUpdate(null);
        return;
      }
      const raw = snapshot.data() as Record<string, unknown>;
      const normalized = normalizeCloudPayload(
        uid,
        {
          knownIds: Array.isArray(raw.knownIds) ? (raw.knownIds as string[]) : [],
          knownUpdatedAt: sanitizeKnownUpdatedAt(raw.knownUpdatedAt),
          theme: raw.theme === 'dark' ? 'dark' : 'light',
          highlightRadical: typeof raw.highlightRadical === 'boolean' ? raw.highlightRadical : true,
        },
        validIds,
      );
      onUpdate(normalized);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    },
  );
}

export async function createUserProgress(
  uid: string,
  input: SaveProgressInput,
  validIds: ReadonlySet<string>,
): Promise<void> {
  const payload = normalizeCloudPayload(uid, input, validIds);
  const docPath = `${COLLECTION_NAME}/${uid}`;
  try {
    await setDoc(doc(db, COLLECTION_NAME, uid), {
      ownerId: payload.ownerId,
      knownIds: payload.knownIds,
      knownUpdatedAt: payload.knownUpdatedAt,
      theme: payload.theme,
      highlightRadical: payload.highlightRadical,
      flashcardIndex: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateUserProgress(
  uid: string,
  input: SaveProgressInput,
  validIds: ReadonlySet<string>,
): Promise<void> {
  const payload = normalizeCloudPayload(uid, input, validIds);
  const docPath = `${COLLECTION_NAME}/${uid}`;
  try {
    await updateDoc(doc(db, COLLECTION_NAME, uid), {
      knownIds: payload.knownIds,
      knownUpdatedAt: payload.knownUpdatedAt,
      theme: payload.theme,
      highlightRadical: payload.highlightRadical,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}
