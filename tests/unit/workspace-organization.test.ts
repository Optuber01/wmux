import { describe, it, expect, beforeEach } from 'vitest';
import { create } from 'zustand';
import { createWorkspaceSlice, WorkspaceSlice } from '../../src/renderer/store/workspace-slice';
import { WorkspaceId } from '../../src/shared/types';

function makeStore() {
  return create<WorkspaceSlice>()((...args) => ({
    ...createWorkspaceSlice(...args),
  }));
}

describe('workspace organization', () => {
  let useStore: ReturnType<typeof makeStore>;
  let firstId: WorkspaceId;
  let secondId: WorkspaceId;

  beforeEach(() => {
    useStore = makeStore();
    firstId = useStore.getState().createWorkspace({ title: 'First' });
    secondId = useStore.getState().createWorkspace({ title: 'Second' });
  });

  it('moves workspaces into folders', () => {
    const folderId = useStore.getState().createFolder('Temporary');
    useStore.getState().moveWorkspaceToFolder(firstId, folderId);
    const folder = useStore.getState().folders[0];
    expect(folder.title).toBe('Temporary');
    expect(folder.workspaceIds).toContain(firstId);
  });

  it('archives workspaces instead of deleting them', () => {
    useStore.getState().archiveWorkspace(firstId);
    expect(useStore.getState().workspaces.some((workspace) => workspace.id === firstId)).toBe(false);
    expect(useStore.getState().archivedWorkspaces[0]?.workspace.id).toBe(firstId);
  });

  it('archives folders with their workspaces', () => {
    const folderId = useStore.getState().createFolder('Holding');
    useStore.getState().moveWorkspaceToFolder(firstId, folderId);
    useStore.getState().moveWorkspaceToFolder(secondId, folderId);
    useStore.getState().archiveFolder(folderId);
    expect(useStore.getState().folders).toHaveLength(0);
    expect(useStore.getState().archivedFolders[0]?.workspaces).toHaveLength(2);
    expect(useStore.getState().workspaces).toHaveLength(0);
  });

  it('restores archived workspace back into its source folder', () => {
    const folderId = useStore.getState().createFolder('Temporary');
    useStore.getState().moveWorkspaceToFolder(firstId, folderId);
    useStore.getState().archiveWorkspace(firstId);
    const archivedId = useStore.getState().archivedWorkspaces[0].id;
    useStore.getState().restoreArchivedWorkspace(archivedId);
    expect(useStore.getState().workspaces.some((workspace) => workspace.id === firstId)).toBe(true);
    expect(useStore.getState().folders[0].workspaceIds).toContain(firstId);
  });
});
