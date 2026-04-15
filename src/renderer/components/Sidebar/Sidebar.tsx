import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { WorkspaceInfo, WorkspaceId } from '../../../shared/types';
import WorkspaceRow from './WorkspaceRow';
import FolderRow from './FolderRow';
import ArchiveManager from './ArchiveManager';
import ConfirmDialog from './ConfirmDialog';
import SidebarResizeHandle from './SidebarResizeHandle';
import WorkspaceContextMenu from './WorkspaceContextMenu';
import SessionMenu from './SessionMenu';
import OrchestrationPanel from './OrchestrationPanel';
import { useStore } from '../../store';
import '../../styles/sidebar.css';

interface ContextMenuState {
  x: number;
  y: number;
  workspaceId: WorkspaceId;
}

interface SidebarProps {
  workspaces: WorkspaceInfo[];
  activeWorkspaceId: WorkspaceId | null;
  sidebarWidth: number;
  onWidthChange: (newWidth: number) => void;
  onSelect: (id: WorkspaceId) => void;
  onClose: (id: WorkspaceId) => void;
  onCreate: () => void;
  onRename: (id: WorkspaceId, title: string) => void;
  onReorder: (ids: WorkspaceId[]) => void;
  onUpdateMetadata: (id: WorkspaceId, partial: Partial<WorkspaceInfo>) => void;
  hookActivity?: Record<string, { lastTool: string; toolCount: number; lastSeen: number }>;
  claudeActivity?: Record<string, any>;
  onSaveSession?: (name: string) => void;
  onLoadSession?: (name: string) => void;
  onCollapse?: () => void;
}

