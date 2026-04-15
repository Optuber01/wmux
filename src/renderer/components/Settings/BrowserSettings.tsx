import { useStore } from '../../store';

export default function BrowserSettings() {
  const { browserPrefs, setBrowserPrefs } = useStore();

  return (
    <div className="settings-section">
      <h3 className="settings-section-title">Navigation</h3>

      <div className="settings-row settings-row--column">
        <div className="settings-row-header">
          <label className="settings-label">Browser target</label>
          <span className="settings-value">Choose embedded Chromium, your default browser, or both</span>
        </div>
        <select
          className="settings-select settings-select--full"
          value={browserPrefs.navigationTarget}
          onChange={(e) =>
            setBrowserPrefs({
              navigationTarget: e.target.value as 'embedded' | 'defaultBrowser' | 'both',
            })
          }
        >
          <option value="embedded">Embedded Chromium (best for in-app browser tools)</option>
          <option value="defaultBrowser">Default browser (reuse your Zen/Chrome session)</option>
          <option value="both">Both (embedded preview + default browser)</option>
        </select>
      </div>

      <div className="settings-row">
        <label className="settings-label">Follow focused terminal</label>
        <input
          type="checkbox"
          className="settings-toggle"
          checked={browserPrefs.followTerminalFocus}
          onChange={(e) => setBrowserPrefs({ followTerminalFocus: e.target.checked })}
        />
      </div>

      <div className="settings-divider" />
      <h3 className="settings-section-title">Search</h3>

      <div className="settings-row">
        <label className="settings-label">Default search engine</label>
        <select
          className="settings-select"
          value={browserPrefs.searchEngine}
          onChange={(e) =>
            setBrowserPrefs({
              searchEngine: e.target.value as 'google' | 'duckduckgo' | 'bing' | 'brave',
            })
          }
        >
          <option value="google">Google</option>
          <option value="duckduckgo">DuckDuckGo</option>
          <option value="bing">Bing</option>
          <option value="brave">Brave Search</option>
        </select>
      </div>

      <div className="settings-divider" />
      <h3 className="settings-section-title">Developer Tools</h3>

      <div className="settings-row">
        <label className="settings-label">DevTools icon</label>
        <select
          className="settings-select"
          value={browserPrefs.devToolsIcon}
          onChange={(e) =>
            setBrowserPrefs({
              devToolsIcon: e.target.value as 'default' | 'compact' | 'hidden',
            })
          }
        >
          <option value="default">Default</option>
          <option value="compact">Compact</option>
          <option value="hidden">Hidden</option>
        </select>
      </div>
    </div>
  );
}
