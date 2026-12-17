import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowUp, RotateCcw } from 'lucide-react';
import { BUSHU_ITEMS } from './data/bushuData';
import { usePersistedBushuState } from './hooks/usePersistedBushuState';
import { auth, googleProvider } from './lib/firebase';
import {
  createUserProgress,
  isNotFoundFirestoreError,
  subscribeUserProgress,
  updateUserProgress,
} from './services/userProgressService';
import {
  fetchIsDelegatedAdmin,
  recordActivityLog,
  recordUserQuizCompletion,
  syncUserKnownActivity,
  syncUserSessionProfile,
} from './services/adminActivityService';
import { Header } from './components/Header';
import { ControlBar } from './components/ControlBar';
import { BushuCard } from './components/BushuCard';
import { BushuDetailModal } from './components/BushuDetailModal';
import { ProgressMenuModal } from './components/ProgressMenuModal';
import { FlashcardView } from './components/FlashcardView';
import { QuizView, type QuizCompletionEvent } from './components/QuizView';
import { AdminView } from './components/AdminView';
import type { UserRole, ViewMode } from './types/bushu';
import { isAdminRole, isSuperAdminEmail, resolveUserRole } from './utils/adminLogic';
import {
  buildSyncSignature,
  clampScrollY,
  computeProgress,
  computeTierCounts,
  filterBushuItems,
  getAdjacentId,
  LINKED_UID_STORAGE_KEY,
  resolveInitialKnownSync,
  shouldApplyLiveCloudUpdate,
} from './utils/bushuLogic';

const VALID_IDS = new Set(BUSHU_ITEMS.map((it) => it.id));
const ITEM_MAP = new Map(BUSHU_ITEMS.map((it) => [it.id, it]));
const TIER_COUNTS = computeTierCounts(BUSHU_ITEMS);