export default function Sidebar({
  workspaces,
  activeWorkspaceId,
  sidebarWidth,
  onWidthChange,
  onSelect,
  onClose,
  onCreate,
  onRename,
  onReorder,
  onUpdateMetadata,
  hookActivity,
  claudeActivity,
  onSaveSession,
  onLoadSession,
  onCollapse,
}: SidebarProps) {
  const [draggedId, setDraggedId] = useState<WorkspaceId | null>(null);
  const [dragOverId, setDragOverId] = useState<WorkspaceId | null>(null);
  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [agentCounts, setAgentCounts] = useState<Record<string, number>>({});
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [saveInputOpen, setSaveInputOpen] = useState(false);
  const [saveInputValue, setSaveInputValue] = useState('');
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderValue, setNewFolderValue] = useState('');
  const [newFolderTargetWorkspaceId, setNewFolderTargetWorkspaceId] = useState<WorkspaceId | null>(null);
  const [archiveManagerOpen, setArchiveManagerOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<null | {
    title: string;
    description: string;
    confirmLabel?: string;
    onConfirm: () => void;
  }>(null);

  const {
    folders,
    archivedWorkspaces,
    archivedFolders,
    createFolder,
    renameFolder,
    reorderFolders,
    reorderFolderWorkspaces,
    toggleFolderExpanded,
    moveWorkspaceToFolder,
    archiveFolder,
    restoreArchivedFolder,
    restoreArchivedWorkspace,
    deleteArchivedFolder,
    deleteArchivedWorkspace,
    setOrchestration,
    clearOrchestration,
  } = useStore();

  const workspaceFolderMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const folder of folders) {
      for (const workspaceId of folder.workspaceIds) {
        map.set(workspaceId, folder.id);
      }
    }
    return map;
  }, [folders]);

  const rootWorkspaces = useMemo(() => {
    return workspaces.filter((workspace) => !workspaceFolderMap.has(workspace.id));
  }, [workspaces, workspaceFolderMap]);

  const openConfirm = useCallback((title: string, description: string, onConfirm: () => void, confirmLabel = 'Archive') => {
    setConfirmState({ title, description, onConfirm, confirmLabel });
  }, []);

  useEffect(() => {
    let polling = false;
    const interval = setInterval(async () => {
      if (polling || !window.wmux?.agent?.list) return;
      polling = true;
      try {
        const agents = await window.wmux.agent.list();
        const counts: Record<string, number> = {};
        for (const agent of agents || []) {
          if (agent.status === 'running') {
            counts[agent.workspaceId] = (counts[agent.workspaceId] || 0) + 1;
          }
        }
        setAgentCounts(counts);
      } catch {}
      polling = false;
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const api = (window as any).wmux?.orchestration;
    if (!api) return;
    const offUpdate = api.onUpdate?.((state: any) => {
      if (state) setOrchestration(state);
    });
    const offClear = api.onClear?.(() => {
      clearOrchestration();
    });
    return () => {
      offUpdate?.();
      offClear?.();
    };
  }, [clearOrchestration, setOrchestration]);


  const handleResizeDelta = useCallback(
    (delta: number) => {
      const proposed = sidebarWidth + delta;
      if (proposed < 80) {
        onCollapse?.();
        return;
      }
      const newWidth = Math.min(600, Math.max(140, proposed));
      onWidthChange(newWidth);
    },
    [sidebarWidth, onWidthChange, onCollapse],
  );

  const handleDragStart = useCallback((e: React.DragEvent, id: WorkspaceId) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/wmux-workspace', id);
  }, []);

  const handleFolderDragStart = useCallback((e: React.DragEvent, id: string) => {
    setDraggedFolderId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/wmux-folder', id);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, id: WorkspaceId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (id !== draggedId) {
      setDragOverId(id);
    }
  }, [draggedId]);

  const handleDrop = useCallback(
    (e: React.DragEvent, targetId: WorkspaceId) => {
      e.preventDefault();
      const droppedWorkspaceId = (e.dataTransfer.getData('application/wmux-workspace') || draggedId) as WorkspaceId | null;
      if (!droppedWorkspaceId || droppedWorkspaceId === targetId) return;

      const sourceFolderId = workspaceFolderMap.get(droppedWorkspaceId) || null;
      const targetFolderId = workspaceFolderMap.get(targetId) || null;

      if (sourceFolderId && sourceFolderId === targetFolderId) {
        const folder = folders.find((entry) => entry.id === sourceFolderId);
        if (!folder) return;
        const ids = [...folder.workspaceIds];
        const fromIdx = ids.indexOf(droppedWorkspaceId);
        const toIdx = ids.indexOf(targetId);
        if (fromIdx === -1 || toIdx === -1) return;
        ids.splice(fromIdx, 1);
        ids.splice(toIdx, 0, droppedWorkspaceId);
        reorderFolderWorkspaces(sourceFolderId as any, ids);
      } else {
        if (sourceFolderId) {
          moveWorkspaceToFolder(droppedWorkspaceId, null);
        }
        const ids = rootWorkspaces.map((workspace) => workspace.id);
        const fromIdx = ids.indexOf(droppedWorkspaceId);
        const toIdx = ids.indexOf(targetId);
        if (fromIdx === -1 || toIdx === -1) return;

        const reorderedRoot = [...ids];
        reorderedRoot.splice(fromIdx, 1);
        reorderedRoot.splice(toIdx, 0, droppedWorkspaceId);
        const nestedIds = workspaces.filter((workspace) => workspaceFolderMap.has(workspace.id)).map((workspace) => workspace.id);
        onReorder([...reorderedRoot, ...nestedIds]);
      }

      setDraggedId(null);
      setDragOverId(null);
    },
    [draggedId, folders, rootWorkspaces, workspaces, workspaceFolderMap, moveWorkspaceToFolder, onReorder, reorderFolderWorkspaces],
  );

  const handleFolderDrop = useCallback((e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('application/wmux-folder') || draggedFolderId;
    if (!sourceId || sourceId === targetId) return;
    const ids = folders.map((folder) => folder.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const reordered = [...ids];
    reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, sourceId);
    reorderFolders(reordered as any);
    setDraggedFolderId(null);
    setDragOverFolderId(null);
  }, [draggedFolderId, folders, reorderFolders]);

  const handleDropWorkspaceToFolder = useCallback((workspaceId: WorkspaceId, folderId: string) => {
    const currentFolderId = workspaceFolderMap.get(workspaceId);
    if (currentFolderId === folderId) return;
    moveWorkspaceToFolder(workspaceId, folderId as any);
    setDraggedId(null);
    setDragOverId(null);
  }, [moveWorkspaceToFolder, workspaceFolderMap]);

  const handleDragEnd = useCallback(() => {
    setDraggedId(null);
    setDragOverId(null);
    setDraggedFolderId(null);
    setDragOverFolderId(null);
  }, []);

  const handleContextMenu = useCallback((e: React.MouseEvent, id: WorkspaceId) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, workspaceId: id });
  }, []);

  const closeContextMenu = useCallback(() => {
    setContextMenu(null);
  }, []);

  const handlePin = useCallback(
    (id: WorkspaceId) => {
      const workspace = workspaces.find((entry) => entry.id === id);
      if (workspace) onUpdateMetadata(id, { pinned: !workspace.pinned });
    },
    [workspaces, onUpdateMetadata],
  );

  const handleSetColor = useCallback(
    (id: WorkspaceId, color: string | null) => {
      onUpdateMetadata(id, { customColor: color ?? undefined });
    },
    [onUpdateMetadata],
  );

  const handleMoveUp = useCallback(
    (id: WorkspaceId) => {
      const folderId = workspaceFolderMap.get(id);
      if (folderId) {
        const folder = folders.find((entry) => entry.id === folderId);
        if (!folder) return;
        const ids = [...folder.workspaceIds];
        const idx = ids.indexOf(id);
        if (idx <= 0) return;
        [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
        reorderFolderWorkspaces(folderId as any, ids);
        return;
      }

      const ids = rootWorkspaces.map((workspace) => workspace.id);
      const idx = ids.indexOf(id);
      if (idx <= 0) return;
      const reordered = [...ids];
      [reordered[idx - 1], reordered[idx]] = [reordered[idx], reordered[idx - 1]];
      const nestedIds = workspaces.filter((workspace) => workspaceFolderMap.has(workspace.id)).map((workspace) => workspace.id);
      onReorder([...reordered, ...nestedIds]);
    },
    [folders, rootWorkspaces, workspaces, workspaceFolderMap, onReorder, reorderFolderWorkspaces],
  );

  const handleMoveDown = useCallback(
    (id: WorkspaceId) => {
      const folderId = workspaceFolderMap.get(id);
      if (folderId) {
        const folder = folders.find((entry) => entry.id === folderId);
        if (!folder) return;
        const ids = [...folder.workspaceIds];
        const idx = ids.indexOf(id);
        if (idx === -1 || idx >= ids.length - 1) return;
        [ids[idx], ids[idx + 1]] = [ids[idx + 1], ids[idx]];
        reorderFolderWorkspaces(folderId as any, ids);
        return;
      }

      const ids = rootWorkspaces.map((workspace) => workspace.id);
      const idx = ids.indexOf(id);
      if (idx === -1 || idx >= ids.length - 1) return;
      const reordered = [...ids];
      [reordered[idx], reordered[idx + 1]] = [reordered[idx + 1], reordered[idx]];
      const nestedIds = workspaces.filter((workspace) => workspaceFolderMap.has(workspace.id)).map((workspace) => workspace.id);
      onReorder([...reordered, ...nestedIds]);
    },
    [folders, rootWorkspaces, workspaces, workspaceFolderMap, onReorder, reorderFolderWorkspaces],
  );

  const handleMoveToTop = useCallback(
    (id: WorkspaceId) => {
      const folderId = workspaceFolderMap.get(id);
      if (folderId) {
        const folder = folders.find((entry) => entry.id === folderId);
        if (!folder) return;
        const idx = folder.workspaceIds.indexOf(id);
        if (idx <= 0) return;
        reorderFolderWorkspaces(folderId as any, [id, ...folder.workspaceIds.filter((entry) => entry !== id)]);
        return;
      }

      const ids = rootWorkspaces.map((workspace) => workspace.id);
      const idx = ids.indexOf(id);
      if (idx <= 0) return;
      const reordered = [id, ...ids.filter((entry) => entry !== id)];
      const nestedIds = workspaces.filter((workspace) => workspaceFolderMap.has(workspace.id)).map((workspace) => workspace.id);
      onReorder([...reordered, ...nestedIds]);
    },
    [folders, rootWorkspaces, workspaces, workspaceFolderMap, onReorder, reorderFolderWorkspaces],
  );

  const handleFolderDragOver = useCallback((e: React.DragEvent, folderId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverFolderId(folderId);
  }, []);

  const handleFolderMoveUp = useCallback((folderId: string) => {
    const ids = folders.map((folder) => folder.id);
    const index = ids.indexOf(folderId);
    if (index <= 0) return;
    const reordered = [...ids];
    [reordered[index - 1], reordered[index]] = [reordered[index], reordered[index - 1]];
    reorderFolders(reordered as any);
  }, [folders, reorderFolders]);

  const handleFolderMoveDown = useCallback((folderId: string) => {
    const ids = folders.map((folder) => folder.id);
    const index = ids.indexOf(folderId);
    if (index === -1 || index >= ids.length - 1) return;
    const reordered = [...ids];
    [reordered[index], reordered[index + 1]] = [reordered[index + 1], reordered[index]];
    reorderFolders(reordered as any);
  }, [folders, reorderFolders]);

  const handleMarkRead = useCallback(
    (id: WorkspaceId) => {
      onUpdateMetadata(id, { unreadCount: 0 });
    },
    [onUpdateMetadata],
  );

  const handleMarkUnread = useCallback(
    (id: WorkspaceId) => {
      const workspace = workspaces.find((entry) => entry.id === id);
      if (workspace && workspace.unreadCount === 0) {
        onUpdateMetadata(id, { unreadCount: 1 });
      }
    },
    [workspaces, onUpdateMetadata],
  );

  const handleArchiveWorkspace = useCallback((id: WorkspaceId) => {
    const workspace = workspaces.find((entry) => entry.id === id);
    if (!workspace) return;
    openConfirm(
      `Archive ${workspace.title}?`,
      'This removes it from the sidebar and moves it into Archive so you can restore it later.',
      () => onClose(id),
    );
  }, [onClose, openConfirm, workspaces]);

  const handleCloseOthers = useCallback(
    (id: WorkspaceId) => {
      const keepWorkspace = workspaces.find((entry) => entry.id === id);
      if (!keepWorkspace) return;
      openConfirm(
        `Archive everything except ${keepWorkspace.title}?`,
        'All other workspaces will be moved into Archive.',
        () => {
          workspaces
            .filter((workspace) => workspace.id !== id)
            .forEach((workspace) => onClose(workspace.id));
        },
      );
    },
    [onClose, openConfirm, workspaces],
  );

  const handleCreateFolder = useCallback((workspaceId?: WorkspaceId) => {
    setSaveInputOpen(false);
    setSessionMenuOpen(false);
    setNewFolderOpen(true);
    setNewFolderValue('Temporary');
    setNewFolderTargetWorkspaceId(workspaceId ?? null);
  }, []);

  const submitNewFolder = useCallback(() => {
    const title = newFolderValue.trim();
    if (!title) return;
    const folderId = createFolder(title);
    if (newFolderTargetWorkspaceId) {
      moveWorkspaceToFolder(newFolderTargetWorkspaceId, folderId);
    }
    setNewFolderOpen(false);
    setNewFolderValue('');
    setNewFolderTargetWorkspaceId(null);
  }, [createFolder, moveWorkspaceToFolder, newFolderTargetWorkspaceId, newFolderValue]);

  const handleArchiveFolder = useCallback((folderId: string) => {
    const folder = folders.find((entry) => entry.id === folderId);
    if (!folder) return;
    openConfirm(
      `Archive folder ${folder.title}?`,
      'The folder and all workspaces inside it will be moved into Archive together.',
      () => archiveFolder(folder.id),
    );
  }, [archiveFolder, folders, openConfirm]);

  useEffect(() => {
    const handler = () => {
      if (activeWorkspaceId) handleArchiveWorkspace(activeWorkspaceId);
    };
    document.addEventListener('wmux:archive-workspace', handler);
    return () => document.removeEventListener('wmux:archive-workspace', handler);
  }, [activeWorkspaceId, handleArchiveWorkspace]);

  const renderWorkspace = useCallback((workspace: WorkspaceInfo, draggable = false) => (
    <WorkspaceRow
      key={workspace.id}
      workspace={workspace}
      isActive={workspace.id === activeWorkspaceId}
      onSelect={() => onSelect(workspace.id)}
      onClose={() => handleArchiveWorkspace(workspace.id)}
      onRename={(newTitle) => onRename(workspace.id, newTitle)}
      onContextMenu={(e) => handleContextMenu(e, workspace.id)}
      draggable={draggable}
      onDragStart={draggable ? (e) => handleDragStart(e, workspace.id) : undefined}
      onDragOver={draggable ? (e) => handleDragOver(e, workspace.id) : undefined}
      onDrop={draggable ? (e) => handleDrop(e, workspace.id) : undefined}
      onDragEnd={draggable ? handleDragEnd : undefined}
      isDragOver={dragOverId === workspace.id}
      agentCount={agentCounts[workspace.id] || 0}
      hookActivity={hookActivity?.[workspace.id]}
      claudeActivity={claudeActivity}
    />
  ), [activeWorkspaceId, agentCounts, claudeActivity, dragOverId, handleArchiveWorkspace, handleContextMenu, handleDragEnd, handleDragOver, handleDragStart, handleDrop, hookActivity, onRename, onSelect]);

  return (
    <div className="sidebar" style={{ width: sidebarWidth }}>
      <div className="sidebar__header">
        {onCollapse && (
          <button
            className="sidebar__collapse-btn"
            onClick={onCollapse}
            title="Collapse sidebar (Ctrl+B)"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
              <path d="M9.78 12.78a.75.75 0 0 1-1.06 0L4.47 8.53a.75.75 0 0 1 0-1.06l4.25-4.25a.751.751 0 0 1 1.042.018.751.751 0 0 1 .018 1.042L6.06 8l3.72 3.72a.75.75 0 0 1 0 1.06z"/>
            </svg>
          </button>
        )}
      </div>

      <OrchestrationPanel />

      <div className="sidebar__list">
        {folders.map((folder) => {
          const folderWorkspaces = folder.workspaceIds
            .map((id) => workspaces.find((workspace) => workspace.id === id))
            .filter((workspace): workspace is WorkspaceInfo => !!workspace);

          return (
            <FolderRow
              key={folder.id}
              folder={{ ...folder, workspaceIds: folderWorkspaces.map((workspace) => workspace.id) }}
              onToggle={() => toggleFolderExpanded(folder.id)}
              onRename={(title) => renameFolder(folder.id, title)}
              onArchive={() => handleArchiveFolder(folder.id)}
              onMoveUp={() => handleFolderMoveUp(folder.id)}
              onMoveDown={() => handleFolderMoveDown(folder.id)}
              onDropWorkspace={(workspaceId) => handleDropWorkspaceToFolder(workspaceId, folder.id)}
              draggable
              isDragOver={dragOverFolderId === folder.id}
              onDragStart={handleFolderDragStart}
              onDragOver={handleFolderDragOver}
              onDrop={handleFolderDrop}
              onDragEnd={handleDragEnd}
            >
              {folderWorkspaces.map((workspace) => renderWorkspace(workspace, true))}
            </FolderRow>
          );
        })}

        {rootWorkspaces.length > 0 && folders.length > 0 && (
          <div className="sidebar__section-label">Ungrouped</div>
        )}

        {rootWorkspaces.map((workspace) => renderWorkspace(workspace, true))}
      </div>

      <div className="sidebar__footer">
        {newFolderOpen ? (
          <div className="sidebar__inline-form">
            <input
              className="sidebar__save-input"
              placeholder="Folder name..."
              value={newFolderValue}
              onChange={(e) => setNewFolderValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newFolderValue.trim()) submitNewFolder();
                if (e.key === 'Escape') { setNewFolderOpen(false); setNewFolderValue(''); setNewFolderTargetWorkspaceId(null); }
              }}
              autoFocus
            />
            <button className="sidebar__inline-form-btn" onClick={submitNewFolder}>Add</button>
          </div>
        ) : saveInputOpen ? (
          <input
            className="sidebar__save-input"
            placeholder="Session name..."
            value={saveInputValue}
            onChange={(e) => setSaveInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && saveInputValue.trim()) {
                onSaveSession?.(saveInputValue.trim());
                setSaveInputOpen(false);
                setSaveInputValue('');
              }
              if (e.key === 'Escape') { setSaveInputOpen(false); setSaveInputValue(''); }
            }}
            onBlur={() => { setSaveInputOpen(false); setSaveInputValue(''); }}
            autoFocus
          />
        ) : (
          <>
            <button className="sidebar__footer-btn" onClick={() => setArchiveManagerOpen(true)} title="Open archive manager">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h10A1.5 1.5 0 0 1 14.5 3v2A1.5 1.5 0 0 1 13 6.5v6A1.5 1.5 0 0 1 11.5 14h-7A1.5 1.5 0 0 1 3 12.5v-6A1.5 1.5 0 0 1 1.5 5V3zm1.5-.5a.5.5 0 0 0-.5.5v2c0 .276.224.5.5.5h10a.5.5 0 0 0 .5-.5V3a.5.5 0 0 0-.5-.5H3zm1 4v6a.5.5 0 0 0 .5.5h7a.5.5 0 0 0 .5-.5v-6H4zm2 1h4v1H6v-1z"/></svg>
            </button>
            <button className="sidebar__footer-btn" onClick={() => handleCreateFolder()} title="New folder">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1 3.5A1.5 1.5 0 0 1 2.5 2h2.764c.958 0 1.76.56 2.311 1.184C7.985 3.648 8.48 4 9 4h4.5A1.5 1.5 0 0 1 15 5.5v1h-1v-1a.5.5 0 0 0-.5-.5H9c-.964 0-1.71-.572-2.331-1.184C6.268 3.394 5.762 3 5.264 3H2.5a.5.5 0 0 0-.5.5v9a.5.5 0 0 0 .5.5H8v1H2.5A1.5 1.5 0 0 1 1 12.5v-9zm11.5 4a.5.5 0 0 1 .5.5V10h2a.5.5 0 0 1 0 1h-2v2a.5.5 0 0 1-1 0v-2h-2a.5.5 0 0 1 0-1h2V8a.5.5 0 0 1 .5-.5z"/></svg>
            </button>
            <button className="sidebar__footer-btn" onClick={() => setSaveInputOpen(true)} title="Save session">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M2 1a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V4.414A1 1 0 0 0 14.707 4L12 1.293A1 1 0 0 0 11.586 1H2zm0 1h1v3.5a.5.5 0 0 0 .5.5h7a.5.5 0 0 0 .5-.5V2h.586L14 4.414V14H2V2zm3 0v3h5V2H5zm3 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/></svg>
            </button>
            <button className="sidebar__footer-btn" onClick={() => setSessionMenuOpen(!sessionMenuOpen)} title="Load session">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1 3.5A1.5 1.5 0 0 1 2.5 2h2.764c.958 0 1.76.56 2.311 1.184C7.985 3.648 8.48 4 9 4h4.5A1.5 1.5 0 0 1 15 5.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 1 12.5v-9zM2.5 3a.5.5 0 0 0-.5.5V6h12v-.5a.5.5 0 0 0-.5-.5H9c-.964 0-1.71-.572-2.331-1.184C6.268 3.394 5.762 3 5.264 3H2.5zM14 7H2v5.5a.5.5 0 0 0 .5.5h11a.5.5 0 0 0 .5-.5V7z"/></svg>
            </button>
            <button className="sidebar__new-btn" onClick={onCreate} title="New workspace">
              +
            </button>
          </>
        )}
        {sessionMenuOpen && (
          <SessionMenu
            onLoad={(name) => { onLoadSession?.(name); setSessionMenuOpen(false); }}
            onClose={() => setSessionMenuOpen(false)}
          />
        )}
      </div>

      <ArchiveManager
        open={archiveManagerOpen}
        archivedFolders={archivedFolders}
        archivedWorkspaces={archivedWorkspaces}
        onClose={() => setArchiveManagerOpen(false)}
        onRestoreFolder={(id) => { restoreArchivedFolder(id as any); setArchiveManagerOpen(false); }}
        onRestoreWorkspace={(id) => { restoreArchivedWorkspace(id as any); setArchiveManagerOpen(false); }}
        onDeleteFolder={(id) => openConfirm('Delete archived folder?', 'This will permanently remove the archived folder and all saved workspace state inside it.', () => deleteArchivedFolder(id as any), 'Delete')}
        onDeleteWorkspace={(id) => openConfirm('Delete archived workspace?', 'This will permanently remove the archived workspace from Archive.', () => deleteArchivedWorkspace(id as any), 'Delete')}
      />

      <ConfirmDialog
        open={!!confirmState}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Archive'}
        danger
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          const action = confirmState?.onConfirm;
          setConfirmState(null);
          action?.();
        }}
      />

      <SidebarResizeHandle onWidthChange={handleResizeDelta} />

      {contextMenu && (
        <WorkspaceContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          workspaceId={contextMenu.workspaceId}
          workspace={workspaces.find((workspace) => workspace.id === contextMenu.workspaceId)!}
          onClose={closeContextMenu}
          onPin={handlePin}
          onRename={onRename}
          onSetColor={handleSetColor}
          onMoveUp={handleMoveUp}
          onMoveDown={handleMoveDown}
          onMoveToTop={handleMoveToTop}
          onCloseWorkspace={(id) => { handleArchiveWorkspace(id); closeContextMenu(); }}
          onCloseOthers={(id) => { handleCloseOthers(id); closeContextMenu(); }}
          onMarkRead={handleMarkRead}
          onMarkUnread={handleMarkUnread}
          folders={folders}
          currentFolderId={workspaceFolderMap.get(contextMenu.workspaceId) as any}
          onMoveToFolder={(workspaceId, folderId) => moveWorkspaceToFolder(workspaceId, folderId)}
          onCreateFolder={(workspaceId) => handleCreateFolder(workspaceId)}
        />
      )}
    </div>
  );
}
