import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import AddressBar from './AddressBar';
import { useStore } from '../../store';
import { SplitNode, SurfaceId } from '../../../shared/types';
import '../../styles/browser.css';

interface BrowserPaneProps {
  initialUrl?: string;
  surfaceId: string;
  onUrlChange?: (url: string) => void;
}

function buildSearchUrl(query: string, engine: 'google' | 'duckduckgo' | 'bing' | 'brave'): string {
  const encoded = encodeURIComponent(query);
  switch (engine) {
    case 'duckduckgo': return `https://duckduckgo.com/?q=${encoded}`;
    case 'bing': return `https://www.bing.com/search?q=${encoded}`;
    case 'brave': return `https://search.brave.com/search?q=${encoded}`;
    case 'google':
    default:
      return `https://www.google.com/search?q=${encoded}`;
  }
}

function getSurfaceLabel(node: SplitNode, surfaceId?: SurfaceId): string | null {
  if (!surfaceId) return null;
  if (node.type === 'leaf') {
    const surface = node.surfaces.find((item) => item.id === surfaceId);
    if (!surface) return null;
    return surface.customTitle || (surface.type === 'terminal' ? 'Terminal' : surface.type);
  }
  return getSurfaceLabel(node.children[0], surfaceId) || getSurfaceLabel(node.children[1], surfaceId);
}

