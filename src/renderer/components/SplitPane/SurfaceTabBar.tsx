import React, { useState, useEffect, useRef, useCallback } from 'react';
import { SurfaceRef, SurfaceId, PaneId, WorkspaceId, ShellInfo } from '../../../shared/types';
import { useStore } from '../../store';

interface SurfaceTabBarProps {
  workspaceId: WorkspaceId;
  paneId: PaneId;
  workspaceShell?: string;
  surfaces: SurfaceRef[];
  activeSurfaceIndex: number;
  onSelect: (index: number) => void;
  onClose: (surfaceId: SurfaceId) => void;
  onNew: (shell?: string) => void;
  onClosePane?: () => void;
  onSplitRight?: () => void;
  onSplitDown?: () => void;
  onResizeWidth?: (direction: 'grow' | 'shrink') => void;
  onResizeHeight?: (direction: 'grow' | 'shrink') => void;
  onBalanceLayout?: () => void;
  onDropSurface?: (sourcePaneId: PaneId, surfaceId: SurfaceId, targetPaneId: PaneId) => void;
  onReorderSurface?: (surfaceId: SurfaceId, newIndex: number) => void;
  isDragActive?: boolean;
  isFocused?: boolean;
}

function surfaceIcon(type: string, isAgent: boolean): string {
  if (isAgent) return '>_';
  switch (type) {
    case 'terminal': return '>';
    case 'browser': return '◎';
    case 'markdown': return '¶';
    case 'diff': return '±';
    default: return '○';
  }
}

