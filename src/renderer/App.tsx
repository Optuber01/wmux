import React, { useEffect, useState, useCallback, useRef } from 'react';
import { v4 as uuid } from 'uuid';
import { useStore } from './store';
import { PaneId, SurfaceId, WorkspaceId, WorkspaceInfo, SplitNode } from '../shared/types';
import SplitContainer from './components/SplitPane/SplitContainer';
import { updateRatio, getAllPaneIds, findLeaf } from './store/split-utils';
import Sidebar from './components/Sidebar/Sidebar';
import Titlebar from './components/Titlebar/Titlebar';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import SettingsWindow from './components/Settings/SettingsWindow';
import CommandPalette from './components/CommandPalette/CommandPalette';
import BrowserPane from './components/Browser/BrowserPane';
import Tutorial from './components/Tutorial/Tutorial';
import { initPipeBridge } from './pipe-bridge';

const DEFAULT_SIDEBAR_WIDTH = 240;

/** Get all surface IDs from a split tree */
function getAllSurfaces(tree: SplitNode): string[] {
  if (tree.type === 'leaf') return tree.surfaces.map(s => s.id);
  return [...getAllSurfaces(tree.children[0]), ...getAllSurfaces(tree.children[1])];
}

function findLeafFromTree(node: SplitNode, paneId: PaneId): (SplitNode & { type: 'leaf' }) | null {
  if (node.type === 'leaf') return node.paneId === paneId ? node : null;
  return findLeafFromTree(node.children[0], paneId) || findLeafFromTree(node.children[1], paneId);
}

function findSurfaceInTree(node: SplitNode, surfaceId: SurfaceId): { paneId: PaneId; index: number } | null {
  if (node.type === 'leaf') {
    const index = node.surfaces.findIndex((surface) => surface.id === surfaceId);
    return index >= 0 ? { paneId: node.paneId, index } : null;
  }
  return findSurfaceInTree(node.children[0], surfaceId) || findSurfaceInTree(node.children[1], surfaceId);
}

