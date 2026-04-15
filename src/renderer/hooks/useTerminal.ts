import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { WebglAddon } from '@xterm/addon-webgl';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { SearchAddon } from '@xterm/addon-search';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { ImageAddon } from '@xterm/addon-image';
import { useStore } from '../store';
import { getRestorableCommand } from '../utils/terminal-restore';
import { SplitNode } from '../../shared/types';
import '@xterm/xterm/css/xterm.css';

declare global {
  interface Window {
    wmux: any;
  }
}

interface UseTerminalOptions {
  surfaceId?: string;
  shell?: string;
  cwd?: string;
  /** Whether this terminal tab is currently visible (for refit on tab switch) */
  visible?: boolean;
  /** Whether this terminal should receive keyboard focus */
  focused?: boolean;
  /** Command to relaunch automatically when a fresh PTY must be recreated */
  restoreCommand?: string;
}

interface UseTerminalResult {
  terminalRef: React.RefObject<HTMLDivElement | null>;
  fit: () => void;
  xtermRef: React.RefObject<Terminal | null>;
  searchAddonRef: React.RefObject<SearchAddon | null>;
}

function treeHasSurface(node: SplitNode, surfaceId: string): boolean {
  if (node.type === 'leaf') return node.surfaces.some((surface) => surface.id === surfaceId);
  return treeHasSurface(node.children[0], surfaceId) || treeHasSurface(node.children[1], surfaceId);
}

function getWorkspaceForSurface(surfaceId?: string) {
  if (!surfaceId) return null;
  const { workspaces } = useStore.getState();
  return workspaces.find((ws) => treeHasSurface(ws.splitTree, surfaceId)) ?? null;
}

function findSurfaceLocation(node: SplitNode, surfaceId: string): { paneId: string } | null {
  if (node.type === 'leaf') {
    return node.surfaces.some((surface) => surface.id === surfaceId)
      ? { paneId: node.paneId }
      : null;
  }
  return findSurfaceLocation(node.children[0], surfaceId) || findSurfaceLocation(node.children[1], surfaceId);
}

function setResolvedShellForSurface(surfaceId: string | undefined, resolvedShell: string): void {
  if (!surfaceId || !resolvedShell) return;
  const state = useStore.getState();
  const workspace = getWorkspaceForSurface(surfaceId);
  if (!workspace) return;
  const location = findSurfaceLocation(workspace.splitTree, surfaceId);
  if (!location) return;
  state.updateSurface(workspace.id, location.paneId as any, surfaceId as any, { shell: resolvedShell });
}

const LINK_HINT = 'Click to open in wmux browser • Ctrl+Click opens your default browser';

function openLinkForSurface(uri: string, surfaceId?: string, openExternal = false): void {
  const state = useStore.getState();
  const workspace = getWorkspaceForSurface(surfaceId);

  if (openExternal || !workspace || !workspace.browserOpen) {
    window.wmux?.system?.openExternal?.(uri);
    return;
  }

  state.updateWorkspaceMetadata(workspace.id, {
    browserOpen: true,
    browserUrl: uri,
  });
  window.wmux?.browser?.navigate?.(`browser-${workspace.id}`, uri);
}

