import { useCallback, useEffect, useRef, useState } from 'react';
import type { FilterState, PersistedAppState, ThemeMode, ViewMode } from '../types/bushu';
import {
  clampScrollY,
  createDefaultState,
  parsePersistedState,
  serializePersistedState,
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

export function usePersistedBushuState(validIds: ReadonlySet<string>) {
  const [state, setState] = useState<PersistedAppState>(() => readInitialState(validIds));
  const stateRef = useRef(state);
  stateRef.current = state;

  const persistNow = useCallback((next: PersistedAppState) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, serializePersistedState(next));
    } catch {
      // Ignore storage quota or private-mode errors gracefully
    }
  }, []);

  // Persist whenever state changes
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

  const setViewMode = useCallback((viewMode: ViewMode, capturedCatalogScrollY?: number) => {
    setState((prev) => ({
      ...prev,
      viewMode,
      catalogScrollY:
        typeof capturedCatalogScrollY === 'number'
          ? clampScrollY(capturedCatalogScrollY)
          : prev.catalogScrollY,
    }));
  }, []);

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
    setState((prev) => ({
      ...prev,
      knownIds: toggleKnownId(prev.knownIds, id),
    }));
  }, []);

  const clearKnown = useCallback(() => {
    setState((prev) => ({
      ...prev,
      knownIds: [],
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

  /** Directly persists catalogScrollY without triggering full React re-render on every scroll pixel */
  const saveCatalogScrollY = useCallback(
    (scrollY: number, syncState = false) => {
      const clamped = clampScrollY(scrollY);
      const next: PersistedAppState = {
        ...stateRef.current,
        catalogScrollY: clamped,
      };
      stateRef.current = next;
      persistNow(next);
      if (syncState) {
        setState((prev) =>
          prev.catalogScrollY === clamped ? prev : { ...prev, catalogScrollY: clamped },
        );
      }
    },
    [persistNow],
  );

  const applyCloudSync = useCallback(
    (cloud: {
      knownIds: string[];
      theme: ThemeMode;
      highlightRadical: boolean;
      flashcardIndex: number;
    }) => {
      setState((prev) => ({
        ...prev,
        knownIds: cloud.knownIds,
        theme: cloud.theme,
        highlightRadical: cloud.highlightRadical,
        flashcardIndex: cloud.flashcardIndex,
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
    applyCloudSync,
  };
}