function decodeBase64Utf8(value?: string): string {
  if (!value) return '';
  try {
    return decodeURIComponent(Array.from(atob(value), (char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));
  } catch {
    return '';
  }
}

/** Find the bottom-most pane in the split tree (follows last child of vertical splits) */
function findBottomPane(node: SplitNode): PaneId | null {
  if (node.type === 'leaf') return node.paneId;
  if (node.direction === 'vertical') return findBottomPane(node.children[1]);
  return findBottomPane(node.children[0]);
}

/** Build the default 3-terminal split layout for new workspaces */
function buildDefaultSplitTree(): SplitNode {
  return {
    type: 'branch',
    direction: 'vertical',
    ratio: 0.5,
    children: [
      {
        type: 'branch',
        direction: 'horizontal',
        ratio: 0.5,
        children: [
          {
            type: 'leaf',
            paneId: `pane-${uuid()}` as PaneId,
            surfaces: [{ id: `surf-${uuid()}` as SurfaceId, type: 'terminal' }],
            activeSurfaceIndex: 0,
          },
          {
            type: 'leaf',
            paneId: `pane-${uuid()}` as PaneId,
            surfaces: [{ id: `surf-${uuid()}` as SurfaceId, type: 'terminal' }],
            activeSurfaceIndex: 0,
          },
        ],
      },
      {
        type: 'leaf',
        paneId: `pane-${uuid()}` as PaneId,
        surfaces: [{ id: `surf-${uuid()}` as SurfaceId, type: 'terminal' }],
        activeSurfaceIndex: 0,
      },
    ],
  };
}

export default function App() {
  const {
    workspaces,
    activeWorkspaceId,
    createWorkspace,
    closeWorkspace,
    selectWorkspace,
    renameWorkspace,
    reorderWorkspaces,
    updateWorkspaceMetadata,
    updateSplitTree,
    sidebarVisible,
    shortcuts,
    workspacePrefs,
    notifications,
    markRead,
    markAllRead,
    selectSurface,
    updateSurface,
    setAgentMeta,
    addNotification,
    toggleSidebar,
  } = useStore();

  const [focusedPaneId, setFocusedPaneId] = useState<PaneId | null>(null);
  const lastFocusedPaneByWorkspaceRef = useRef<Record<string, PaneId>>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [browserWidth, setBrowserWidth] = useState(420);
  const [isResizingBrowser, setIsResizingBrowser] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [notifPanelOpen, setNotifPanelOpen] = useState(false);
  // Per-workspace hook activity: workspaceId → { lastTool, toolCount, lastSeen }
  const [hookActivity, setHookActivity] = useState<Record<string, { lastTool: string; toolCount: number; lastSeen: number }>>({});
  // Per-surface Claude activity (parsed from terminal output)
  const [claudeActivity, setClaudeActivity] = useState<Record<string, any>>({});
  // Track when each workspace entered "running" state (for notification threshold)
  const runningStartTimes = useRef<Record<string, number>>({});
  // Browser URL tracking is now per-workspace via WorkspaceInfo.browserUrl

  // Global keyboard listener for command palette toggle (Ctrl+Shift+P)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent): void {
      const binding = shortcuts.commandPalette;
      const matches =
        e.key === binding.key &&
        !!binding.ctrl === e.ctrlKey &&
        !!binding.shift === e.shiftKey &&
        !!binding.alt === e.altKey;

      if (matches) {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
        return;
      }

      // Also close palette on Escape when open
      if (e.key === 'Escape' && commandPaletteOpen) {
        setCommandPaletteOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [shortcuts, commandPaletteOpen]);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);

  const restoreWorkspaceSnapshot = useCallback((
    workspaceConfigs: Array<Partial<WorkspaceInfo>>,
    desiredActiveWorkspaceId?: WorkspaceId | null,
    ui?: { sidebarWidth?: number; browserWidth?: number },
    extras?: {
      folders?: any[];
      archivedWorkspaces?: any[];
      archivedFolders?: any[];
    },
  ) => {
    const { replaceAllWorkspaces } = useStore.getState();
    replaceAllWorkspaces(workspaceConfigs, desiredActiveWorkspaceId ?? null, extras);
    if (typeof ui?.sidebarWidth === 'number') setSidebarWidth(ui.sidebarWidth);
    if (typeof ui?.browserWidth === 'number') setBrowserWidth(ui.browserWidth);
  }, []);

  // Open tutorial on first launch
  useEffect(() => {
    if (!localStorage.getItem('wmux-tutorial-seen')) {
      setTutorialOpen(true);
    }
  }, []);

  const handleTutorialClose = useCallback(() => {
    localStorage.setItem('wmux-tutorial-seen', '1');
    setTutorialOpen(false);
  }, []);

  // Initialize workspaces: restore the autosaved launch layout when enabled, else start fresh.
  useEffect(() => {
    (async () => {
      try {
        if (workspacePrefs.restoreSessionOnLaunch) {
          const autoSession = await window.wmux?.session?.loadAuto?.();
          const autoWindow = autoSession?.windows?.[0];
          if (autoWindow?.workspaces?.length) {
            restoreWorkspaceSnapshot(autoWindow.workspaces, autoWindow.activeWorkspaceId, {
              sidebarWidth: autoWindow.sidebarWidth,
              browserWidth: autoWindow.browserWidth,
            }, {
              folders: autoWindow.folders,
              archivedWorkspaces: autoWindow.archivedWorkspaces,
              archivedFolders: autoWindow.archivedFolders,
            });
            return;
          }
        }
      } catch {}
      // No saved session — create default workspace
      if (useStore.getState().workspaces.length === 0) {
        createWorkspace({
          title: 'Session 1',
          shell: workspacePrefs.defaultShell,
          splitTree: buildDefaultSplitTree(),
          browserOpen: true,
        });
      }
    })();
  }, [createWorkspace, restoreWorkspaceSnapshot, workspacePrefs.defaultShell, workspacePrefs.restoreSessionOnLaunch]);

  // Expose helpers for main process queries + pipe bridge
  useEffect(() => {
    (window as any).__wmux_getActiveWorkspaceId = () => useStore.getState().activeWorkspaceId;
    (window as any).__wmux_getPaneLoads = () => {
      const state = useStore.getState();
      const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
      if (!ws) return [];
      return getAllPaneIds(ws.splitTree).map((pid) => {
        const leaf = findLeafFromTree(ws.splitTree, pid);
        return { paneId: pid, tabCount: leaf ? leaf.surfaces.length : 0 };
      });
    };
    // Initialize pipe bridge — exposes store operations for V2 pipe handlers
    initPipeBridge();
    return () => {
      delete (window as any).__wmux_getActiveWorkspaceId;
      delete (window as any).__wmux_getPaneLoads;
    };
  }, []);

  // Listen for agent spawn events from main process
  useEffect(() => {
    if (!window.wmux?.agent?.onUpdate) return;
    const unsub = window.wmux.agent.onUpdate((event: any) => {
      if (event.type === 'spawned') {
        const { surfaceId, paneId, workspaceId, label } = event;
        const state = useStore.getState();
        const ws = state.workspaces.find((w) => w.id === workspaceId);
        if (!ws) return;

        const addSurfaceToLeaf = (node: SplitNode): SplitNode => {
          if (node.type === 'leaf' && node.paneId === paneId) {
            return {
              ...node,
              surfaces: [...node.surfaces, { id: surfaceId, type: 'terminal', lastCommand: event.cmd, shellState: 'running' }],
              activeSurfaceIndex: node.surfaces.length,
            };
          }
          if (node.type === 'branch') {
            return { ...node, children: [addSurfaceToLeaf(node.children[0]), addSurfaceToLeaf(node.children[1])] as [SplitNode, SplitNode] };
          }
          return node;
        };
        state.updateSplitTree(workspaceId, addSurfaceToLeaf(ws.splitTree));
        setAgentMeta(surfaceId, { agentId: event.agentId, label, status: 'running' });
      }
    });
    return unsub;
  }, [setAgentMeta]);

  // Listen for real-time metadata updates from shell integration (pipe server → IPC → here)
  useEffect(() => {
    if (!window.wmux?.metadata?.onUpdate) return;
    const unsub = window.wmux.metadata.onUpdate((cmd: any) => {
      if (!cmd) return;

      // ports_update has no surfaceId — handle globally
      if (cmd.command === 'ports_update') {
        try {
          const portsByPid = JSON.parse(cmd.args?.[0] || '{}');
          const allPorts = Object.values(portsByPid).flat() as number[];
          // Only keep dev-relevant ports — ignore ephemeral system ports
          const DEV_PORTS = [3000, 3001, 4000, 4200, 5000, 5173, 5174, 8000, 8080, 8888];
          const devPorts = allPorts.filter((p: number) => DEV_PORTS.includes(p));
          if (devPorts.length > 0) {
            const port = devPorts[0];
            // Navigate only the active workspace's browser to the first detected dev port
            const currentWs = useStore.getState().activeWorkspaceId;
            if (currentWs) {
              const ws = useStore.getState().workspaces.find(w => w.id === currentWs);
              const prevPorts = ws?.ports || [];
              // Only auto-navigate if this is a NEW port (not already known)
              if (!prevPorts.includes(port)) {
                updateWorkspaceMetadata(currentWs, { browserOpen: true, browserUrl: `http://localhost:${port}` });
                window.wmux?.browser?.navigate?.(`browser-${currentWs}`, `http://localhost:${port}`);
              }
            }
          }
          // Only store dev-relevant ports in workspace metadata (not system ports)
          for (const ws of useStore.getState().workspaces) {
            updateWorkspaceMetadata(ws.id, { ports: devPorts.length > 0 ? devPorts : undefined });
          }
        } catch {}
        return;
      }

      const allWorkspaces = useStore.getState().workspaces;
      const workspacesToUpdate = cmd.surfaceId
        ? allWorkspaces.filter((ws) => getAllSurfaces(ws.splitTree).includes(cmd.surfaceId))
        : (() => {
            const cwdArg = cmd.args?.[0];
            if (!cwdArg) return [] as typeof allWorkspaces;
            return allWorkspaces.filter((ws) => ws.cwd === cwdArg);
          })();

      for (const ws of workspacesToUpdate) {
        switch (cmd.command) {
          case 'report_pwd':
            updateWorkspaceMetadata(ws.id, { cwd: cmd.args?.[0] });
            break;
          case 'report_command': {
            if (!cmd.surfaceId) break;
            const commandLine = decodeBase64Utf8(cmd.args?.[0]).trim();
            if (!commandLine) break;
            const surface = findSurfaceInTree(ws.splitTree, cmd.surfaceId as SurfaceId);
            if (surface) {
              updateSurface(ws.id, surface.paneId, cmd.surfaceId as SurfaceId, { lastCommand: commandLine });
            }
            break;
          }
          case 'report_git_branch': {
            const branch = cmd.surfaceId ? cmd.args?.[0] : cmd.args?.[1];
            const dirty = (cmd.surfaceId ? cmd.args?.[1] : cmd.args?.[2]) === 'dirty';
            updateWorkspaceMetadata(ws.id, { gitBranch: branch, gitDirty: dirty });
            break;
          }
          case 'clear_git_branch':
            updateWorkspaceMetadata(ws.id, { gitBranch: undefined, gitDirty: undefined });
            break;
          case 'report_pr': {
            const reportArgs = cmd.surfaceId ? (cmd.args || []) : (cmd.args || []).slice(1);
            const [num, status, ...labelParts] = reportArgs;
            updateWorkspaceMetadata(ws.id, {
              prNumber: num ? parseInt(num) : undefined,
              prStatus: status as any,
              prLabel: labelParts.join(' '),
            });
            break;
          }
          case 'clear_pr':
            updateWorkspaceMetadata(ws.id, { prNumber: undefined, prStatus: undefined, prLabel: undefined });
            break;
          case 'report_shell_state': {
            if (!cmd.surfaceId) break;
            const newState = cmd.args?.[0] as 'idle' | 'running' | 'interrupted';
            const prevState = ws.shellState;
            updateWorkspaceMetadata(ws.id, { shellState: newState });
            const surface = findSurfaceInTree(ws.splitTree, cmd.surfaceId as SurfaceId);
            if (surface) {
              updateSurface(ws.id, surface.paneId, cmd.surfaceId as SurfaceId, { shellState: newState });
            }

            if (newState === 'running') {
              runningStartTimes.current[ws.id] = Date.now();
            }

            if (prevState === 'running' && (newState === 'idle' || newState === 'interrupted')) {
              delete runningStartTimes.current[ws.id];
            }
            break;
          }
        }
      }
    });
    return unsub;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Listen for Claude Code hook events — tie to active workspace
  // Also auto-create diff surface when Edit/Write tools fire
  useEffect(() => {
    if (!window.wmux?.hook?.onEvent) return;
    const unsub = window.wmux.hook.onEvent((event: any) => {
      if (!event?.tool) return;
      const state = useStore.getState();
      const wsId = state.activeWorkspaceId;
      if (!wsId) return;

      // Track hook activity for sidebar display
      setHookActivity(prev => {
        const existing = prev[wsId] || { lastTool: '', toolCount: 0, lastSeen: 0 };
        return {
          ...prev,
          [wsId]: {
            lastTool: event.tool,
            toolCount: existing.toolCount + 1,
            lastSeen: Date.now(),
          },
        };
      });

      // Auto-open diff tab in the BOTTOM pane when Claude edits/writes files
      if (event.tool === 'Edit' || event.tool === 'Write') {
        const ws = state.workspaces.find(w => w.id === wsId);
        if (ws) {
          const bottomPaneId = findBottomPane(ws.splitTree);
          if (bottomPaneId) {
            const bottomLeaf = findLeafFromTree(ws.splitTree, bottomPaneId);
            // Only add diff tab if bottom pane doesn't already have one
            if (bottomLeaf && !bottomLeaf.surfaces.some(s => s.type === 'diff')) {
              state.addSurface(wsId, bottomPaneId, 'diff');
            }
          }
        }
      }
    });
    return unsub;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // NOTE: hookActivity entries are intentionally kept forever (not cleaned up).
  // WorkspaceRow uses the lastSeen timestamp + TTL to decide what to display.
  // Keeping stale entries lets us distinguish "Claude was active but stopped"
  // (idle) from "a regular shell command is running" (no hookActivity at all).

  // Listen for Claude Code activity parsed from terminal output
  useEffect(() => {
    if (!window.wmux?.claudeActivity?.onUpdate) return;
    const unsub = window.wmux.claudeActivity.onUpdate((data: any) => {
      if (!data?.surfaceId || !data?.activity) return;
      setClaudeActivity(prev => ({ ...prev, [data.surfaceId]: data.activity }));
    });
    return unsub;
  }, []);

  // Respond to main process auto-save requests (30s timer + on quit)
  useEffect(() => {
    if (!window.wmux?.session?.onAutoSaveRequest) return;
    const unsub = window.wmux.session.onAutoSaveRequest(() => {
      const state = useStore.getState();
      const data = {
        version: 1,
        windows: [{
          bounds: { x: 0, y: 0, width: 0, height: 0 }, // main process fills real bounds
          sidebarWidth,
          browserWidth,
          activeWorkspaceId: state.activeWorkspaceId,
          workspaces: state.workspaces.map(ws => ({
            id: ws.id,
            title: ws.title,
            customColor: ws.customColor,
            pinned: ws.pinned,
            shell: ws.shell,
            cwd: ws.cwd,
            sessionSyncCwds: ws.sessionSyncCwds,
            splitTree: ws.splitTree,
            browserUrl: ws.browserUrl,
            browserOpen: ws.browserOpen,
          })),
          folders: state.folders,
          archivedWorkspaces: state.archivedWorkspaces,
          archivedFolders: state.archivedFolders,
        }],
      };
      window.wmux.session.pushAutoSave(data);
    });
    return unsub;
  }, [browserWidth, sidebarWidth]);

  // Auto-focus first pane whenever the active workspace changes or gains its first pane
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  const activeBrowserOpen = activeWorkspace?.browserOpen ?? true;

  const handleToggleBrowser = useCallback(() => {
    if (!activeWorkspace) return;
    updateWorkspaceMetadata(activeWorkspace.id, { browserOpen: !activeBrowserOpen });
  }, [activeBrowserOpen, activeWorkspace, updateWorkspaceMetadata]);

  useEffect(() => {
    if (!activeWorkspace) return;
    const paneIds = getAllPaneIds(activeWorkspace.splitTree);
    if (paneIds.length === 0) {
      setFocusedPaneId(null);
      return;
    }

    const rememberedPaneId = lastFocusedPaneByWorkspaceRef.current[activeWorkspace.id];
    const nextFocusedPaneId = rememberedPaneId && paneIds.includes(rememberedPaneId)
      ? rememberedPaneId
      : paneIds[0];

    lastFocusedPaneByWorkspaceRef.current[activeWorkspace.id] = nextFocusedPaneId;
    if (focusedPaneId !== nextFocusedPaneId) {
      setFocusedPaneId(nextFocusedPaneId);
    }
  }, [activeWorkspace?.id, activeWorkspace?.splitTree]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRatioChange = useCallback(
    (leftPaneId: PaneId, rightPaneId: PaneId, ratio: number) => {
      if (!activeWorkspace) return;
      const newTree = updateRatio(activeWorkspace.splitTree, leftPaneId, rightPaneId, ratio);
      updateSplitTree(activeWorkspace.id, newTree);
    },
    [activeWorkspace, updateSplitTree],
  );

  const handlePaneFocus = useCallback((paneId: PaneId) => {
    if (activeWorkspaceId) {
      lastFocusedPaneByWorkspaceRef.current[activeWorkspaceId] = paneId;
    }
    setFocusedPaneId(paneId);
  }, [activeWorkspaceId]);

  const handleSidebarWidthChange = useCallback((newWidth: number) => {
    setSidebarWidth(newWidth);
  }, []);

  const handleCreateWorkspace = useCallback(() => {
    const wsCount = useStore.getState().workspaces.length;
    const newId = createWorkspace({
      title: `Session ${wsCount + 1}`,
      shell: workspacePrefs.defaultShell,
      splitTree: buildDefaultSplitTree(),
      browserOpen: true,
    });
    selectWorkspace(newId);
  }, [createWorkspace, selectWorkspace, workspacePrefs.defaultShell]);

  const handleSaveSession = useCallback(async (name: string) => {
    const state = useStore.getState();
    const session = {
      name,
      savedAt: Date.now(),
      activeWorkspaceId: state.activeWorkspaceId,
      workspaces: state.workspaces.map(ws => ({
        id: ws.id,
        title: ws.title,
        customColor: ws.customColor,
        pinned: ws.pinned,
        shell: ws.shell,
        cwd: ws.cwd || '',
        sessionSyncCwds: ws.sessionSyncCwds,
        splitTree: ws.splitTree,
        browserUrl: ws.browserUrl,
        browserOpen: ws.browserOpen,
      })),
      folders: state.folders,
      archivedWorkspaces: state.archivedWorkspaces,
      archivedFolders: state.archivedFolders,
      sidebarWidth,
      browserWidth,
    };
    await window.wmux?.session?.save(session);
    window.wmux?.notification?.fire({ surfaceId: '', text: `Session "${name}" saved`, title: 'wmux' });
  }, [browserWidth, sidebarWidth]);

  const handleLoadSession = useCallback(async (name: string) => {
    const session = await window.wmux?.session?.load(name);
    if (!session) return;
    restoreWorkspaceSnapshot(session.workspaces, session.activeWorkspaceId, {
      sidebarWidth: session.sidebarWidth,
      browserWidth: session.browserWidth,
    }, {
      folders: session.folders,
      archivedWorkspaces: session.archivedWorkspaces,
      archivedFolders: session.archivedFolders,
    });
  }, [restoreWorkspaceSnapshot]);

  const handleUpdateMetadata = useCallback(
    (id: WorkspaceId, partial: Partial<WorkspaceInfo>) => {
      updateWorkspaceMetadata(id, partial);
    },
    [updateWorkspaceMetadata],
  );

  const handlePaletteClose = useCallback(() => {
    setCommandPaletteOpen(false);
  }, []);

  const handlePaletteAction = useCallback((action: string) => {
    console.log(`[wmux] Command palette action: ${action}`);
    setCommandPaletteOpen(false);
  }, []);

  const workspaceNames = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const ws of workspaces) map.set(ws.id, ws.title);
    return map;
  }, [workspaces]);

  const handleNotificationJump = useCallback(
    (workspaceId: WorkspaceId, surfaceId: SurfaceId, _paneId?: PaneId) => {
      selectWorkspace(workspaceId);
      const ws = useStore.getState().workspaces.find((w) => w.id === workspaceId);
      if (!ws) return;
      function findPaneForSurface(node: SplitNode): { paneId: PaneId; index: number } | null {
        if (node.type === 'leaf') {
          const idx = node.surfaces.findIndex((s) => s.id === surfaceId);
          if (idx !== -1) return { paneId: node.paneId, index: idx };
          return null;
        }
        return findPaneForSurface(node.children[0]) || findPaneForSurface(node.children[1]);
      }
      const found = findPaneForSurface(ws.splitTree);
      if (found) {
        lastFocusedPaneByWorkspaceRef.current[workspaceId] = found.paneId;
        setFocusedPaneId(found.paneId);
        selectSurface(workspaceId, found.paneId, found.index);
      }
      markRead(surfaceId);
    },
    [selectWorkspace, markRead, selectSurface],
  );

  const handleToggleNotifPanel = useCallback(() => {
    setNotifPanelOpen((o) => !o);
  }, []);

  const [zoomedPaneId, setZoomedPaneId] = useState<PaneId | null>(null);

  const handleToggleZoom = useCallback(() => {
    setZoomedPaneId((prev) => (prev ? null : focusedPaneId));
  }, [focusedPaneId]);

  // Clear zoom when the zoomed pane no longer exists
  useEffect(() => {
    if (!zoomedPaneId || !activeWorkspace) return;
    const paneIds = getAllPaneIds(activeWorkspace.splitTree);
    if (!paneIds.includes(zoomedPaneId)) setZoomedPaneId(null);
  }, [zoomedPaneId, activeWorkspace]);

  useKeyboardShortcuts(focusedPaneId, setSettingsOpen, handleToggleBrowser, handleToggleNotifPanel, handlePaneFocus, handleToggleZoom);

  // Derive a title for the titlebar: active workspace title or blank
  const titlebarText = activeWorkspace?.title ?? '';

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      {tutorialOpen && <Tutorial onClose={handleTutorialClose} />}
      {settingsOpen && <SettingsWindow onClose={() => setSettingsOpen(false)} />}
      <Titlebar
        title={titlebarText}
        onHelpClick={() => setTutorialOpen(true)}
        onSettingsClick={() => setSettingsOpen(true)}
        onDevToolsClick={() => window.wmux?.system?.toggleDevTools?.()}
        notifications={notifications}
        workspaceNames={workspaceNames}
        notificationPanelOpen={notifPanelOpen}
        onToggleNotificationPanel={handleToggleNotifPanel}
        onNotificationJump={handleNotificationJump}
        onMarkAllNotificationsRead={() => markAllRead()}
      />

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {sidebarVisible ? (
          <Sidebar
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            sidebarWidth={sidebarWidth}
            onWidthChange={handleSidebarWidthChange}
            onSelect={selectWorkspace}
            onClose={closeWorkspace}
            onCreate={handleCreateWorkspace}
            onRename={renameWorkspace}
            onReorder={reorderWorkspaces}
            onUpdateMetadata={handleUpdateMetadata}
            hookActivity={hookActivity}
            claudeActivity={claudeActivity}
            onSaveSession={handleSaveSession}
            onLoadSession={handleLoadSession}
            onCollapse={toggleSidebar}
          />
        ) : (
          <div
            className="sidebar-expand-strip"
            onClick={toggleSidebar}
            onMouseDown={(e) => {
              // Allow drag-to-expand: start listening for mousemove
              e.preventDefault();
              const onMove = (ev: MouseEvent) => {
                if (ev.clientX > 20) {
                  toggleSidebar();
                  setSidebarWidth(Math.max(180, ev.clientX));
                  document.removeEventListener('mousemove', onMove);
                  document.removeEventListener('mouseup', onUp);
                }
              };
              const onUp = () => {
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
              };
              document.addEventListener('mousemove', onMove);
              document.addEventListener('mouseup', onUp);
            }}
            title="Expand sidebar (Ctrl+B)"
          >
            <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
              <path d="M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06z"/>
            </svg>
          </div>
        )}

        {/* Middle: only the active workspace is mounted.
            PTYs stay alive in the main process and re-attach on demand, which keeps
            sessions isolated while reducing hidden DOM/xterm/browser overhead. */}
        <div style={{ flex: 1, overflow: 'hidden', position: 'relative', minWidth: 0 }}>
          {activeWorkspace && (
            <SplitContainer
              key={activeWorkspace.id}
              node={zoomedPaneId ? (findLeaf(activeWorkspace.splitTree, zoomedPaneId) ?? activeWorkspace.splitTree) : activeWorkspace.splitTree}
              workspaceId={activeWorkspace.id}
              focusedPaneId={focusedPaneId}
              onRatioChange={handleRatioChange}
              onPaneFocus={handlePaneFocus}
            />
          )}
        </div>

        {/* Right: browser panel */}
        {activeWorkspace && activeBrowserOpen && (
          <>
            <div
              style={{
                width: 4,
                cursor: 'col-resize',
                flexShrink: 0,
                position: 'relative',
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                setIsResizingBrowser(true);
                const startX = e.clientX;
                const startWidth = browserWidth;
                const onMove = (ev: MouseEvent) => {
                  const delta = startX - ev.clientX;
                  setBrowserWidth(Math.max(250, Math.min(800, startWidth + delta)));
                };
                const onUp = () => {
                  setIsResizingBrowser(false);
                  document.removeEventListener('mousemove', onMove);
                  document.removeEventListener('mouseup', onUp);
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
              }}
            >
              <div style={{
                position: 'absolute',
                left: '50%',
                top: 0,
                bottom: 0,
                width: 1,
                background: 'rgba(255,255,255,0.04)',
                transform: 'translateX(-50%)',
              }} />
            </div>
            <div style={{ width: browserWidth, flexShrink: 0, overflow: 'hidden', position: 'relative' }}>
              {isResizingBrowser && (
                <div style={{
                  position: 'absolute', inset: 0, zIndex: 10,
                  cursor: 'col-resize', background: 'transparent',
                }} />
              )}
              {/* Browser close button */}
              <button
                onClick={() => updateWorkspaceMetadata(activeWorkspace.id, { browserOpen: false })}
                style={{
                  position: 'absolute', top: 6, right: 8, zIndex: 20,
                  background: 'rgba(0,0,0,0.5)', border: 'none', color: '#999',
                  cursor: 'pointer', fontSize: 14, padding: '2px 6px', lineHeight: 1,
                  borderRadius: 3, backdropFilter: 'blur(4px)',
                }}
                onMouseEnter={(e) => { (e.target as HTMLElement).style.color = '#fff'; (e.target as HTMLElement).style.background = 'rgba(220,50,50,0.7)'; }}
                onMouseLeave={(e) => { (e.target as HTMLElement).style.color = '#999'; (e.target as HTMLElement).style.background = 'rgba(0,0,0,0.5)'; }}
                title="Close browser panel"
              >×</button>
              <BrowserPane
                key={`browser-${activeWorkspace.id}`}
                surfaceId={`browser-${activeWorkspace.id}`}
                initialUrl={activeWorkspace.browserUrl}
                onUrlChange={(url) => { updateWorkspaceMetadata(activeWorkspace.id, { browserUrl: url }); }}
              />
            </div>
          </>
        )}
      </div>

      {commandPaletteOpen && (
        <CommandPalette
          onClose={handlePaletteClose}
          onAction={handlePaletteAction}
        />
      )}
    </div>
  );
}
