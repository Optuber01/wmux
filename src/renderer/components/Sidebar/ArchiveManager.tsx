import React, { useMemo, useState } from 'react';
import { ArchivedFolder, ArchivedWorkspace } from '../../../shared/types';

interface ArchiveManagerProps {
  open: boolean;
  archivedFolders: ArchivedFolder[];
  archivedWorkspaces: ArchivedWorkspace[];
  onClose: () => void;
  onRestoreFolder: (id: string) => void;
  onRestoreWorkspace: (id: string) => void;
  onDeleteFolder: (id: string) => void;
  onDeleteWorkspace: (id: string) => void;
}

function formatDate(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString();
  } catch {
    return '';
  }
}

export default function ArchiveManager({
  open,
  archivedFolders,
  archivedWorkspaces,
  onClose,
  onRestoreFolder,
  onRestoreWorkspace,
  onDeleteFolder,
  onDeleteWorkspace,
}: ArchiveManagerProps) {
  const [query, setQuery] = useState('');

  const filteredFolders = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return archivedFolders;
    return archivedFolders.filter((entry) => {
      if (entry.folder.title.toLowerCase().includes(q)) return true;
      return entry.workspaces.some((workspace) => workspace.title.toLowerCase().includes(q));
    });
  }, [archivedFolders, query]);

  const filteredWorkspaces = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return archivedWorkspaces;
    return archivedWorkspaces.filter((entry) => {
      return entry.workspace.title.toLowerCase().includes(q)
        || entry.workspace.cwd?.toLowerCase().includes(q)
        || entry.sourceFolderTitle?.toLowerCase().includes(q);
    });
  }, [archivedWorkspaces, query]);

  if (!open) return null;

  return (
    <div className="archive-manager__backdrop" onClick={onClose}>
      <div className="archive-manager" onClick={(e) => e.stopPropagation()}>
        <div className="archive-manager__header">
          <div>
            <div className="archive-manager__title">Archive</div>
            <div className="archive-manager__subtitle">Restore, search, or permanently remove old projects.</div>
          </div>
          <button className="archive-manager__close" onClick={onClose}>×</button>
        </div>

        <input
          className="archive-manager__search"
          placeholder="Search archived projects and folders..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />

        <div className="archive-manager__body">
          <section className="archive-manager__section">
            <div className="archive-manager__section-title">Archived folders</div>
            {filteredFolders.length === 0 ? (
              <div className="archive-manager__empty">No archived folders.</div>
            ) : filteredFolders.map((entry) => (
              <div key={entry.id} className="archive-manager__card">
                <div className="archive-manager__card-header">
                  <div>
                    <div className="archive-manager__card-title">📁 {entry.folder.title}</div>
                    <div className="archive-manager__card-meta">{entry.workspaces.length} workspaces • Archived {formatDate(entry.archivedAt)}</div>
                  </div>
                  <div className="archive-manager__actions">
                    <button className="archive-manager__btn" onClick={() => onRestoreFolder(entry.id)}>Restore</button>
                    <button className="archive-manager__btn archive-manager__btn--danger" onClick={() => onDeleteFolder(entry.id)}>Delete</button>
                  </div>
                </div>
                <div className="archive-manager__workspace-list">
                  {entry.workspaces.map((workspace) => (
                    <div key={workspace.id} className="archive-manager__workspace-pill">{workspace.title}</div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          <section className="archive-manager__section">
            <div className="archive-manager__section-title">Archived workspaces</div>
            {filteredWorkspaces.length === 0 ? (
              <div className="archive-manager__empty">No archived workspaces.</div>
            ) : filteredWorkspaces.map((entry) => (
              <div key={entry.id} className="archive-manager__card">
                <div className="archive-manager__card-header">
                  <div>
                    <div className="archive-manager__card-title">{entry.workspace.title}</div>
                    <div className="archive-manager__card-meta">
                      Archived {formatDate(entry.archivedAt)}
                      {entry.sourceFolderTitle ? ` • From ${entry.sourceFolderTitle}` : ''}
                    </div>
                  </div>
                  <div className="archive-manager__actions">
                    <button className="archive-manager__btn" onClick={() => onRestoreWorkspace(entry.id)}>Restore</button>
                    <button className="archive-manager__btn archive-manager__btn--danger" onClick={() => onDeleteWorkspace(entry.id)}>Delete</button>
                  </div>
                </div>
                {entry.workspace.cwd && (
                  <div className="archive-manager__card-meta archive-manager__card-meta--path">{entry.workspace.cwd}</div>
                )}
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
