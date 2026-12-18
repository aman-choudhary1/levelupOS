import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { useDispatch, useSelector, type TypedUseSelectorHook } from 'react-redux';
import { api } from './api/base';

export type ThemePref = 'dark' | 'light' | 'system';

const stored = (k: string, d: string) => {
  try {
    return localStorage.getItem(k) ?? d;
  } catch {
    return d;
  }
};

interface UiState {
  themePref: ThemePref;
  sidebarCollapsed: boolean;
  paletteOpen: boolean;
  quickAdd: null | 'task' | 'note' | 'job' | 'problem' | 'session' | 'habit';
}

const ui = createSlice({
  name: 'ui',
  initialState: {
    themePref: stored('lu.theme', 'dark') as ThemePref,
    sidebarCollapsed: stored('lu.sidebar', '0') === '1',
    paletteOpen: false,
    quickAdd: null,
  } as UiState,
  reducers: {
    setThemePref(s, a: PayloadAction<ThemePref>) {
      s.themePref = a.payload;
      try {
        localStorage.setItem('lu.theme', a.payload);
      } catch {
        /* ignore */
      }
    },
    toggleSidebar(s) {
      s.sidebarCollapsed = !s.sidebarCollapsed;
      try {
        localStorage.setItem('lu.sidebar', s.sidebarCollapsed ? '1' : '0');
      } catch {
        /* ignore */
      }
    },
    setPalette(s, a: PayloadAction<boolean>) {
      s.paletteOpen = a.payload;
    },
    openQuickAdd(s, a: PayloadAction<UiState['quickAdd']>) {
      s.quickAdd = a.payload;
    },
  },
});

export const { setThemePref, toggleSidebar, setPalette, openQuickAdd } = ui.actions;

export const store = configureStore({
  reducer: { [api.reducerPath]: api.reducer, ui: ui.reducer },
  middleware: (gDM) => gDM().concat(api.middleware),
});
setupListeners(store.dispatch);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
