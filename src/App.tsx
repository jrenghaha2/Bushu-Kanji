import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowUp, RotateCcw } from 'lucide-react';
import { BUSHU_ITEMS } from './data/bushuData';
import { usePersistedBushuState } from './hooks/usePersistedBushuState';
import { auth, googleProvider } from './lib/firebase';
import {
  createUserProgress,
  subscribeUserProgress,
  updateUserProgress,
} from './services/userProgressService';
import { Header } from './components/Header';
import { ControlBar } from './components/ControlBar';
import { BushuCard } from './components/BushuCard';
import { BushuDetailModal } from './components/BushuDetailModal';
import { ProgressMenuModal } from './components/ProgressMenuModal';
import { FlashcardView } from './components/FlashcardView';
import type { ThemeMode, ViewMode } from './types/bushu';
import {
  clampScrollY,
  computeProgress,
  computeTierCounts,
  filterBushuItems,
  getAdjacentId,
  mergeKnownIds,
} from './utils/bushuLogic';

const VALID_IDS = new Set(BUSHU_ITEMS.map((it) => it.id));
const ITEM_MAP = new Map(BUSHU_ITEMS.map((it) => [it.id, it]));
const TIER_COUNTS = computeTierCounts(BUSHU_ITEMS);

function buildSyncSignature(payload: {
  knownIds: readonly string[];
  theme: ThemeMode;
  highlightRadical: boolean;
  flashcardIndex: number;
}): string {
  return JSON.stringify({
    k: payload.knownIds,
    t: payload.theme,
    h: payload.highlightRadical,
    f: payload.flashcardIndex,
  });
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
    applyCloudSync,
  } = usePersistedBushuState(VALID_IDS);

  const [activeBushuId, setActiveBushuId] = useState<string | null>(null);
  const [progressMenuOpen, setProgressMenuOpen] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);

  // Firebase Auth & Cloud Sync state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);

  const hasCloudDocRef = useRef(false);
  const initialCloudSyncedRef = useRef(false);
  const lastSyncedSignatureRef = useRef('');
  const cloudSaveTimerRef = useRef<number | null>(null);

  const isAnyOverlayOpen = activeBushuId !== null || progressMenuOpen;

  // Refs for rock-solid scroll & focus preservation across modal open/close and view switches
  const savedOverlayScrollYRef = useRef<number>(state.catalogScrollY);
  const lastTriggerElRef = useRef<HTMLElement | null>(null);
  const scrollSaveTimerRef = useRef<number | null>(null);
  const initialRestoredRef = useRef(false);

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
        setCloudReady(false);
        setIsSyncingCloud(false);
      }
    });
    return unsubscribe;
  }, []);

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
          if (!cloudData) {
            hasCloudDocRef.current = false;
            lastSyncedSignatureRef.current = '';
          } else {
            hasCloudDocRef.current = true;
            const mergedKnown = mergeKnownIds(
              stateRef.current.knownIds,
              cloudData.knownIds,
              VALID_IDS,
            );
            lastSyncedSignatureRef.current = buildSyncSignature(cloudData);
            applyCloudSync({
              knownIds: mergedKnown,
              theme: cloudData.theme,
              highlightRadical: cloudData.highlightRadical,
              flashcardIndex: cloudData.flashcardIndex,
            });
          }
          setCloudReady(true);
          return;
        }

        // Subsequent live updates from other tabs/devices — never write back inside onSnapshot
        if (cloudData) {
          hasCloudDocRef.current = true;
          lastSyncedSignatureRef.current = buildSyncSignature(cloudData);
          applyCloudSync(cloudData);
        }
      },
      (err) => {
        console.error('Gagal menyinkronkan progres cloud:', err);
        setAuthError('Gagal menyinkronkan progres ke cloud. Progres lokal tetap aman.');
      },
    );

    return unsubscribe;
  }, [authReady, uid, applyCloudSync, stateRef]);

  // Debounced cloud persistence (>= 1s) skipping no-op writes; never writes on scroll or search
  useEffect(() => {
    if (!authReady || !uid || !cloudReady) return;

    const payload = {
      knownIds: state.knownIds,
      theme: state.theme,
      highlightRadical: state.highlightRadical,
      flashcardIndex: state.flashcardIndex,
    };
    const nextSignature = buildSyncSignature(payload);
    if (nextSignature === lastSyncedSignatureRef.current) return;

    if (cloudSaveTimerRef.current !== null) {
      window.clearTimeout(cloudSaveTimerRef.current);
    }

    setIsSyncingCloud(true);
    cloudSaveTimerRef.current = window.setTimeout(async () => {
      try {
        if (!hasCloudDocRef.current) {
          await createUserProgress(uid, payload, VALID_IDS);
          hasCloudDocRef.current = true;
        } else {
          await updateUserProgress(uid, payload, VALID_IDS);
        }
        lastSyncedSignatureRef.current = nextSignature;
        setAuthError(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('Quota exceeded')) {
          setAuthError('Kuota harian Firestore tercapai. Progres tetap tersimpan di perangkat ini.');
        } else {
          setAuthError('Sinkronisasi cloud tertunda. Progres lokal tetap tersimpan.');
        }
      } finally {
        setIsSyncingCloud(false);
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
    state.theme,
    state.highlightRadical,
    state.flashcardIndex,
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
    if (initialRestoredRef.current) return;
    initialRestoredRef.current = true;

    if (stateRef.current.viewMode === 'catalog' && stateRef.current.catalogScrollY > 0) {
      const targetY = stateRef.current.catalogScrollY;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
          const clamped = clampScrollY(targetY, maxScroll);
          window.scrollTo({ top: clamped, behavior: 'instant' });
          setShowBackToTop(clamped > 480);
        });
      });
    }
  }, [stateRef]);

  // 2. Track & persist scrollY cleanly while browsing Catalog (paused whenever an overlay/menu is open!)
  useEffect(() => {
    if (state.viewMode !== 'catalog' || isAnyOverlayOpen) return;

    const flushScroll = () => {
      const y = clampScrollY(window.scrollY);
      saveCatalogScrollY(y, false);
      setShowBackToTop(y > 480);
    };

    const onScroll = () => {
      const y = clampScrollY(window.scrollY);
      setShowBackToTop(y > 480);
      if (scrollSaveTimerRef.current !== null) {
        window.clearTimeout(scrollSaveTimerRef.current);
      }
      scrollSaveTimerRef.current = window.setTimeout(() => {
        saveCatalogScrollY(y, false);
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
      saveCatalogScrollY(currentY, true);
      setActiveBushuId(id);
    },
    [saveCatalogScrollY],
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
        saveCatalogScrollY(currentY, true);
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
    saveCatalogScrollY(0, true);
    setProgressMenuOpen(false);
    lastTriggerElRef.current = null;
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, [saveCatalogScrollY]);

  const handleChangeView = useCallback(
    (nextMode: ViewMode) => {
      if (nextMode === stateRef.current.viewMode) return;
      if (stateRef.current.viewMode === 'catalog') {
        const y = clampScrollY(window.scrollY);
        setViewMode(nextMode, y);
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: 'instant' });
        });
      } else {
        const savedY = stateRef.current.catalogScrollY;
        setViewMode(nextMode);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            window.scrollTo({ top: savedY, behavior: 'instant' });
          });
        });
      }
    },
    [setViewMode, stateRef],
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

  const activeBushuItem = activeBushuId ? (ITEM_MAP.get(activeBushuId) ?? null) : null;
  const activeDeckIndex = activeBushuId
    ? filteredItems.findIndex((it) => it.id === activeBushuId)
    : -1;
  const prevId = activeBushuId ? getAdjacentId(filteredItems, activeBushuId, -1) : null;
  const nextId = activeBushuId ? getAdjacentId(filteredItems, activeBushuId, 1) : null;

  return (
    <div className="studio-canvas min-h-screen text-[#111A17] transition-colors dark:text-[#EFF4F2]">
      <Header
        viewMode={state.viewMode}
        onChangeView={handleChangeView}
        theme={state.theme}
        onToggleTheme={toggleTheme}
        onOpenProgressMenu={handleOpenProgressMenu}
        knownCount={progress.known}
        totalCount={progress.total}
        user={user}
        authReady={authReady}
        authBusy={authBusy}
        onSignIn={handleSignIn}
      />

      <main>
        <ControlBar
          compact={state.viewMode === 'flashcard'}
          viewMode={state.viewMode}
          onChangeView={handleChangeView}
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

        {state.viewMode === 'catalog' ? (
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
        ) : (
          <FlashcardView
            items={filteredItems}
            currentIndex={state.flashcardIndex}
            knownSet={knownSet}
            highlightRadical={state.highlightRadical}
            onChangeIndex={setFlashcardIndex}
            onToggleKnown={toggleKnown}
            onReshuffle={handleReshuffleFlashcard}
          />
        )}
      </main>

      {/* Floating Back-to-Top Button */}
      {state.viewMode === 'catalog' && showBackToTop && !isAnyOverlayOpen && (
        <button
          type="button"
          onClick={() => {
            saveCatalogScrollY(0, true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          aria-label="Kembali ke atas"
          title="Kembali ke atas"
          className="fixed right-5 bottom-5 z-20 inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#DCE4E0] bg-white/95 text-[#111A17] shadow-lg backdrop-blur-xs transition-all hover:-translate-y-0.5 hover:border-[#0F766E] hover:text-[#0F766E] dark:border-[#283833] dark:bg-[#15201D]/95 dark:text-[#EFF4F2] dark:hover:border-[#2DD4BF] dark:hover:text-[#2DD4BF]"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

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
        authReady={authReady}
        authBusy={authBusy}
        authError={authError}
        isSyncingCloud={isSyncingCloud}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onClose={handleCloseProgressMenu}
        onClearKnown={clearKnown}
        onScrollToTop={handleScrollToTopFromMenu}
      />
    </div>
  );
}