export function useTerminal({ surfaceId, shell, cwd, visible = true, focused = false, restoreCommand }: UseTerminalOptions = {}): UseTerminalResult {
  const terminalRef = useRef<HTMLDivElement | null>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const searchAddonRef = useRef<SearchAddon | null>(null);
  const ptyIdRef = useRef<string | null>(null);
  const cleanupFnsRef = useRef<Array<() => void>>([]);
  const scrollLineRef = useRef(0);
  const stickToBottomRef = useRef(true);
  const terminalPrefs = useStore((state) => state.terminalPrefs);

  const syncScrollState = () => {
    const terminal = xtermRef.current;
    if (!terminal) return;
    const buffer = terminal.buffer.active;
    scrollLineRef.current = buffer.viewportY;
    stickToBottomRef.current = (buffer.baseY - buffer.viewportY) <= 1;
  };

  const restoreScrollState = () => {
    const terminal = xtermRef.current;
    if (!terminal) return;
    const buffer = terminal.buffer.active;
    if (stickToBottomRef.current) {
      terminal.scrollToBottom();
      return;
    }
    terminal.scrollToLine(Math.max(0, Math.min(scrollLineRef.current, buffer.baseY)));
  };

  const fit = () => {
    if (fitAddonRef.current) {
      try {
        syncScrollState();
        fitAddonRef.current.fit();
        restoreScrollState();
      } catch {
        // ignore fit errors (e.g. terminal not yet visible)
      }
    }
  };

  useEffect(() => {
    if (!terminalRef.current) return;

    // Create terminal instance
    const terminal = new Terminal({
      theme: {
        background: '#272822',
        foreground: '#fdfff1',
        cursor: '#c0c1b5',
        selectionBackground: '#57584f',
        selectionForeground: '#fdfff1',
      },
      fontFamily: terminalPrefs.fontFamily,
      fontSize: terminalPrefs.fontSize,
      cursorBlink: terminalPrefs.cursorBlink,
      cursorStyle: terminalPrefs.cursorStyle,
      allowTransparency: false,
      allowProposedApi: true,
      scrollback: terminalPrefs.scrollbackLines,
    });

    xtermRef.current = terminal;

    // Create and load addons
    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon((event, uri) => {
      const openExternal = !!event?.ctrlKey || !!event?.metaKey;
      openLinkForSurface(uri, surfaceId, openExternal);
    });
    const searchAddon = new SearchAddon();
    const unicode11Addon = new Unicode11Addon();
    const imageAddon = new ImageAddon();

    fitAddonRef.current = fitAddon;
    searchAddonRef.current = searchAddon;

    terminal.loadAddon(fitAddon);
    terminal.loadAddon(webLinksAddon);
    terminal.loadAddon(searchAddon);
    terminal.loadAddon(unicode11Addon);
    terminal.loadAddon(imageAddon);
    terminal.unicode.activeVersion = '11';

    // Open terminal in the DOM
    terminal.open(terminalRef.current);

    const handleLinkHover = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement | null)?.closest?.('a') as HTMLAnchorElement | null;
      if (anchor?.href) {
        anchor.title = LINK_HINT;
      }
    };
    const handlePointerFocus = () => {
      terminal.focus();
    };
    const handleViewportScroll = () => {
      syncScrollState();
    };
    terminalRef.current.addEventListener('mouseover', handleLinkHover);
    terminalRef.current.addEventListener('mousedown', handlePointerFocus);

    // Korean/CJK IME reliability fix.
    // xterm.js 5.5's CompositionHelper._finalizeComposition defers reading the
    // textarea via setTimeout(0), which races against fast Hangul composition
    // (an ending jamo can migrate into the next syllable before the timer fires,
    // producing dropped/duplicated/wrong characters). Modern Chromium updates
    // the textarea synchronously before compositionend, so we replace
    // _finalizeComposition with a sync implementation that reads the textarea
    // at event-time and clears the consumed portion to prevent double-consume
    // by the subsequent input event.
    const xtermCore: any = (terminal as any)._core;
    const compositionHelper: any = xtermCore?._compositionHelper;
    if (compositionHelper && xtermCore?.textarea) {
      compositionHelper._finalizeComposition = function (this: any, _waitForPropagation: boolean): void {
        if (this._compositionView) {
          this._compositionView.classList.remove('active');
          this._compositionView.textContent = '';
        }
        this._isComposing = false;
        this._isSendingComposition = false;
        const start: number = this._compositionPosition?.start ?? 0;
        const ta: HTMLTextAreaElement = this._textarea;
        const value = ta.value;
        const input = value.substring(start);
        if (input.length > 0 && this._coreService) {
          this._coreService.triggerDataEvent(input, true);
        }
        ta.value = value.substring(0, start);
        this._compositionPosition = { start: 0, end: 0 };
        this._dataAlreadySent = '';
      };
    }

    // Register OSC notification handlers
    // OSC 9: basic notification (iTerm2 style)
    terminal.parser.registerOscHandler(9, (data) => {
      window.wmux.notification.fire({
        surfaceId: ptyIdRef.current || '',
        text: data,
      });
      return true;
    });

    // OSC 99: rich notification (kitty style)
    terminal.parser.registerOscHandler(99, (data) => {
      // Parse kitty notification format: key=value pairs separated by ;
      const params: Record<string, string> = {};
      data.split(';').forEach(part => {
        const [k, ...v] = part.split('=');
        if (k && v.length) params[k.trim()] = v.join('=').trim();
      });
      window.wmux.notification.fire({
        surfaceId: ptyIdRef.current || '',
        text: params.body || params.d || data,
        title: params.title || params.t,
      });
      return true;
    });

    // OSC 777: rxvt-unicode style (notify;title;body)
    terminal.parser.registerOscHandler(777, (data) => {
      const parts = data.split(';');
      if (parts[0] === 'notify' && parts.length >= 3) {
        window.wmux.notification.fire({
          surfaceId: ptyIdRef.current || '',
          text: parts.slice(2).join(';'),
          title: parts[1],
        });
      }
      return true;
    });

    // Try WebGL renderer, fall back to canvas
    const webglAddon = new WebglAddon();
    try {
      webglAddon.onContextLoss(() => {
        webglAddon.dispose();
      });
      terminal.loadAddon(webglAddon);
    } catch {
      // WebGL unavailable — xterm falls back to canvas renderer automatically
      webglAddon.dispose();
    }

    // Initial fit
    requestAnimationFrame(() => {
      fit();
    });

    // Attach custom key handler for Ctrl+C and Ctrl+V (image paste)
    terminal.attachCustomKeyEventHandler((event: KeyboardEvent) => {
      if (event.type === 'keydown' && event.ctrlKey && event.key === 'c') {
        const selection = terminal.getSelection();
        if (selection) {
          navigator.clipboard.writeText(selection).catch(() => {});
          terminal.clearSelection();
          return false;
        }
      }
      // Ctrl+V: paste text from clipboard (or image path if clipboard has image)
      if (event.type === 'keydown' && event.ctrlKey && event.key === 'v') {
        // Prevent the browser 'paste' event — without this, xterm's built-in
        // paste handler ALSO writes the clipboard content through onData,
        // causing the text to appear twice in the terminal.
        event.preventDefault();
        (async () => {
          // Check for image first
          let handled = false;
          if (window.wmux?.clipboard?.pasteImage) {
            const filePath = await window.wmux.clipboard.pasteImage();
            if (filePath && ptyIdRef.current) {
              window.wmux.pty.write(ptyIdRef.current, filePath);
              handled = true;
            }
          }
          // If no image, paste text
          if (!handled && ptyIdRef.current) {
            try {
              const text = await navigator.clipboard.readText();
              if (text) window.wmux.pty.write(ptyIdRef.current, text);
            } catch {}
          }
        })();
        return false; // Prevent default — we handle paste ourselves
      }
      return true;
    });

    // Connect to PTY — either attach to existing (agent-spawned) or create new
    const attachToPty = (id: string) => {
      ptyIdRef.current = id;

      // Wire PTY data → xterm
      const unsubData = window.wmux.pty.onData(id, (data: string) => {
        const shouldStickToBottom = stickToBottomRef.current;
        terminal.write(data, () => {
          if (shouldStickToBottom) {
            terminal.scrollToBottom();
          }
          syncScrollState();
        });
      });

      // Wire PTY exit → inform user
      const unsubExit = window.wmux.pty.onExit(id, (_code: number) => {
        terminal.writeln('\r\n\x1b[2m[process exited]\x1b[0m');
      });

      cleanupFnsRef.current.push(unsubData, unsubExit);

      // Initial resize after PTY is ready
      fit();
      const dims = fitAddon.proposeDimensions();
      if (dims) {
        window.wmux.pty.resize(id, dims.cols, dims.rows);
      }
    };

    const workspace = getWorkspaceForSurface(surfaceId);
    const workspaceId = workspace?.id;
    const sessionSyncCwds = workspace?.sessionSyncCwds;

    // If surfaceId is given AND a PTY already exists for it (agent spawn or re-mount), attach to it
    if (surfaceId && window.wmux.pty.has) {
      window.wmux.pty.has(surfaceId).then((exists: boolean) => {
        if (exists) {
          attachToPty(surfaceId!);
        } else {
          // No existing PTY — create a new one, passing surfaceId so PTY ID = Surface ID
          window.wmux.pty.create({
            shell: shell || '',
            cwd: cwd ?? '',
            env: {},
            surfaceId,
            workspaceId,
            sessionSyncCwds,
            restoreCommand: getRestorableCommand(restoreCommand, { surfaceId, workspaceId, shell }),
          })
            .then((created: { id: string; shell: string }) => {
              setResolvedShellForSurface(surfaceId, created.shell);
              attachToPty(created.id);
            })
            .catch((err: unknown) => terminal.writeln(`\r\n\x1b[31m[failed to create PTY: ${err}]\x1b[0m`));
        }
      });
    } else {
      // No surfaceId hint — always create new PTY
      window.wmux.pty.create({
        shell: shell || '',
        cwd: cwd ?? '',
        env: {},
        workspaceId,
        sessionSyncCwds,
        restoreCommand: getRestorableCommand(restoreCommand, { surfaceId, workspaceId, shell }),
      })
        .then((created: { id: string; shell: string }) => {
          setResolvedShellForSurface(surfaceId, created.shell);
          attachToPty(created.id);
        })
        .catch((err: unknown) => terminal.writeln(`\r\n\x1b[31m[failed to create PTY: ${err}]\x1b[0m`));
    }

    // Wire xterm input → PTY
    const dataDisposable = terminal.onData((data: string) => {
      if (ptyIdRef.current) {
        window.wmux.pty.write(ptyIdRef.current, data);
      }
    });

    // ResizeObserver to auto-fit and relay size to PTY (debounced to prevent IPC spam)
    let resizeRaf: number | null = null;
    const resizeObserver = new ResizeObserver(() => {
      if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = null;
        fit();
        const dims = fitAddon.proposeDimensions();
        if (dims && ptyIdRef.current) {
          window.wmux.pty.resize(ptyIdRef.current, dims.cols, dims.rows);
        }
      });
    });

    resizeObserver.observe(terminalRef.current);
    const viewport = terminalRef.current.querySelector('.xterm-viewport');
    viewport?.addEventListener('scroll', handleViewportScroll, { passive: true });
    syncScrollState();

    // Cleanup
    return () => {
      viewport?.removeEventListener('scroll', handleViewportScroll);
      terminalRef.current?.removeEventListener('mouseover', handleLinkHover);
      terminalRef.current?.removeEventListener('mousedown', handlePointerFocus);
      resizeObserver.disconnect();
      if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
      dataDisposable.dispose();

      // Run all IPC unsubscribe functions
      for (const fn of cleanupFnsRef.current) {
        fn();
      }
      cleanupFnsRef.current = [];

      // Do NOT kill the PTY here — only explicit close (handleCloseSurface)
      // kills PTYs. This allows tree restructuring (closing an adjacent pane)
      // to re-mount this component without losing the terminal session.

      // Dispose terminal
      terminal.dispose();
      xtermRef.current = null;
      ptyIdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!xtermRef.current) return;
    syncScrollState();
    xtermRef.current.options.fontFamily = terminalPrefs.fontFamily;
    xtermRef.current.options.fontSize = terminalPrefs.fontSize;
    xtermRef.current.options.cursorStyle = terminalPrefs.cursorStyle;
    xtermRef.current.options.cursorBlink = terminalPrefs.cursorBlink;
    xtermRef.current.options.scrollback = terminalPrefs.scrollbackLines;
    fit();
    requestAnimationFrame(() => {
      xtermRef.current?.refresh(0, xtermRef.current.rows - 1);
      restoreScrollState();
    });
  }, [terminalPrefs, visible]);

  // Refit terminal when it becomes visible again (tab/workspace switch)
  useEffect(() => {
    if (visible && fitAddonRef.current && xtermRef.current) {
      syncScrollState();
      // Double-RAF ensures the browser has fully computed layout after
      // visibility changes before we measure and fit the terminal
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          fit();
          xtermRef.current?.refresh(0, xtermRef.current.rows - 1);
          restoreScrollState();
          const dims = fitAddonRef.current?.proposeDimensions();
          if (dims && ptyIdRef.current) {
            window.wmux.pty.resize(ptyIdRef.current, dims.cols, dims.rows);
          }
        });
      });
    }
  }, [visible]);

  useEffect(() => {
    if (!focused || !visible || !xtermRef.current) return;
    requestAnimationFrame(() => {
      xtermRef.current?.focus();
      xtermRef.current?.refresh(0, xtermRef.current.rows - 1);
      restoreScrollState();
    });
  }, [focused, visible]);

  return { terminalRef, fit, xtermRef, searchAddonRef };
}