function getShellLabel(shell?: string): string | null {
  if (!shell) return null;
  const normalized = shell.replace(/\\/g, '/').split('/').pop()?.toLowerCase() || shell.toLowerCase();
  if (normalized === 'pwsh.exe' || normalized === 'pwsh') return 'PowerShell';
  if (normalized === 'powershell.exe' || normalized === 'powershell') return 'Windows PowerShell';
  if (normalized === 'cmd.exe' || normalized === 'cmd') return 'Command Prompt';
  if (normalized === 'bash.exe' || normalized === 'bash') return 'Bash';
  if (normalized === 'zsh' || normalized === 'zsh.exe') return 'Zsh';
  if (normalized === 'wsl.exe' || normalized === 'wsl') return 'WSL';
  if (normalized === 'git-bash.exe') return 'Git Bash';
  return normalized.replace(/\.exe$/i, '').replace(/[-_]/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function surfaceLabel(surface: SurfaceRef, agentLabel?: string, workspaceShell?: string): string {
  if (surface.customTitle) return surface.customTitle;
  if (agentLabel) return agentLabel;
  switch (surface.type) {
    case 'terminal': return getShellLabel(surface.shell || workspaceShell) || 'Terminal';
    case 'browser': return 'Browser';
    case 'markdown': return 'Markdown';
    case 'diff': return 'Diff';
    default: return 'Tab';
  }
}

export default function SurfaceTabBar({
  workspaceId,
  paneId,
  workspaceShell,
  surfaces,
  activeSurfaceIndex,
  onSelect,
  onClose,
  onNew,
  onClosePane,
  onSplitRight,
  onSplitDown,
  onDropSurface,
  onReorderSurface,
  isDragActive,
  isFocused,
  onResizeWidth,
  onResizeHeight,
  onBalanceLayout,
}: SurfaceTabBarProps) {
  const [draggingSurfaceId, setDraggingSurfaceId] = useState<SurfaceId | null>(null);
  const [insertIndex, setInsertIndex] = useState<number | null>(null);
  const [renamingId, setRenamingId] = useState<SurfaceId | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [shellMenuOpen, setShellMenuOpen] = useState(false);
  const [availableShells, setAvailableShells] = useState<ShellInfo[]>([]);
  const shellMenuRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const agentMeta = useStore((state) => state.agentMeta);
  const renameSurface = useStore((state) => state.renameSurface);
  const workspacePrefs = useStore((state) => state.workspacePrefs);
  const getAgentMeta = (surfaceId: string) => agentMeta.get(surfaceId as any);

  // Start rename for the active surface
  const startRename = useCallback(() => {
    const activeSurface = surfaces[activeSurfaceIndex];
    if (!activeSurface) return;
    setRenamingId(activeSurface.id);
    setRenameValue(activeSurface.customTitle || '');
  }, [surfaces, activeSurfaceIndex]);

  // Commit rename
  const commitRename = useCallback(() => {
    if (renamingId) {
      renameSurface(workspaceId, paneId, renamingId, renameValue.trim());
    }
    setRenamingId(null);
    setRenameValue('');
  }, [renamingId, workspaceId, paneId, renameValue, renameSurface]);

  // Cancel rename
  const cancelRename = useCallback(() => {
    setRenamingId(null);
    setRenameValue('');
  }, []);

  // Listen for keyboard shortcut rename event (only when focused)
  useEffect(() => {
    if (!isFocused) return;
    const handler = () => startRename();
    document.addEventListener('wmux:rename-surface', handler);
    return () => document.removeEventListener('wmux:rename-surface', handler);
  }, [isFocused, startRename]);

  // Auto-focus rename input
  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  useEffect(() => {
    let mounted = true;
    window.wmux?.system?.getShells?.().then((shells: ShellInfo[]) => {
      if (!mounted) return;
      setAvailableShells(shells || []);
    }).catch(() => {
      if (!mounted) return;
      setAvailableShells([]);
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!shellMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (shellMenuRef.current && !shellMenuRef.current.contains(event.target as Node)) {
        setShellMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [shellMenuOpen]);

  const openNewTerminal = useCallback((shell?: string) => {
    onNew(shell || workspacePrefs.defaultShell || undefined);
    setShellMenuOpen(false);
  }, [onNew, workspacePrefs.defaultShell]);

  // Always show tab bar (even for 1 surface — like browser tabs)
  return (
    <div
      className="surface-tab-bar"
      role="tablist"
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }}
      onDrop={(e) => {
        e.preventDefault();
        const savedInsertIndex = insertIndex;
        setInsertIndex(null);
        setDraggingSurfaceId(null);
        document.body.classList.remove('wmux-dragging');
        const data = e.dataTransfer.getData('application/wmux-surface');
        if (!data) return;
        try {
          const { sourcePaneId, surfaceId } = JSON.parse(data);
          if (sourcePaneId === paneId && onReorderSurface && savedInsertIndex !== null) {
            const currentIndex = surfaces.findIndex(s => s.id === surfaceId);
            const adjustedIndex = savedInsertIndex > currentIndex ? savedInsertIndex - 1 : savedInsertIndex;
            if (adjustedIndex !== currentIndex) {
              onReorderSurface(surfaceId as SurfaceId, adjustedIndex);
            }
          } else if (sourcePaneId !== paneId && onDropSurface) {
            onDropSurface(sourcePaneId as PaneId, surfaceId as SurfaceId, paneId);
          }
        } catch {}
      }}
      onDragLeave={() => setInsertIndex(null)}
    >
      <div className="surface-tab-bar__tabs">
        {surfaces.map((surface, index) => {
          const isActive = index === activeSurfaceIndex;
          const agentMeta = getAgentMeta(surface.id);
          const isAgent = !!agentMeta;
          const isRenaming = renamingId === surface.id;
          return (
            <div
              key={surface.id}
              className={[
                'surface-tab',
                isActive ? 'surface-tab--active' : '',
                draggingSurfaceId === surface.id ? 'surface-tab--dragging' : '',
                insertIndex === index ? 'surface-tab--insert-before' : '',
                insertIndex === index + 1 && index === surfaces.length - 1 ? 'surface-tab--insert-after' : '',
                isAgent ? 'surface-tab--agent' : '',
              ].filter(Boolean).join(' ')}
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelect(index)}
              onDoubleClick={() => {
                setRenamingId(surface.id);
                setRenameValue(surface.customTitle || '');
              }}
              draggable={!isRenaming}
              onDragStart={(e) => {
                e.dataTransfer.setData(
                  'application/wmux-surface',
                  JSON.stringify({ sourcePaneId: paneId, surfaceId: surface.id })
                );
                e.dataTransfer.effectAllowed = 'move';
                setDraggingSurfaceId(surface.id);
                document.body.classList.add('wmux-dragging');
              }}
              onDragEnd={() => {
                setDraggingSurfaceId(null);
                setInsertIndex(null);
                document.body.classList.remove('wmux-dragging');
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                const midpoint = rect.left + rect.width / 2;
                const newInsertIndex = e.clientX < midpoint ? index : index + 1;
                setInsertIndex(newInsertIndex);
              }}
            >
              <span className="surface-tab__icon">{surfaceIcon(surface.type, isAgent)}</span>
              {isRenaming ? (
                <input
                  ref={renameInputRef}
                  className="surface-tab__rename-input"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { commitRename(); e.stopPropagation(); }
                    if (e.key === 'Escape') { cancelRename(); e.stopPropagation(); }
                    e.stopPropagation();
                  }}
                  onBlur={commitRename}
                  onClick={(e) => e.stopPropagation()}
                  placeholder={surfaceLabel(surface, agentMeta?.label, workspaceShell)}
                />
              ) : (
                <span className="surface-tab__label">{surfaceLabel(surface, agentMeta?.label, workspaceShell)}</span>
              )}
              {surfaces.length > 1 && !isRenaming && (
                <button
                  className="surface-tab__close"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose(surface.id);
                  }}
                  tabIndex={-1}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="surface-tab-bar__new-group" ref={shellMenuRef}>
        <button
          className="surface-tab-bar__new-btn"
          onClick={() => openNewTerminal()}
          tabIndex={-1}
          title="New terminal tab (Ctrl+T)"
        >
          +
        </button>
        <button
          className="surface-tab-bar__split-btn"
          onClick={() => setShellMenuOpen((open) => !open)}
          tabIndex={-1}
          title="Choose shell for new terminal"
        >
          ▾
        </button>
        {shellMenuOpen && (
          <div className="surface-tab-bar__shell-menu">
            <button
              className="surface-tab-bar__shell-item"
              onClick={() => openNewTerminal()}
              type="button"
            >
              <span>Default terminal</span>
              <span className="surface-tab-bar__shell-item-meta">{workspacePrefs.defaultShell || 'System default'}</span>
            </button>
            {availableShells.map((shell) => (
              <button
                key={`${shell.name}-${shell.command}`}
                className="surface-tab-bar__shell-item"
                onClick={() => openNewTerminal(shell.command)}
                type="button"
              >
                <span>{shell.name}</span>
                <span className="surface-tab-bar__shell-item-meta">{shell.command}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {onResizeWidth && (
        <button
          className="surface-tab-bar__split-btn"
          onClick={() => onResizeWidth('shrink')}
          tabIndex={-1}
          title="Make pane narrower"
        >
          ⇤
        </button>
      )}
      {onResizeWidth && (
        <button
          className="surface-tab-bar__split-btn"
          onClick={() => onResizeWidth('grow')}
          tabIndex={-1}
          title="Make pane wider"
        >
          ⇥
        </button>
      )}
      {onResizeHeight && (
        <button
          className="surface-tab-bar__split-btn"
          onClick={() => onResizeHeight('shrink')}
          tabIndex={-1}
          title="Make pane shorter"
        >
          ↥
        </button>
      )}
      {onResizeHeight && (
        <button
          className="surface-tab-bar__split-btn"
          onClick={() => onResizeHeight('grow')}
          tabIndex={-1}
          title="Make pane taller"
        >
          ↧
        </button>
      )}
      {onBalanceLayout && (
        <button
          className="surface-tab-bar__split-btn"
          onClick={onBalanceLayout}
          tabIndex={-1}
          title="Balance layout"
        >
          ⊞
        </button>
      )}
      {onSplitRight && (
        <button
          className="surface-tab-bar__split-btn"
          onClick={onSplitRight}
          tabIndex={-1}
          title="Split right (Ctrl+D)"
        >
          ⏐
        </button>
      )}
      {onSplitDown && (
        <button
          className="surface-tab-bar__split-btn"
          onClick={onSplitDown}
          tabIndex={-1}
          title="Split down (Ctrl+Shift+D)"
        >
          ⎯
        </button>
      )}
      {onClosePane && (
        <button
          className="surface-tab-bar__close-pane-btn"
          onClick={onClosePane}
          tabIndex={-1}
          title="Close pane"
        >
          ×
        </button>
      )}
    </div>
  );
}