export default function BrowserPane({ initialUrl = 'https://github.com/amirlehmam/wmux', surfaceId, onUrlChange }: BrowserPaneProps) {
  const [url, setUrl] = useState(initialUrl);
  const [currentUrl, setCurrentUrl] = useState(initialUrl);
  const [isLoading, setIsLoading] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const webviewRef = useRef<any>(null);
  const browserPrefs = useStore((state) => state.browserPrefs);
  const setBrowserPrefs = useStore((state) => state.setBrowserPrefs);
  const workspaceId = useMemo(() => (
    surfaceId.startsWith('browser-') ? surfaceId.slice('browser-'.length) : null
  ), [surfaceId]);
  const workspace = useStore((state) => state.workspaces.find((item) => item.id === workspaceId));
  const linkedTerminalLabel = useMemo(
    () => workspace ? getSurfaceLabel(workspace.splitTree, workspace.browserLinkedSurfaceId) : null,
    [workspace],
  );

  const navigate = useCallback((newUrl: string) => {
    let resolved = newUrl;
    if (!newUrl.match(/^https?:\/\//)) {
      if (newUrl.includes('.') && !newUrl.includes(' ')) {
        resolved = 'https://' + newUrl;
      } else {
        resolved = buildSearchUrl(newUrl, browserPrefs.searchEngine);
      }
    }

    setUrl(resolved);
    setCurrentUrl(resolved);
    onUrlChange?.(resolved);

    if (browserPrefs.navigationTarget === 'defaultBrowser') {
      window.wmux?.system?.openExternal?.(resolved);
      setIsLoading(false);
      return;
    }

    if (webviewRef.current) {
      webviewRef.current.loadURL(resolved);
    }
    if (browserPrefs.navigationTarget === 'both') {
      window.wmux?.system?.openExternal?.(resolved);
    }
  }, [browserPrefs.navigationTarget, browserPrefs.searchEngine, onUrlChange]);

  const goBack = useCallback(() => webviewRef.current?.goBack(), []);
  const goForward = useCallback(() => webviewRef.current?.goForward(), []);
  const reload = useCallback(() => {
    if (browserPrefs.navigationTarget === 'defaultBrowser') {
      window.wmux?.system?.openExternal?.(currentUrl);
      return;
    }
    webviewRef.current?.reload();
  }, [browserPrefs.navigationTarget, currentUrl]);
  const stop = useCallback(() => webviewRef.current?.stop(), []);
  const openDevTools = useCallback(() => webviewRef.current?.openDevTools(), []);
  const openExternal = useCallback(() => {
    if (currentUrl) window.wmux?.system?.openExternal?.(currentUrl);
  }, [currentUrl]);

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv || browserPrefs.navigationTarget === 'defaultBrowser') return;

    const onNavigate = (e: any) => {
      setCurrentUrl(e.url);
      onUrlChange?.(e.url);
      setCanGoBack(wv.canGoBack());
      setCanGoForward(wv.canGoForward());
    };
    const onStartLoad = () => setIsLoading(true);
    const onStopLoad = () => {
      setIsLoading(false);
      const finalUrl = wv.getURL();
      setCurrentUrl(finalUrl);
      onUrlChange?.(finalUrl);
    };

    wv.addEventListener('did-navigate', onNavigate);
    wv.addEventListener('did-navigate-in-page', onNavigate);
    wv.addEventListener('did-start-loading', onStartLoad);
    wv.addEventListener('did-stop-loading', onStopLoad);

    return () => {
      wv.removeEventListener('did-navigate', onNavigate);
      wv.removeEventListener('did-navigate-in-page', onNavigate);
      wv.removeEventListener('did-start-loading', onStartLoad);
      wv.removeEventListener('did-stop-loading', onStopLoad);
    };
  }, [browserPrefs.navigationTarget, onUrlChange]);

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv || browserPrefs.navigationTarget === 'defaultBrowser') {
      window.wmux?.cdp?.detach?.();
      return;
    }
    const onAttach = () => {
      const wcId = wv.getWebContentsId?.();
      if (wcId && window.wmux?.cdp?.attach) {
        window.wmux.cdp.attach(wcId);
      }
    };
    wv.addEventListener('dom-ready', onAttach);
    return () => {
      wv.removeEventListener('dom-ready', onAttach);
      window.wmux?.cdp?.detach?.();
    };
  }, [browserPrefs.navigationTarget]);

  // Listen for programmatic navigation (e.g. auto-navigate on dev server detection)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      if (detail.surfaceId !== surfaceId) return;
      if (detail.url) navigate(detail.url);
    };
    window.addEventListener('wmux:browser-navigate', handler);
    return () => window.removeEventListener('wmux:browser-navigate', handler);
  }, [navigate, surfaceId]);

  useEffect(() => {
    if (!initialUrl) return;
    setUrl(initialUrl);
    setCurrentUrl(initialUrl);
  }, [initialUrl]);

  const modeLabel = browserPrefs.navigationTarget === 'embedded'
    ? 'Chromium'
    : browserPrefs.navigationTarget === 'both'
      ? 'Chromium + Default'
      : 'Default Browser';

  return (
    <div className="browser-pane">
      <AddressBar
        url={currentUrl}
        isLoading={isLoading}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onNavigate={navigate}
        onBack={goBack}
        onForward={goForward}
        onReload={reload}
        onStop={stop}
        onDevTools={browserPrefs.navigationTarget === 'defaultBrowser' ? undefined : openDevTools}
        onOpenExternal={openExternal}
        linkedTerminalLabel={linkedTerminalLabel || undefined}
        modeLabel={modeLabel}
      />
      {browserPrefs.navigationTarget === 'defaultBrowser' ? (
        <div className="browser-pane__external-state">
          <div className="browser-pane__external-title">Using your default browser</div>
          <div className="browser-pane__external-copy">
            wmux will open links and pages in your default browser so you can reuse your existing session,
            profiles, extensions, and cookies. This works well with browsers like Zen, while embedded Chromium
            mode remains available when you want in-app Chrome/CDP tooling.
          </div>
          <div className="browser-pane__external-url">{currentUrl}</div>
          <div className="browser-pane__external-actions">
            <button className="browser-pane__external-btn" onClick={openExternal}>Open in default browser</button>
            <button className="browser-pane__external-btn" onClick={() => setBrowserPrefs({ navigationTarget: 'embedded' })}>Switch to embedded Chromium</button>
          </div>
        </div>
      ) : (
        // @ts-ignore — webview is an Electron-specific HTML element
        <webview
          ref={webviewRef}
          src={url}
          className="browser-pane__webview"
        />
      )}
    </div>
  );
}
