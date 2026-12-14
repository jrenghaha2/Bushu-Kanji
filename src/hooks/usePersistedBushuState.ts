import { useCallback, useEffect, useRef, useState } from 'react';
import type { FilterState, PersistedAppState, ThemeMode, ViewMode } from '../types/bushu';
import {
  clampScrollY,
  createDefaultState,
  parsePersistedState,
  parseSavedScrollY,
  SCROLL_STORAGE_KEY,
  serializePersistedState,
  serializeSavedScrollY,
  STORAGE_KEY,
  toggleKnownId,
} from '../utils/bushuLogic';

function detectSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function readInitialState(validIds: ReadonlySet<string>): PersistedAppState {
  if (typeof window === 'undefined') {
    return createDefaultState(false);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return parsePersistedState(raw, validIds, detectSystemDark());
  } catch {
    return createDefaultState(detectSystemDark());
  }
}

function readInitialScrollY(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const dedicated = window.localStorage.getItem(SCROLL_STORAGE_KEY);
    if (dedicated !== null) {
      return parseSavedScrollY(dedicated);
    }
    // One-time legacy fallback from v1 state object if dedicated key is absent
    const legacyRaw = window.localStorage.getItem(STORAGE_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as Record<string, unknown>;
      if (parsed && typeof parsed.catalogScrollY === 'number') {
        return clampScrollY(parsed.catalogScrollY);
      }
    }
  } catch {
    // Ignore storage read errors gracefully
  }
  return 0;
}

export function usePersistedBushuState(validIds: ReadonlySet<string>) {
  const [state, setState] = useState<PersistedAppState>(() => readInitialState(validIds));
  const stateRef = useRef(state);
  stateRef.current = state;

  const catalogScrollYRef = useRef<number>(readInitialScrollY());

  const persistNow = useCallback((next: PersistedAppState) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, serializePersistedState(next));
    } catch {
      // Ignore storage quota or private-mode errors gracefully
    }
  }, []);

  // Persist whenever main state changes (never touches SCROLL_STORAGE_KEY)
  useEffect(() => {
    persistNow(state);
  }, [state, persistNow]);

  // Sync `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  const setTheme = useCallback((theme: ThemeMode) => {
    setState((prev) => ({ ...prev, theme }));
  }, []);

  const toggleTheme = useCallback(() => {
    setState((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  }, []);

  /** Directly persists catalog scroll Y in its dedicated storage key without touching main state */
  const saveCatalogScrollY = useCallback((scrollY: number) => {
    const clamped = clampScrollY(scrollY);
    catalogScrollYRef.current = clamped;
    try {
      window.localStorage.setItem(SCROLL_STORAGE_KEY, serializeSavedScrollY(clamped));
    } catch {
      // Ignore storage quota or private-mode errors gracefully
    }
  }, []);

  const getSavedCatalogScrollY = useCallback(() => catalogScrollYRef.current, []);

  const setViewMode = useCallback(
    (viewMode: ViewMode, capturedCatalogScrollY?: number) => {
      if (typeof capturedCatalogScrollY === 'number') {
        saveCatalogScrollY(capturedCatalogScrollY);
      }
      setState((prev) => ({
        ...prev,
        viewMode,
      }));
    },
    [saveCatalogScrollY],
  );

  const updateFilters = useCallback((updater: Partial<FilterState>) => {
    setState((prev) => ({
      ...prev,
      filters: { ...prev.filters, ...updater },
      flashcardIndex: 0,
    }));
  }, []);

  const resetFilters = useCallback(() => {
    setState((prev) => ({
      ...prev,
      filters: {
        tier: 'ALL',
        search: '',
        onlyHot: false,
        onlyUnknown: false,
        shuffleSeed: null,
      },
      flashcardIndex: 0,
    }));
  }, []);

  const toggleKnown = useCallback((id: string) => {
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      knownIds: toggleKnownId(prev.knownIds, id),
      knownUpdatedAt: Math.max(now, prev.knownUpdatedAt + 1),
    }));
  }, []);

  const clearKnown = useCallback(() => {
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      knownIds: [],
      knownUpdatedAt: Math.max(now, prev.knownUpdatedAt + 1),
    }));
  }, []);

  const setFlashcardIndex = useCallback((index: number) => {
    setState((prev) => ({
      ...prev,
      flashcardIndex: Math.max(0, Math.floor(index)),
    }));
  }, []);

  const toggleHighlightRadical = useCallback(() => {
    setState((prev) => ({
      ...prev,
      highlightRadical: !prev.highlightRadical,
    }));
  }, []);

  const applyCloudSync = useCallback(
    (cloud: {
      knownIds: string[];
      knownUpdatedAt: number;
      theme: ThemeMode;
      highlightRadical: boolean;
    }) => {
      setState((prev) => ({
        ...prev,
        knownIds: cloud.knownIds,
        knownUpdatedAt: cloud.knownUpdatedAt,
        theme: cloud.theme,
        highlightRadical: cloud.highlightRadical,
      }));
    },
    [],
  );

  return {
    state,
    stateRef,
    setTheme,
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
  };
}