function readLinkedUid(): string | null {
  try {
    return window.localStorage.getItem(LINKED_UID_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeLinkedUid(uid: string): void {
  try {
    window.localStorage.setItem(LINKED_UID_STORAGE_KEY, uid);
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

function clearLinkedUid(): void {
  try {
    window.localStorage.removeItem(LINKED_UID_STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export default function App() {
  const {
    state,
    stateRef,
    toggleTheme,
    setViewMode,
    updateFilters,
    resetFilters,
    toggleKnown,
    clearKnown,
    setFlashcardIndex,
    toggleHighlightRadical,
    saveCatalogScrollY,
    getSavedCatalogScrollY,
    applyCloudSync,
  } = usePersistedBushuState(VALID_IDS);

  const [activeBushuId, setActiveBushuId] = useState<string | null>(null);
  const [progressMenuOpen, setProgressMenuOpen] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);

  // Firebase Auth, RBAC & Cloud Sync state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<UserRole>('user');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);

  const hasCloudDocRef = useRef(false);
  const initialCloudSyncedRef = useRef(false);
  const lastSyncedSignatureRef = useRef('');
  const cloudSaveTimerRef = useRef<number | null>(null);
  const writeGenerationRef = useRef(0);
  const loggedSessionUidRef = useRef<string | null>(null);
  const lastSyncedKnownCountRef = useRef<number | null>(null);

  const isAnyOverlayOpen = activeBushuId !== null || progressMenuOpen;

  // Refs for rock-solid scroll & focus preservation across modal open/close and view switches
  const savedOverlayScrollYRef = useRef<number>(getSavedCatalogScrollY());
  const lastTriggerElRef = useRef<HTMLElement | null>(null);
  const scrollSaveTimerRef = useRef<number | null>(null);

  const knownSet = useMemo(() => new Set(state.knownIds), [state.knownIds]);

  const filteredItems = useMemo(
    () => filterBushuItems(BUSHU_ITEMS, state.filters, knownSet),
    [state.filters, knownSet],
  );

  const progress = useMemo(
    () => computeProgress(BUSHU_ITEMS.length, state.knownIds.length),
    [state.knownIds.length],
  );

  // Auth readiness gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        hasCloudDocRef.current = false;
        initialCloudSyncedRef.current = false;
        lastSyncedSignatureRef.current = '';
        loggedSessionUidRef.current = null;
        lastSyncedKnownCountRef.current = null;
        clearLinkedUid();
        setUserRole('user');
        setCloudReady(false);
        setIsSyncingCloud(false);
      }
    });
    return unsubscribe;
  }, []);

  // Resolve user RBAC role (superadmin via verified email or delegated admin via /adminRoles/{uid})
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setUserRole('user');
      return;
    }
    if (isSuperAdminEmail(user.email, user.emailVerified)) {
      setUserRole('superadmin');
      return;
    }

    let cancelled = false;
    void fetchIsDelegatedAdmin(user.uid)
      .then((hasRoleDoc) => {
        if (!cancelled) {
          setUserRole(resolveUserRole(user.email, user.emailVerified, hasRoleDoc));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUserRole('user');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Once per signed-in session (after initial cloud sync settles), upsert /users/{uid} & log 'login'
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !cloudReady) return;
    if (loggedSessionUidRef.current === user.uid) return;
    loggedSessionUidRef.current = user.uid;

    const currentKnownCount = stateRef.current.knownIds.length;
    lastSyncedKnownCountRef.current = currentKnownCount;

    void syncUserSessionProfile(user, currentKnownCount, stateRef.current.viewMode).catch(() => {
      // Non-fatal: study flow must never be interrupted by telemetry failure
    });
    void recordActivityLog(user, {
      action: 'login',
      detail: 'Masuk dengan akun Google',
      knownCount: currentKnownCount,
    }).catch(() => {
      // Non-fatal
    });
  }, [authReady, user, cloudReady, stateRef]);

  // Subscribe to Firestore /userProgress/{uid} ONLY when auth is ready and user is signed in
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;

    hasCloudDocRef.current = false;
    initialCloudSyncedRef.current = false;
    lastSyncedSignatureRef.current = '';
    setCloudReady(false);
    setAuthError(null);

    const unsubscribe = subscribeUserProgress(
      uid,
      VALID_IDS,
      (cloudData) => {
        if (!initialCloudSyncedRef.current) {
          initialCloudSyncedRef.current = true;
          const isFirstLinkOnDevice = readLinkedUid() !== uid;
          if (!cloudData) {
            hasCloudDocRef.current = false;
            lastSyncedSignatureRef.current = '';
          } else {
            hasCloudDocRef.current = true;
            const resolution = resolveInitialKnownSync(
              {
                knownIds: stateRef.current.knownIds,
                knownUpdatedAt: stateRef.current.knownUpdatedAt,
              },
              {
                knownIds: cloudData.knownIds,
                knownUpdatedAt: cloudData.knownUpdatedAt,
              },
              VALID_IDS,
              Date.now(),
              isFirstLinkOnDevice,
            );
            const nextSyncedPayload = {
              knownIds: resolution.knownIds,
              knownUpdatedAt: resolution.knownUpdatedAt,
              theme: cloudData.theme,
              highlightRadical: cloudData.highlightRadical,
            };
            lastSyncedSignatureRef.current = resolution.shouldWriteToCloud
              ? ''
              : buildSyncSignature(nextSyncedPayload);
            applyCloudSync(nextSyncedPayload);
          }
          writeLinkedUid(uid);
          setCloudReady(true);
          return;
        }

        // Subsequent live updates from other tabs/devices — never write back inside onSnapshot
        if (!cloudData) {
          // Document was deleted remotely; reset flags so next change recreates it cleanly
          hasCloudDocRef.current = false;
          lastSyncedSignatureRef.current = '';
          return;
        }

        hasCloudDocRef.current = true;
        const localState = {
          knownIds: stateRef.current.knownIds,
          knownUpdatedAt: stateRef.current.knownUpdatedAt,
          theme: stateRef.current.theme,
          highlightRadical: stateRef.current.highlightRadical,
        };
        const cloudState = {
          knownIds: cloudData.knownIds,
          knownUpdatedAt: cloudData.knownUpdatedAt,
          theme: cloudData.theme,
          highlightRadical: cloudData.highlightRadical,
        };
        const localSig = buildSyncSignature(localState);
        const cloudSig = buildSyncSignature(cloudState);

        // Echo of our own write (identical to current local state): keep signature fresh without re-rendering
        if (cloudSig === localSig) {
          lastSyncedSignatureRef.current = cloudSig;
          return;
        }

        if (
          !shouldApplyLiveCloudUpdate(
            localState,
            cloudState,
            lastSyncedSignatureRef.current,
            buildSyncSignature,
          )
        ) {
          return;
        }

        lastSyncedSignatureRef.current = cloudSig;
        applyCloudSync(cloudState);
      },
      (err) => {
        console.error('Gagal menyinkronkan progres cloud:', err);
        setAuthError('Gagal menyinkronkan progres ke cloud. Progres lokal tetap aman.');
      },
    );

    return unsubscribe;
  }, [authReady, uid, applyCloudSync, stateRef]);

  // Debounced cloud persistence (>= 1s) skipping no-op writes; never writes on scroll, search, or flashcardIndex
  useEffect(() => {
    if (!authReady || !uid || !cloudReady) return;

    const payload = {
      knownIds: state.knownIds,
      knownUpdatedAt: state.knownUpdatedAt,
      theme: state.theme,
      highlightRadical: state.highlightRadical,
    };
    const nextSignature = buildSyncSignature(payload);
    if (nextSignature === lastSyncedSignatureRef.current) return;

    if (cloudSaveTimerRef.current !== null) {
      window.clearTimeout(cloudSaveTimerRef.current);
    }

    setIsSyncingCloud(true);
    const generation = ++writeGenerationRef.current;
    cloudSaveTimerRef.current = window.setTimeout(async () => {
      try {
        if (!hasCloudDocRef.current) {
          await createUserProgress(uid, payload, VALID_IDS);
          hasCloudDocRef.current = true;
        } else {
          try {
            await updateUserProgress(uid, payload, VALID_IDS);
          } catch (updateErr) {
            if (isNotFoundFirestoreError(updateErr)) {
              hasCloudDocRef.current = false;
              await createUserProgress(uid, payload, VALID_IDS);
              hasCloudDocRef.current = true;
            } else {
              throw updateErr;
            }
          }
        }
        if (generation === writeGenerationRef.current) {
          lastSyncedSignatureRef.current = nextSignature;
          const activeUser = auth.currentUser;
          if (activeUser && activeUser.emailVerified) {
            const nextCount = payload.knownIds.length;
            const prevCount = lastSyncedKnownCountRef.current;
            if (prevCount !== nextCount) {
              lastSyncedKnownCountRef.current = nextCount;
              void syncUserKnownActivity(activeUser, nextCount, stateRef.current.viewMode).catch(
                () => {},
              );
              if (prevCount !== null && nextCount > 0) {
                void recordActivityLog(activeUser, {
                  action: 'progress_sync',
                  detail: `Memperbarui hafalan (${prevCount} → ${nextCount} bushu)`,
                  knownCount: nextCount,
                }).catch(() => {});
              }
            }
          }
        }
        setAuthError(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('Quota exceeded')) {
          setAuthError('Kuota harian Firestore tercapai. Progres tetap tersimpan di perangkat ini.');
        } else {
          setAuthError('Sinkronisasi cloud tertunda. Progres lokal tetap tersimpan.');
        }
      } finally {
        if (generation === writeGenerationRef.current) {
          setIsSyncingCloud(false);
        }
      }
    }, 1000);

    return () => {
      if (cloudSaveTimerRef.current !== null) {
        window.clearTimeout(cloudSaveTimerRef.current);
        cloudSaveTimerRef.current = null;
      }
    };
  }, [
    authReady,
    uid,
    cloudReady,
    state.knownIds,
    state.knownUpdatedAt,
    state.theme,
    state.highlightRadical,
  ]);

  const handleSignIn = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // User dismissed popup intentionally
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup login diblokir browser. Izinkan popup untuk masuk dengan Google.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'Domain ini belum didaftarkan di Authorized Domains pada Firebase Console Authentication.',
        );
      } else {
        setAuthError('Gagal masuk dengan Google. Coba lagi beberapa saat.');
      }
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      clearLinkedUid();
    } catch {
      setAuthError('Gagal keluar dari akun.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  // 1. Disable browser's competing native scroll restoration and restore persisted catalog scroll on initial mount
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    const targetY = getSavedCatalogScrollY();
    if (stateRef.current.viewMode !== 'catalog' || targetY <= 0) return;

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let userScrolled = false;

    const onUserInputScroll = () => {
      userScrolled = true;
    };

    const applyScroll = () => {
      if (cancelled || userScrolled || stateRef.current.viewMode !== 'catalog') return;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (maxScroll <= 0) return;
      const clamped = clampScrollY(targetY, maxScroll);
      window.scrollTo({ top: clamped, behavior: 'instant' });
      setShowBackToTop(clamped > 480);
    };

    window.addEventListener('wheel', onUserInputScroll, { passive: true, once: true });
    window.addEventListener('touchstart', onUserInputScroll, { passive: true, once: true });

    applyScroll();
    raf1 = requestAnimationFrame(() => {
      applyScroll();
      raf2 = requestAnimationFrame(applyScroll);
    });

    const onLoad = () => applyScroll();
    if (document.readyState !== 'complete') {
      window.addEventListener('load', onLoad, { once: true });
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.removeEventListener('wheel', onUserInputScroll);
      window.removeEventListener('touchstart', onUserInputScroll);
      window.removeEventListener('load', onLoad);
    };
  }, [stateRef, getSavedCatalogScrollY]);

  // 2. Track & persist scrollY cleanly while browsing Catalog (paused whenever an overlay/menu is open!)
  useEffect(() => {
    if (state.viewMode !== 'catalog' || isAnyOverlayOpen) return;

    const flushScroll = () => {
      const y = clampScrollY(window.scrollY);
      saveCatalogScrollY(y);
      setShowBackToTop(y > 480);
    };

    const onScroll = () => {
      const y = clampScrollY(window.scrollY);
      setShowBackToTop(y > 480);
      if (scrollSaveTimerRef.current !== null) {
        window.clearTimeout(scrollSaveTimerRef.current);
      }
      scrollSaveTimerRef.current = window.setTimeout(() => {
        saveCatalogScrollY(y);
      }, 120);
    };

    const onPageHide = () => flushScroll();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushScroll();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (scrollSaveTimerRef.current !== null) {
        window.clearTimeout(scrollSaveTimerRef.current);
        scrollSaveTimerRef.current = null;
      }
    };
  }, [state.viewMode, isAnyOverlayOpen, saveCatalogScrollY]);

  // 3. Lock background scrolling via html overflow without shifting layout or resetting scrollY
  useEffect(() => {
    if (!isAnyOverlayOpen) return;
    const html = document.documentElement;
    const previousOverflow = html.style.overflow;
    html.style.overflow = 'hidden';

    return () => {
      html.style.overflow = previousOverflow;
    };
  }, [isAnyOverlayOpen]);

  // Helper to restore exact scrollY & focus (without scrolling!) when closing any menu/modal
  const restoreAfterOverlayClose = useCallback(() => {
    const targetY = savedOverlayScrollYRef.current;
    const triggerEl = lastTriggerElRef.current;
    lastTriggerElRef.current = null;

    window.scrollTo({ top: targetY, behavior: 'instant' });
    requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'instant' });
      if (triggerEl && triggerEl.isConnected) {
        triggerEl.focus({ preventScroll: true });
      }
      window.scrollTo({ top: targetY, behavior: 'instant' });
    });
  }, []);

  const handleOpenBushuModal = useCallback(
    (id: string, triggerEl: HTMLElement | null) => {
      const currentY = clampScrollY(window.scrollY);
      savedOverlayScrollYRef.current = currentY;
      lastTriggerElRef.current = triggerEl;
      if (stateRef.current.viewMode === 'catalog') {
        saveCatalogScrollY(currentY);
      }
      setActiveBushuId(id);
    },
    [saveCatalogScrollY, stateRef],
  );

  const handleCloseBushuModal = useCallback(() => {
    setActiveBushuId(null);
    restoreAfterOverlayClose();
  }, [restoreAfterOverlayClose]);

  const handleOpenProgressMenu = useCallback(
    (triggerEl: HTMLElement | null) => {
      const currentY = clampScrollY(window.scrollY);
      savedOverlayScrollYRef.current = currentY;
      lastTriggerElRef.current = triggerEl;
      if (stateRef.current.viewMode === 'catalog') {
        saveCatalogScrollY(currentY);
      }
      setProgressMenuOpen(true);
    },
    [saveCatalogScrollY, stateRef],
  );

  const handleCloseProgressMenu = useCallback(() => {
    setProgressMenuOpen(false);
    restoreAfterOverlayClose();
  }, [restoreAfterOverlayClose]);

  const handleScrollToTopFromMenu = useCallback(() => {
    savedOverlayScrollYRef.current = 0;
    saveCatalogScrollY(0);
    setProgressMenuOpen(false);
    lastTriggerElRef.current = null;
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, [saveCatalogScrollY]);

  const handleChangeView = useCallback(
    (nextMode: ViewMode) => {
      const currentMode = stateRef.current.viewMode;
      if (nextMode === currentMode) return;
      if (currentMode === 'catalog') {
        const y = clampScrollY(window.scrollY);
        setViewMode(nextMode, y);
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: 'instant' });
        });
      } else if (nextMode === 'catalog') {
        const savedY = getSavedCatalogScrollY();
        setViewMode(nextMode);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            window.scrollTo({ top: savedY, behavior: 'instant' });
          });
        });
      } else {
        setViewMode(nextMode);
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: 'instant' });
        });
      }
    },
    [setViewMode, stateRef, getSavedCatalogScrollY],
  );

  const handleToggleShuffle = useCallback(() => {
    updateFilters({
      shuffleSeed:
        stateRef.current.filters.shuffleSeed === null ? (Date.now() & 0x7fffffff) || 1 : null,
    });
  }, [updateFilters, stateRef]);

  const handleReshuffleFlashcard = useCallback(() => {
    updateFilters({
      shuffleSeed: ((Date.now() ^ Math.floor(Math.random() * 100000)) & 0x7fffffff) || 1,
    });
  }, [updateFilters]);

  const handleClearKnown = useCallback(() => {
    const previousCount = stateRef.current.knownIds.length;
    clearKnown();
    lastSyncedKnownCountRef.current = 0;
    const activeUser = auth.currentUser;
    if (activeUser && activeUser.emailVerified && previousCount > 0) {
      void syncUserKnownActivity(activeUser, 0, stateRef.current.viewMode).catch(() => {});
      void recordActivityLog(activeUser, {
        action: 'progress_reset',
        detail: `Mereset ${previousCount} tanda hafalan`,
        knownCount: 0,
      }).catch(() => {});
    }
  }, [clearKnown, stateRef]);

  const handleQuizCompleted = useCallback(
    (event: QuizCompletionEvent) => {
      const activeUser = auth.currentUser;
      if (!activeUser || !activeUser.emailVerified) return;
      void recordUserQuizCompletion(
        activeUser,
        {
          modeLabel: event.modeLabel,
          correct: event.correct,
          total: event.total,
          accuracyPercent: event.accuracyPercent,
        },
        stateRef.current.knownIds.length,
      ).catch(() => {});
    },
    [stateRef],
  );

  const handleOpenAdminFromMenu = useCallback(() => {
    setProgressMenuOpen(false);
    lastTriggerElRef.current = null;
    handleChangeView('admin');
  }, [handleChangeView]);

  const canAccessAdmin = isAdminRole(userRole) && user !== null;
  const effectiveViewMode: ViewMode =
    state.viewMode === 'admin' && !canAccessAdmin ? 'catalog' : state.viewMode;

  const activeBushuItem = activeBushuId ? (ITEM_MAP.get(activeBushuId) ?? null) : null;
  const activeDeckIndex = activeBushuId
    ? filteredItems.findIndex((it) => it.id === activeBushuId)
    : -1;
  const prevId = activeBushuId ? getAdjacentId(filteredItems, activeBushuId, -1) : null;
  const nextId = activeBushuId ? getAdjacentId(filteredItems, activeBushuId, 1) : null;

  return (
    <div className="studio-canvas min-h-screen text-[#111A17] transition-colors dark:text-[#EFF4F2]">
      <div
        aria-hidden={isAnyOverlayOpen || undefined}
        inert={isAnyOverlayOpen || undefined}
      >
        <Header
          viewMode={effectiveViewMode}
          onChangeView={handleChangeView}
          theme={state.theme}
          onToggleTheme={toggleTheme}
          onOpenProgressMenu={handleOpenProgressMenu}
          knownCount={progress.known}
          totalCount={progress.total}
          user={user}
          userRole={userRole}
          authReady={authReady}
          authBusy={authBusy}
          onSignIn={handleSignIn}
        />

        <main>
          {effectiveViewMode !== 'admin' && (
            <ControlBar
              compact={effectiveViewMode !== 'catalog'}
              suspendShortcuts={isAnyOverlayOpen}
              filters={state.filters}
              tierCounts={TIER_COUNTS}
              visibleCount={filteredItems.length}
              totalCount={BUSHU_ITEMS.length}
              knownCount={progress.known}
              progressPercent={progress.percent}
              onChangeTier={(tier) => updateFilters({ tier })}
              onChangeSearch={(search) => updateFilters({ search })}
              onToggleHot={() => updateFilters({ onlyHot: !state.filters.onlyHot })}
              onToggleUnknown={() => updateFilters({ onlyUnknown: !state.filters.onlyUnknown })}
              onToggleShuffle={handleToggleShuffle}
              onResetFilters={resetFilters}
            />
          )}

          {effectiveViewMode === 'admin' && user && canAccessAdmin ? (
            <AdminView
              currentUser={user}
              currentUserRole={userRole}
              currentKnownCount={progress.known}
              totalBushuCount={BUSHU_ITEMS.length}
            />
          ) : effectiveViewMode === 'catalog' ? (
            <section
              aria-label="Daftar kartu bushu kanji"
              className="mx-auto max-w-6xl px-3 pt-2 pb-20 sm:px-6"
            >
              {filteredItems.length > 0 ? (
                <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                  {filteredItems.map((item) => (
                    <BushuCard
                      key={item.id}
                      item={item}
                      isKnown={knownSet.has(item.id)}
                      highlightRadical={state.highlightRadical}
                      onOpen={handleOpenBushuModal}
                      onToggleKnown={toggleKnown}
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-3xl border border-[#DCE4E0] bg-white/90 px-6 py-16 text-center dark:border-[#24322E] dark:bg-[#141C1A]/90">
                  <p className="font-[var(--font-display)] text-lg font-bold text-[#111A17] dark:text-[#EFF4F2]">
                    Tidak ada bushu yang cocok
                  </p>
                  <p className="mt-1.5 text-sm text-[#5A6D67] dark:text-[#90A49E]">
                    Coba gunakan kata kunci lain atau hapus filter yang sedang aktif.
                  </p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56] dark:bg-[#2DD4BF] dark:text-[#071513]"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Tampilkan semua bushu</span>
                  </button>
                </div>
              )}
            </section>
          ) : effectiveViewMode === 'flashcard' ? (
            <FlashcardView
              items={filteredItems}
              currentIndex={state.flashcardIndex}
              knownSet={knownSet}
              highlightRadical={state.highlightRadical}
              suspendShortcuts={isAnyOverlayOpen}
              onChangeIndex={setFlashcardIndex}
              onToggleKnown={toggleKnown}
              onReshuffle={handleReshuffleFlashcard}
            />
          ) : (
            <QuizView
              items={filteredItems}
              allItems={BUSHU_ITEMS}
              filterKey={JSON.stringify(state.filters)}
              knownSet={knownSet}
              highlightRadical={state.highlightRadical}
              suspendShortcuts={isAnyOverlayOpen}
              onToggleKnown={toggleKnown}
              onOpenDetail={handleOpenBushuModal}
              onResetFilters={resetFilters}
              onQuizCompleted={handleQuizCompleted}
            />
          )}
        </main>

        {/* Floating Back-to-Top Button */}
        {effectiveViewMode === 'catalog' && showBackToTop && !isAnyOverlayOpen && (
          <button
            type="button"
            onClick={() => {
              saveCatalogScrollY(0);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="Kembali ke atas"
            title="Kembali ke atas"
            className="fixed right-5 bottom-5 z-20 inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#DCE4E0] bg-white/95 text-[#111A17] shadow-lg backdrop-blur-xs transition-all hover:-translate-y-0.5 hover:border-[#0F766E] hover:text-[#0F766E] dark:border-[#283833] dark:bg-[#15201D]/95 dark:text-[#EFF4F2] dark:hover:border-[#2DD4BF] dark:hover:text-[#2DD4BF]"
          >
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <BushuDetailModal
        item={activeBushuItem}
        currentIndex={activeDeckIndex >= 0 ? activeDeckIndex : 0}
        totalInDeck={filteredItems.length}
        isKnown={activeBushuItem ? knownSet.has(activeBushuItem.id) : false}
        highlightRadical={state.highlightRadical}
        hasPrev={prevId !== null}
        hasNext={nextId !== null}
        onClose={handleCloseBushuModal}
        onPrev={() => prevId && setActiveBushuId(prevId)}
        onNext={() => nextId && setActiveBushuId(nextId)}
        onToggleKnown={toggleKnown}
        onToggleHighlight={toggleHighlightRadical}
      />

      <ProgressMenuModal
        isOpen={progressMenuOpen}
        items={BUSHU_ITEMS}
        knownSet={knownSet}
        savedScrollY={savedOverlayScrollYRef.current}
        user={user}
        userRole={userRole}
        authReady={authReady}
        authBusy={authBusy}
        authError={authError}
        isSyncingCloud={isSyncingCloud}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onClose={handleCloseProgressMenu}
        onOpenAdmin={handleOpenAdminFromMenu}
        onClearKnown={handleClearKnown}
        onScrollToTop={handleScrollToTopFromMenu}
      />
    </div>
  );
}
