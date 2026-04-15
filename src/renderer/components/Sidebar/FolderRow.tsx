import React, { useEffect, useRef, useState } from 'react';
import { WorkspaceFolder } from '../../../shared/types';

interface FolderRowProps {
  folder: WorkspaceFolder;
  onToggle: () => void;
  onRename: (title: string) => void;
  onArchive: () => void;
  children?: React.ReactNode;
}

export default function FolderRow({ folder, onToggle, onRename, onArchive, children }: FolderRowProps) {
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

  return (
    <div className="sidebar-folder">
      <div className="sidebar-folder__row">
        <button className="sidebar-folder__toggle" onClick={onToggle} title={folder.expanded ? 'Collapse folder' : 'Expand folder'}>
          {folder.expanded ? '▾' : '▸'}
        </button>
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
            <span className="sidebar-folder__icon">📁</span>
            <span>{folder.title}</span>
            <span className="sidebar-folder__count">{folder.workspaceIds.length}</span>
          </button>
        )}
        <div className="sidebar-folder__actions">
          <button className="sidebar-folder__action" onClick={() => setRenaming(true)} title="Rename folder">
            ✎
          </button>
          <button className="sidebar-folder__action" onClick={onArchive} title="Archive folder">
            🗄
          </button>
        </div>
      </div>
      {folder.expanded && <div className="sidebar-folder__children">{children}</div>}
    </div>
  );
}
