import { useState, useRef, useCallback, useEffect } from 'react';
import AddressBar from './AddressBar';
import { useStore } from '../../store';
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

export default function BrowserPane({ initialUrl = 'https://github.com/amirlehmam/wmux', surfaceId, onUrlChange }: BrowserPaneProps) {
  const [url, setUrl] = useState(initialUrl);
  const [currentUrl, setCurrentUrl] = useState(initialUrl);
  const [isLoading, setIsLoading] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const webviewRef = useRef<any>(null);
  const browserPrefs = useStore((state) => state.browserPrefs);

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
    if (webviewRef.current) {
      webviewRef.current.loadURL(resolved);
    }
  }, [browserPrefs.searchEngine]);

  const goBack = useCallback(() => webviewRef.current?.goBack(), []);
  const goForward = useCallback(() => webviewRef.current?.goForward(), []);
  const reload = useCallback(() => webviewRef.current?.reload(), []);
  const stop = useCallback(() => webviewRef.current?.stop(), []);
  const openDevTools = useCallback(() => webviewRef.current?.openDevTools(), []);

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv) return;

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
  }, [onUrlChange]);

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv) return;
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
  }, []);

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
        onDevTools={openDevTools}
        devToolsVariant={browserPrefs.devToolsIcon}
      />
      {/* @ts-ignore — webview is an Electron-specific HTML element */}
      <webview
        ref={webviewRef}
        src={url}
        className="browser-pane__webview"
      />
    </div>
  );
}
