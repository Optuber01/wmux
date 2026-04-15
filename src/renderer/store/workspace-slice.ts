import { StateCreator } from 'zustand';
import { v4 as uuid } from 'uuid';
import {
  WorkspaceId,
  WorkspaceInfo,
  SplitNode,
  WorkspaceFolder,
  FolderId,
  ArchivedWorkspace,
  ArchivedFolder,
  ArchivedItemId,
} from '../../shared/types';
import { createLeaf } from './split-utils';

function removeWorkspaceFromFolders(folders: WorkspaceFolder[], workspaceId: WorkspaceId): WorkspaceFolder[] {
  return folders.map((folder) => ({
    ...folder,
    workspaceIds: folder.workspaceIds.filter((id) => id !== workspaceId),
  }));
}

function findFolderForWorkspace(folders: WorkspaceFolder[], workspaceId: WorkspaceId): WorkspaceFolder | undefined {
  return folders.find((folder) => folder.workspaceIds.includes(workspaceId));
}

function getNextActiveWorkspaceId(workspaces: WorkspaceInfo[], removedId: WorkspaceId, currentActiveId: WorkspaceId | null): WorkspaceId | null {
  if (currentActiveId !== removedId) return currentActiveId;
  if (workspaces.length === 0) return null;
  const remaining = workspaces.filter((workspace) => workspace.id !== removedId);
  return remaining[0]?.id ?? null;
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface WorkspaceSlice {
  workspaces: WorkspaceInfo[];
  activeWorkspaceId: WorkspaceId | null;
  folders: WorkspaceFolder[];
  archivedWorkspaces: ArchivedWorkspace[];
  archivedFolders: ArchivedFolder[];

  createWorkspace(options?: Partial<WorkspaceInfo>): WorkspaceId;
  closeWorkspace(id: WorkspaceId): void;
  archiveWorkspace(id: WorkspaceId): void;
  archiveFolder(id: FolderId): void;
  restoreArchivedWorkspace(id: ArchivedItemId): void;
  restoreArchivedFolder(id: ArchivedItemId): void;
  deleteArchivedWorkspace(id: ArchivedItemId): void;
  deleteArchivedFolder(id: ArchivedItemId): void;
  selectWorkspace(id: WorkspaceId): void;
  renameWorkspace(id: WorkspaceId, title: string): void;
  reorderWorkspaces(ids: WorkspaceId[]): void;
  updateWorkspaceMetadata(id: WorkspaceId, partial: Partial<WorkspaceInfo>): void;
  updateSplitTree(id: WorkspaceId, tree: SplitNode): void;
  replaceAllWorkspaces(
    workspaces: Array<Partial<WorkspaceInfo>>,
    activeWorkspaceId?: WorkspaceId | null,
    extras?: {
      folders?: WorkspaceFolder[];
      archivedWorkspaces?: ArchivedWorkspace[];
      archivedFolders?: ArchivedFolder[];
    },
  ): void;
  createFolder(title?: string): FolderId;
  renameFolder(id: FolderId, title: string): void;
  reorderFolders(ids: FolderId[]): void;
  reorderFolderWorkspaces(folderId: FolderId, ids: WorkspaceId[]): void;
  toggleFolderExpanded(id: FolderId): void;
  moveWorkspaceToFolder(workspaceId: WorkspaceId, folderId: FolderId | null): void;
}

// ─── Slice creator ───────────────────────────────────────────────────────────

export const createWorkspaceSlice: StateCreator<WorkspaceSlice> = (set, get) => ({
  workspaces: [],
  activeWorkspaceId: null,
  folders: [],
  archivedWorkspaces: [],
  archivedFolders: [],

  createWorkspace(options = {}): WorkspaceId {
    const id: WorkspaceId = options.id ?? (`ws-${uuid()}` as WorkspaceId);
    const splitTree = options.splitTree ?? createLeaf();
    const workspace: WorkspaceInfo = {
      id,
      title: options.title ?? `Workspace ${get().workspaces.length + 1}`,
      pinned: options.pinned ?? false,
      shell: options.shell || '',
      splitTree,
      unreadCount: options.unreadCount ?? 0,
      customColor: options.customColor,
      gitBranch: options.gitBranch,
      gitDirty: options.gitDirty,
      cwd: options.cwd,
      sessionSyncCwds: options.sessionSyncCwds,
      prNumber: options.prNumber,
      prStatus: options.prStatus,
      prLabel: options.prLabel,
      ports: options.ports,
      notificationText: options.notificationText,
      shellState: options.shellState,
      browserUrl: options.browserUrl,
      browserOpen: options.browserOpen ?? true,
    };

    set((state) => {
      const isFirst = state.workspaces.length === 0;
      return {
        workspaces: [...state.workspaces, workspace],
        activeWorkspaceId: isFirst ? id : state.activeWorkspaceId,
      };
    });

    return id;
  },

  closeWorkspace(id: WorkspaceId): void {
    get().archiveWorkspace(id);
  },

  archiveWorkspace(id: WorkspaceId): void {
    set((state) => {
      const workspace = state.workspaces.find((w) => w.id === id);
      if (!workspace) return state;

      const sourceFolder = findFolderForWorkspace(state.folders, id);
      const remainingWorkspaces = state.workspaces.filter((w) => w.id !== id);
      const folders = removeWorkspaceFromFolders(state.folders, id);
      const archivedEntry: ArchivedWorkspace = {
        id: `arch-${uuid()}` as ArchivedItemId,
        archivedAt: Date.now(),
        workspace,
        sourceFolderId: sourceFolder?.id,
        sourceFolderTitle: sourceFolder?.title,
      };

      return {
        workspaces: remainingWorkspaces,
        folders,
        archivedWorkspaces: [archivedEntry, ...state.archivedWorkspaces],
        activeWorkspaceId: getNextActiveWorkspaceId(state.workspaces, id, state.activeWorkspaceId),
      };
    });
  },

  archiveFolder(id: FolderId): void {
    set((state) => {
      const folder = state.folders.find((entry) => entry.id === id);
      if (!folder) return state;

      const workspacesToArchive = state.workspaces.filter((workspace) => folder.workspaceIds.includes(workspace.id));
      const archivedFolder: ArchivedFolder = {
        id: `arch-${uuid()}` as ArchivedItemId,
        archivedAt: Date.now(),
        folder: {
          ...folder,
          workspaceIds: workspacesToArchive.map((workspace) => workspace.id),
        },
        workspaces: workspacesToArchive,
      };

      const archivedIds = new Set(workspacesToArchive.map((workspace) => workspace.id));
      const remainingWorkspaces = state.workspaces.filter((workspace) => !archivedIds.has(workspace.id));
      const remainingFolders = state.folders.filter((entry) => entry.id !== id);
      const nextActiveId = archivedIds.has(state.activeWorkspaceId as WorkspaceId)
        ? (remainingWorkspaces[0]?.id ?? null)
        : state.activeWorkspaceId;

      return {
        workspaces: remainingWorkspaces,
        folders: remainingFolders,
        archivedFolders: [archivedFolder, ...state.archivedFolders],
        activeWorkspaceId: nextActiveId,
      };
    });
  },

  restoreArchivedWorkspace(id: ArchivedItemId): void {
    set((state) => {
      const archivedEntry = state.archivedWorkspaces.find((entry) => entry.id === id);
      if (!archivedEntry) return state;
      if (state.workspaces.some((workspace) => workspace.id === archivedEntry.workspace.id)) {
        return {
          archivedWorkspaces: state.archivedWorkspaces.filter((entry) => entry.id !== id),
        };
      }

      let folders = state.folders;
      if (archivedEntry.sourceFolderId) {
        const existingFolder = folders.find((folder) => folder.id === archivedEntry.sourceFolderId);
        if (existingFolder) {
          folders = folders.map((folder) => (
            folder.id === archivedEntry.sourceFolderId
              ? { ...folder, workspaceIds: [...folder.workspaceIds, archivedEntry.workspace.id] }
              : folder
          ));
        } else {
          folders = [...folders, {
            id: archivedEntry.sourceFolderId,
            title: archivedEntry.sourceFolderTitle || 'Restored Folder',
            expanded: true,
            workspaceIds: [archivedEntry.workspace.id],
          }];
        }
      }

      return {
        workspaces: [...state.workspaces, archivedEntry.workspace],
        folders,
        archivedWorkspaces: state.archivedWorkspaces.filter((entry) => entry.id !== id),
        activeWorkspaceId: archivedEntry.workspace.id,
      };
    });
  },

  restoreArchivedFolder(id: ArchivedItemId): void {
    set((state) => {
      const archivedEntry = state.archivedFolders.find((entry) => entry.id === id);
      if (!archivedEntry) return state;

      const existingWorkspaceIds = new Set(state.workspaces.map((workspace) => workspace.id));
      const restoredWorkspaces = archivedEntry.workspaces.filter((workspace) => !existingWorkspaceIds.has(workspace.id));
      const restoredWorkspaceIds = restoredWorkspaces.map((workspace) => workspace.id);
      const folders = state.folders.some((folder) => folder.id === archivedEntry.folder.id)
        ? state.folders
        : [...state.folders, { ...archivedEntry.folder, workspaceIds: restoredWorkspaceIds }];

      return {
        workspaces: [...state.workspaces, ...restoredWorkspaces],
        folders,
        archivedFolders: state.archivedFolders.filter((entry) => entry.id !== id),
        activeWorkspaceId: restoredWorkspaces[0]?.id ?? state.activeWorkspaceId,
      };
    });
  },

  deleteArchivedWorkspace(id: ArchivedItemId): void {
    set((state) => ({
      archivedWorkspaces: state.archivedWorkspaces.filter((entry) => entry.id !== id),
    }));
  },

  deleteArchivedFolder(id: ArchivedItemId): void {
    set((state) => ({
      archivedFolders: state.archivedFolders.filter((entry) => entry.id !== id),
    }));
  },

  selectWorkspace(id: WorkspaceId): void {
    set({ activeWorkspaceId: id });
  },

  renameWorkspace(id: WorkspaceId, title: string): void {
    set((state) => ({
      workspaces: state.workspaces.map((w) => (w.id === id ? { ...w, title } : w)),
      archivedWorkspaces: state.archivedWorkspaces.map((entry) => (
        entry.workspace.id === id
          ? { ...entry, workspace: { ...entry.workspace, title } }
          : entry
      )),
    }));
  },

  reorderWorkspaces(ids: WorkspaceId[]): void {
    set((state) => {
      const map = new Map(state.workspaces.map((w) => [w.id, w]));
      const reordered = ids.flatMap((id) => {
        const workspace = map.get(id);
        return workspace ? [workspace] : [];
      });
      const untouched = state.workspaces.filter((workspace) => !ids.includes(workspace.id));
      return { workspaces: [...reordered, ...untouched] };
    });
  },

  updateWorkspaceMetadata(id: WorkspaceId, partial: Partial<WorkspaceInfo>): void {
    set((state) => ({
      workspaces: state.workspaces.map((w) => (w.id === id ? { ...w, ...partial } : w)),
    }));
  },

  updateSplitTree(id: WorkspaceId, tree: SplitNode): void {
    set((state) => ({
      workspaces: state.workspaces.map((w) => (w.id === id ? { ...w, splitTree: tree } : w)),
    }));
  },

  replaceAllWorkspaces(
    workspaceConfigs: Array<Partial<WorkspaceInfo>>,
    desiredActiveWorkspaceId?: WorkspaceId | null,
    extras?: {
      folders?: WorkspaceFolder[];
      archivedWorkspaces?: ArchivedWorkspace[];
      archivedFolders?: ArchivedFolder[];
    },
  ): void {
    const newWorkspaces: WorkspaceInfo[] = workspaceConfigs.map((config, index) => ({
      id: config.id ?? (`ws-${uuid()}` as WorkspaceId),
      title: config.title ?? `Workspace ${index + 1}`,
      pinned: config.pinned ?? false,
      shell: config.shell || '',
      splitTree: config.splitTree ?? createLeaf(),
      unreadCount: config.unreadCount ?? 0,
      customColor: config.customColor,
      gitBranch: config.gitBranch,
      gitDirty: config.gitDirty,
      cwd: config.cwd,
      sessionSyncCwds: config.sessionSyncCwds,
      prNumber: config.prNumber,
      prStatus: config.prStatus,
      prLabel: config.prLabel,
      ports: config.ports,
      notificationText: config.notificationText,
      shellState: config.shellState,
      browserUrl: config.browserUrl,
      browserOpen: config.browserOpen ?? true,
    }));

    const activeWorkspaceId = desiredActiveWorkspaceId && newWorkspaces.some((w) => w.id === desiredActiveWorkspaceId)
      ? desiredActiveWorkspaceId
      : (newWorkspaces[0]?.id ?? null);

    const workspaceIds = new Set(newWorkspaces.map((workspace) => workspace.id));
    const folders = (extras?.folders || [])
      .map((folder) => ({
        ...folder,
        workspaceIds: folder.workspaceIds.filter((workspaceId) => workspaceIds.has(workspaceId)),
      }))
      .filter((folder) => folder.workspaceIds.length > 0 || folder.title.trim().length > 0);

    set({
      workspaces: newWorkspaces,
      activeWorkspaceId,
      folders,
      archivedWorkspaces: extras?.archivedWorkspaces || [],
      archivedFolders: extras?.archivedFolders || [],
    });
  },

  createFolder(title = 'Folder'): FolderId {
    const id = `folder-${uuid()}` as FolderId;
    set((state) => ({
      folders: [...state.folders, { id, title, expanded: true, workspaceIds: [] }],
    }));
    return id;
  },

  renameFolder(id: FolderId, title: string): void {
    set((state) => ({
      folders: state.folders.map((folder) => (folder.id === id ? { ...folder, title } : folder)),
      archivedFolders: state.archivedFolders.map((entry) => (
        entry.folder.id === id
          ? { ...entry, folder: { ...entry.folder, title } }
          : entry
      )),
      archivedWorkspaces: state.archivedWorkspaces.map((entry) => (
        entry.sourceFolderId === id
          ? { ...entry, sourceFolderTitle: title }
          : entry
      )),
    }));
  },

  reorderFolders(ids: FolderId[]): void {
    set((state) => {
      const map = new Map(state.folders.map((folder) => [folder.id, folder]));
      const reordered = ids.flatMap((id) => {
        const folder = map.get(id);
        return folder ? [folder] : [];
      });
      const untouched = state.folders.filter((folder) => !ids.includes(folder.id));
      return { folders: [...reordered, ...untouched] };
    });
  },

  reorderFolderWorkspaces(folderId: FolderId, ids: WorkspaceId[]): void {
    set((state) => ({
      folders: state.folders.map((folder) => {
        if (folder.id !== folderId) return folder;
        const existing = new Set(folder.workspaceIds);
        const reordered = ids.filter((id) => existing.has(id));
        const untouched = folder.workspaceIds.filter((id) => !reordered.includes(id));
        return { ...folder, workspaceIds: [...reordered, ...untouched] };
      }),
    }));
  },

  toggleFolderExpanded(id: FolderId): void {
    set((state) => ({
      folders: state.folders.map((folder) => (
        folder.id === id ? { ...folder, expanded: !folder.expanded } : folder
      )),
    }));
  },

  moveWorkspaceToFolder(workspaceId: WorkspaceId, folderId: FolderId | null): void {
    set((state) => {
      const folders = removeWorkspaceFromFolders(state.folders, workspaceId).map((folder) => {
        if (folder.id !== folderId) return folder;
        return { ...folder, workspaceIds: [...folder.workspaceIds, workspaceId] };
      });
      return { folders };
    });
  },
});
