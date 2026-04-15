import React, { useEffect, useRef, useState } from 'react';
import { FolderId, WorkspaceFolder, WorkspaceId } from '../../../shared/types';

interface FolderRowProps {
  folder: WorkspaceFolder;
  onToggle: () => void;
  onRename: (title: string) => void;
  onArchive: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDropWorkspace: (workspaceId: WorkspaceId) => void;
  draggable?: boolean;
  isDragOver?: boolean;
  onDragStart?: (event: React.DragEvent, folderId: FolderId) => void;
  onDragOver?: (event: React.DragEvent, folderId: FolderId) => void;
  onDrop?: (event: React.DragEvent, folderId: FolderId) => void;
  onDragEnd?: () => void;
  children?: React.ReactNode;
}

export default function FolderRow({
  folder,
  onToggle,
  onRename,
  onArchive,
  onMoveUp,
  onMoveDown,
  onDropWorkspace,
  draggable = false,
  isDragOver = false,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  children,
}: FolderRowProps) {
  const [renaming, setRenaming] = useState(false);
  const [value, setValue] = useState(folder.title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (renaming) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [renaming]);

  useEffect(() => {
    setValue(folder.title);
  }, [folder.title]);

  const commitRename = () => {
    const trimmed = value.trim();
    if (trimmed && trimmed !== folder.title) onRename(trimmed);
    setRenaming(false);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const workspaceId = event.dataTransfer.getData('application/wmux-workspace');
    if (workspaceId) {
      onDropWorkspace(workspaceId as WorkspaceId);
      return;
    }
    onDrop?.(event, folder.id);
  };

  return (
    <div className={`sidebar-folder ${isDragOver ? 'sidebar-folder--drag-over' : ''}`}>
      <div
        className="sidebar-folder__row"
        draggable={draggable}
        onDragStart={draggable ? (event) => onDragStart?.(event, folder.id) : undefined}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          onDragOver?.(event, folder.id);
        }}
        onDrop={handleDrop}
        onDragEnd={onDragEnd}
      >
        <button className="sidebar-folder__toggle" onClick={onToggle} title={folder.expanded ? 'Collapse folder' : 'Expand folder'}>
          {folder.expanded ? '▾' : '▸'}
        </button>
        <span className="sidebar-folder__icon" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h2.54c.48 0 .93.23 1.21.62l.49.68c.1.14.26.2.43.2H13A1.5 1.5 0 0 1 14.5 4.5v6A2 2 0 0 1 12.5 12.5h-9A2 2 0 0 1 1.5 10.5V3zm1 0v7.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-6a.5.5 0 0 0-.5-.5H7.67a1.5 1.5 0 0 1-1.21-.62l-.49-.68A.5.5 0 0 0 5.54 2.5H3a.5.5 0 0 0-.5.5z"/></svg>
        </span>
        {renaming ? (
          <input
            ref={inputRef}
            className="sidebar-folder__rename-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') {
                setValue(folder.title);
                setRenaming(false);
              }
              e.stopPropagation();
            }}
          />
        ) : (
          <button className="sidebar-folder__title" onClick={onToggle} onDoubleClick={() => setRenaming(true)}>
            <span className="sidebar-folder__title-text">{folder.title}</span>
            <span className="sidebar-folder__count">{folder.workspaceIds.length}</span>
          </button>
        )}
        <div className="sidebar-folder__actions">
          <button className="sidebar-folder__action" onClick={onMoveUp} title="Move folder up">↑</button>
          <button className="sidebar-folder__action" onClick={onMoveDown} title="Move folder down">↓</button>
          <button className="sidebar-folder__action" onClick={() => setRenaming(true)} title="Rename folder">✎</button>
          <button className="sidebar-folder__action" onClick={onArchive} title="Archive folder">✕</button>
        </div>
      </div>
      {folder.expanded && <div className="sidebar-folder__children">{children}</div>}
    </div>
  );
}
