import { useEffect, useState } from 'react';
import { useStore } from '../../store';
import { ShellInfo } from '../../../shared/types';

export default function WorkspaceSettings() {
  const { workspacePrefs, setWorkspacePrefs } = useStore();
  const [shells, setShells] = useState<ShellInfo[]>([]);
  const [clearing, setClearing] = useState(false);
  const [cleared, setCleared] = useState(false);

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

  const handleClearLaunchLayout = async () => {
    setClearing(true);
    setCleared(false);
    try {
      await window.wmux?.session?.clearAuto?.();
      setCleared(true);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="settings-section">
      <h3 className="settings-section-title">Startup</h3>

      <div className="settings-row">
        <label className="settings-label">Restore last autosaved layout on launch</label>
        <input
          type="checkbox"
          className="settings-toggle"
          checked={workspacePrefs.restoreSessionOnLaunch}
          onChange={(e) => setWorkspacePrefs({ restoreSessionOnLaunch: e.target.checked })}
        />
      </div>

      <div className="settings-row settings-row--column">
        <div className="settings-row-header">
          <label className="settings-label">Reset saved launch layout</label>
          <span className="settings-value">Clears the autosaved startup layout without deleting named sessions</span>
        </div>
        <div className="settings-actions-row">
          <button className="settings-btn settings-btn--secondary" onClick={handleClearLaunchLayout} disabled={clearing}>
            {clearing ? 'Clearing…' : 'Clear autosaved startup layout'}
          </button>
          {cleared && <span className="settings-value">Cleared. Restart wmux for a fresh launch layout.</span>}
        </div>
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
