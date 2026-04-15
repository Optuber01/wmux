import { StateCreator } from 'zustand';

const SETTINGS_STORAGE_KEY = 'wmux-settings-v1';

interface PersistedSettings {
  shortcuts?: Record<ShortcutAction, ShortcutBinding>;
  sidebarVisible?: boolean;
  sidebarPrefs?: SidebarPrefs;
  workspacePrefs?: WorkspacePrefs;
  terminalPrefs?: TerminalPrefs;
  notificationPrefs?: NotificationPrefs;
  browserPrefs?: BrowserPrefs;
}

function loadPersistedSettings(): PersistedSettings {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedSettings & { browserPrefs?: BrowserPrefs & { navigationTarget?: 'embedded' | 'defaultBrowser' | 'both' } };
    if (parsed.browserPrefs && 'navigationTarget' in parsed.browserPrefs) {
      const legacyTarget = parsed.browserPrefs.navigationTarget;
      delete (parsed.browserPrefs as any).navigationTarget;
      parsed.browserPrefs.mirrorToDefaultBrowser = legacyTarget === 'both';
    }
    return parsed;
  } catch {
    return {};
  }
}

function savePersistedSettings(state: PersistedSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore persistence failures (private mode/quota)
  }
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ShortcutBinding {
  key: string; // e.g., 'n', 'd', 'w', 'b', 'PageDown'
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export type ShortcutAction =
  | 'newWorkspace'
  | 'newWindow'
  | 'closeWorkspace'
  | 'closeWindow'
  | 'openFolder'
  | 'toggleSidebar'
  | 'nextWorkspace'
  | 'prevWorkspace'
  | 'renameSurface'
  | 'renameWorkspace'
  | 'splitRight'
  | 'splitDown'
  | 'splitBrowserRight'
  | 'splitBrowserDown'
  | 'toggleZoom'
  | 'focusLeft'
  | 'focusRight'
  | 'focusUp'
  | 'focusDown'
  | 'closeSurfaceOrPane'
  | 'newSurface'
  | 'nextSurface'
  | 'prevSurface'
  | 'jumpToUnread'
  | 'showNotifications'
  | 'flashFocused'
  | 'openBrowser'
  | 'browserDevTools'
  | 'browserConsole'
  | 'find'
  | 'copyMode'
  | 'copy'
  | 'paste'
  | 'fontSizeIncrease'
  | 'fontSizeDecrease'
  | 'fontSizeReset'
  | 'openSettings'
  | 'commandPalette'
  | 'openMarkdownPanel';

// ─── Default shortcuts ────────────────────────────────────────────────────────

export const DEFAULT_SHORTCUTS: Record<ShortcutAction, ShortcutBinding> = {
  newWorkspace:      { key: 'n', ctrl: true },
  newWindow:         { key: 'n', ctrl: true, shift: true },
  closeWorkspace:    { key: 'w', ctrl: true, shift: true },
  closeWindow:       { key: 'F4', alt: true },
  openFolder:        { key: 'o', ctrl: true },
  toggleSidebar:     { key: 'b', ctrl: true },
  nextWorkspace:     { key: 'PageDown', ctrl: true },
  prevWorkspace:     { key: 'PageUp', ctrl: true },
  renameSurface:     { key: 'F2', ctrl: true },
  renameWorkspace:   { key: 'F2', ctrl: true, shift: true },
  splitRight:        { key: 'd', ctrl: true },
  splitDown:         { key: 'd', ctrl: true, shift: true },
  splitBrowserRight: { key: 'd', ctrl: true, alt: true },
  splitBrowserDown:  { key: 'd', ctrl: true, alt: true, shift: true },
  toggleZoom:        { key: 'Enter', ctrl: true, shift: true },
  focusLeft:         { key: 'ArrowLeft', ctrl: true, alt: true },
  focusRight:        { key: 'ArrowRight', ctrl: true, alt: true },
  focusUp:           { key: 'ArrowUp', ctrl: true, alt: true },
  focusDown:         { key: 'ArrowDown', ctrl: true, alt: true },
  closeSurfaceOrPane:{ key: 'w', ctrl: true },
  newSurface:        { key: 't', ctrl: true },
  nextSurface:       { key: ']', ctrl: true, shift: true },
  prevSurface:       { key: '[', ctrl: true, shift: true },
  jumpToUnread:      { key: 'u', ctrl: true, shift: true },
  showNotifications: { key: 'n', ctrl: true, alt: true },
  flashFocused:      { key: 'f', ctrl: true, alt: true },
  openBrowser:       { key: 'i', ctrl: true, shift: true },
  browserDevTools:   { key: 'F12', ctrl: true },
  browserConsole:    { key: 'j', ctrl: true, shift: true },
  find:              { key: 'f', ctrl: true },
  copyMode:          { key: '[', ctrl: true, alt: true },
  copy:              { key: 'c', ctrl: true, shift: true },
  paste:             { key: 'v', ctrl: true, shift: true },
  fontSizeIncrease:  { key: '=', ctrl: true },
  fontSizeDecrease:  { key: '-', ctrl: true },
  fontSizeReset:     { key: '0', ctrl: true },
  openSettings:      { key: ',', ctrl: true },
  commandPalette:    { key: 'p', ctrl: true, shift: true },
  openMarkdownPanel: { key: 'm', ctrl: true, shift: true },
};

// ─── Sidebar settings ─────────────────────────────────────────────────────────

export interface SidebarPrefs {
  showGitBranch: boolean;
  showWorkingDir: boolean;
  showPR: boolean;
  showPorts: boolean;
  showNotificationMessage: boolean;
  hideAllDetails: boolean;
  activeTabIndicator: 'leftRail' | 'solidFill';
  backgroundOpacity: number; // 0–100
}

export const DEFAULT_SIDEBAR_PREFS: SidebarPrefs = {
  showGitBranch: true,
  showWorkingDir: true,
  showPR: true,
  showPorts: true,
  showNotificationMessage: true,
  hideAllDetails: false,
  activeTabIndicator: 'leftRail',
  backgroundOpacity: 100,
};

// ─── Workspace settings ───────────────────────────────────────────────────────

export interface WorkspacePrefs {
  newWorkspacePlacement: 'afterCurrent' | 'top' | 'end';
  autoReorderOnNotification: boolean;
  defaultShell: string;
}

export const DEFAULT_WORKSPACE_PREFS: WorkspacePrefs = {
  newWorkspacePlacement: 'afterCurrent',
  autoReorderOnNotification: false,
  defaultShell: '',
};

// ─── Terminal settings ────────────────────────────────────────────────────────

export interface TerminalPrefs {
  fontFamily: string;
  fontSize: number;
  theme: string;
  cursorStyle: 'block' | 'underline' | 'bar';
  cursorBlink: boolean;
  scrollbackLines: number;
  paneResizeStep: number;
}

export const DEFAULT_TERMINAL_PREFS: TerminalPrefs = {
  fontFamily: 'Consolas, Menlo, Monaco, monospace',
  fontSize: 13,
  theme: 'Monokai',
  cursorStyle: 'block',
  cursorBlink: true,
  scrollbackLines: 5000,
  paneResizeStep: 0.08,
};

// ─── Notification settings ────────────────────────────────────────────────────

export interface NotificationPrefs {
  toast: boolean;
  taskbarFlash: boolean;
  paneRing: boolean;
  paneFlashAnimation: boolean;
  sound: 'default' | 'none';
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  toast: true,
  taskbarFlash: true,
  paneRing: true,
  paneFlashAnimation: true,
  sound: 'default',
};

// ─── Browser settings ─────────────────────────────────────────────────────────

export interface BrowserPrefs {
  searchEngine: 'google' | 'duckduckgo' | 'bing' | 'brave';
  devToolsIcon: 'default' | 'compact' | 'hidden';
  mirrorToDefaultBrowser: boolean;
  followTerminalFocus: boolean;
}

export const DEFAULT_BROWSER_PREFS: BrowserPrefs = {
  searchEngine: 'google',
  devToolsIcon: 'default',
  mirrorToDefaultBrowser: false,
  followTerminalFocus: true,
};

// ─── Slice interface ──────────────────────────────────────────────────────────

export interface SettingsSlice {
  shortcuts: Record<ShortcutAction, ShortcutBinding>;
  sidebarVisible: boolean;
  sidebarPrefs: SidebarPrefs;
  workspacePrefs: WorkspacePrefs;
  terminalPrefs: TerminalPrefs;
  notificationPrefs: NotificationPrefs;
  browserPrefs: BrowserPrefs;

  setShortcut(action: ShortcutAction, binding: ShortcutBinding): void;
  resetShortcuts(): void;
  toggleSidebar(): void;
  setSidebarPrefs(prefs: Partial<SidebarPrefs>): void;
  setWorkspacePrefs(prefs: Partial<WorkspacePrefs>): void;
  setTerminalPrefs(prefs: Partial<TerminalPrefs>): void;
  setNotificationPrefs(prefs: Partial<NotificationPrefs>): void;
  setBrowserPrefs(prefs: Partial<BrowserPrefs>): void;
}

// ─── Slice creator ────────────────────────────────────────────────────────────

export const createSettingsSlice: StateCreator<SettingsSlice> = (set) => {
  const persisted = loadPersistedSettings();

  const persistState = (partial: PersistedSettings): void => {
    const next: PersistedSettings = {
      shortcuts: partial.shortcuts,
      sidebarVisible: partial.sidebarVisible,
      sidebarPrefs: partial.sidebarPrefs,
      workspacePrefs: partial.workspacePrefs,
      terminalPrefs: partial.terminalPrefs,
      notificationPrefs: partial.notificationPrefs,
      browserPrefs: partial.browserPrefs,
    };
    savePersistedSettings(next);
  };

  return ({
    shortcuts: { ...DEFAULT_SHORTCUTS, ...(persisted.shortcuts || {}) },
    sidebarVisible: persisted.sidebarVisible ?? true,
    sidebarPrefs: { ...DEFAULT_SIDEBAR_PREFS, ...(persisted.sidebarPrefs || {}) },
    workspacePrefs: { ...DEFAULT_WORKSPACE_PREFS, ...(persisted.workspacePrefs || {}) },
    terminalPrefs: { ...DEFAULT_TERMINAL_PREFS, ...(persisted.terminalPrefs || {}) },
    notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS, ...(persisted.notificationPrefs || {}) },
    browserPrefs: { ...DEFAULT_BROWSER_PREFS, ...(persisted.browserPrefs || {}) },

    setShortcut(action: ShortcutAction, binding: ShortcutBinding): void {
      set((state) => {
        const next = { ...state.shortcuts, [action]: binding };
        persistState({ ...state, shortcuts: next });
        return { shortcuts: next };
      });
    },

    resetShortcuts(): void {
      set((state) => {
        const next = { ...DEFAULT_SHORTCUTS };
        persistState({ ...state, shortcuts: next });
        return { shortcuts: next };
      });
    },

    toggleSidebar(): void {
      set((state) => {
        const next = !state.sidebarVisible;
        persistState({ ...state, sidebarVisible: next });
        return { sidebarVisible: next };
      });
    },

    setSidebarPrefs(prefs: Partial<SidebarPrefs>): void {
      set((state) => {
        const next = { ...state.sidebarPrefs, ...prefs };
        persistState({ ...state, sidebarPrefs: next });
        return { sidebarPrefs: next };
      });
    },

    setWorkspacePrefs(prefs: Partial<WorkspacePrefs>): void {
      set((state) => {
        const next = { ...state.workspacePrefs, ...prefs };
        persistState({ ...state, workspacePrefs: next });
        return { workspacePrefs: next };
      });
    },

    setTerminalPrefs(prefs: Partial<TerminalPrefs>): void {
      set((state) => {
        const next = { ...state.terminalPrefs, ...prefs };
        persistState({ ...state, terminalPrefs: next });
        return { terminalPrefs: next };
      });
    },

    setNotificationPrefs(prefs: Partial<NotificationPrefs>): void {
      set((state) => {
        const next = { ...state.notificationPrefs, ...prefs };
        persistState({ ...state, notificationPrefs: next });
        return { notificationPrefs: next };
      });
    },

    setBrowserPrefs(prefs: Partial<BrowserPrefs>): void {
      set((state) => {
        const next = { ...state.browserPrefs, ...prefs };
        persistState({ ...state, browserPrefs: next });
        return { browserPrefs: next };
      });
    },
  });
};
