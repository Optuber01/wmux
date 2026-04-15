import { useEffect, useState } from 'react';
import { useStore } from '../../store';
import { ShellInfo } from '../../../shared/types';

export default function WorkspaceSettings() {
  const { workspacePrefs, setWorkspacePrefs } = useStore();
  const [shells, setShells] = useState<ShellInfo[]>([]);

  useEffect(() => {
    let mounted = true;
    window.wmux?.system?.getShells?.().then((items: ShellInfo[]) => {
      if (!mounted) return;
      setShells(items || []);
    }).catch(() => {
      if (!mounted) return;
      setShells([]);
    });
    return () => { mounted = false; };
  }, []);

  return (
    <div className="settings-section">
      <h3 className="settings-section-title">Workspace Behaviour</h3>

      <div className="settings-row">
        <label className="settings-label">New workspace placement</label>
        <select
          className="settings-select"
          value={workspacePrefs.newWorkspacePlacement}
          onChange={(e) =>
            setWorkspacePrefs({
              newWorkspacePlacement: e.target.value as 'afterCurrent' | 'top' | 'end',
            })
          }
        >
          <option value="afterCurrent">After Current</option>
          <option value="top">Top</option>
          <option value="end">End</option>
        </select>
      </div>

      <div className="settings-row">
        <label className="settings-label">Auto-reorder on notification</label>
        <input
          type="checkbox"
          className="settings-toggle"
          checked={workspacePrefs.autoReorderOnNotification}
          onChange={(e) => setWorkspacePrefs({ autoReorderOnNotification: e.target.checked })}
        />
      </div>

      <div className="settings-divider" />
      <h3 className="settings-section-title">Shell</h3>

      <div className="settings-row settings-row--column">
        <div className="settings-row-header">
          <label className="settings-label">Default shell</label>
          <span className="settings-value">Used for new workspaces and the + terminal button</span>
        </div>
        <select
          className="settings-select settings-select--full"
          value={workspacePrefs.defaultShell}
          onChange={(e) => setWorkspacePrefs({ defaultShell: e.target.value })}
        >
          <option value="">System default</option>
          {shells.map((shell) => (
            <option key={`${shell.name}-${shell.command}`} value={shell.command}>
              {shell.name} — {shell.command}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
