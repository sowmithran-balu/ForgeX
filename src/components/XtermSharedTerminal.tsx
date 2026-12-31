import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import {
  Columns2,
  ExternalLink,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Terminal as TerminalIcon,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  workspaceClient,
  type TerminalShellDescriptor,
  type TerminalShellId,
} from '../engine/workspaceClient';
import { useForgeStore } from '../store/useForgeStore';

export interface AttachedClientInfo {
  clientId: string;
  kind: 'forgex' | 'wt';
  cols: number;
  rows: number;
}

export interface ActiveTerminalInfo {
  sessionId: string | null;
  shell: TerminalShellId;
  cwd: string;
}

interface TerminalTabState {
  tabId: string;
  title: string;
  shell: TerminalShellId;
  rootDir?: string;
  restartNonce: number;
}

interface XtermSharedTerminalProps {
  rootDir?: string;
  terminalCwd: string;
  onCwdChange?: (cwd: string) => void;
  onWorkspaceFilesMaybeChanged?: () => void;
  onActiveTerminalChange?: (info: ActiveTerminalInfo) => void;
  onTerminalOutput?: (payload: { sessionId: string; data: string }) => void;
  daytonaMode?: boolean;
}

interface TerminalPaneInstanceProps {
  tab: TerminalTabState;
  visible: boolean;
  isPrimaryActive: boolean;
  rootDir?: string;
  terminalCwd: string;
  theme: 'dark' | 'light';
  autoOpenWt: boolean;
  onCwdChange?: (cwd: string) => void;
  onWorkspaceFilesMaybeChanged?: () => void;
  onActiveTerminalChange?: (info: ActiveTerminalInfo) => void;
  onTerminalOutput?: (payload: { sessionId: string; data: string }) => void;
  onShellsDetected: (shells: TerminalShellDescriptor[]) => void;
}

function normalizeShells(
  raw: TerminalShellDescriptor[] | TerminalShellId[] | undefined,
): TerminalShellDescriptor[] {
  if (!raw || raw.length === 0) return [];
  return raw.map((item) => {
    if (typeof item === 'string') {
      const labels: Record<TerminalShellId, string> = {
        powershell: 'PowerShell 5.1',
        pwsh: 'PowerShell 7 (pwsh)',
        cmd: 'Command Prompt',
        'git-bash': 'Git Bash',
        wsl: 'WSL',
      };
      return { id: item, label: labels[item] || item, exe: item };
    }
    return item;
  });
}

function TerminalPaneInstance({
  tab,
  visible,
  isPrimaryActive,
  rootDir,
  terminalCwd,
  theme,
  autoOpenWt,
  onCwdChange,
  onWorkspaceFilesMaybeChanged,
  onActiveTerminalChange,
  onTerminalOutput,
  onShellsDetected,
}: TerminalPaneInstanceProps) {
  const showToast = useForgeStore((s) => s.showToast);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [resolvedShell, setResolvedShell] = useState<TerminalShellId>(tab.shell);
  const [shellPid, setShellPid] = useState<number | null>(null);
  const [clients, setClients] = useState<AttachedClientInfo[]>([]);
  const [activeWriterId, setActiveWriterId] = useState<string | null>(null);
  const [lockedBy, setLockedBy] = useState<string | null>(null);
  const [myClientId, setMyClientId] = useState<string>('');
  const [connState, setConnState] = useState<'connecting' | 'connected' | 'exited' | 'offline'>(
    'connecting',
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const launchedWtRef = useRef<string>('');
  const sessionIdRef = useRef<string | null>(null);
  const ipcActiveRef = useRef<boolean>(false);

  const isLockedByMe = Boolean(lockedBy && myClientId && lockedBy === myClientId);
  const hasWtClient = clients.some((c) => c.kind === 'wt');

  const resolveWsUrl = (
    serverWsUrl: string | null | undefined,
    sid: string,
    cid: string,
    cols: number,
    rows: number,
  ) => {
    const browserHostBase =
      typeof window !== 'undefined' &&
      window.location &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      window.location.host
        ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/__forgex/pty`
        : '';
    const base = browserHostBase || serverWsUrl || '';
    if (!base) return '';
    return `${base}?sessionId=${encodeURIComponent(sid)}&clientId=${encodeURIComponent(cid)}&kind=forgex&cols=${cols}&rows=${rows}`;
  };

  useEffect(() => {
    if (visible && fitRef.current) {
      const raf = requestAnimationFrame(() => {
        try {
          fitRef.current?.fit();
        } catch {
          // ignore
        }
      });
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [visible]);

  useEffect(() => {
    if (isPrimaryActive) {
      onActiveTerminalChange?.({
        sessionId,
        shell: resolvedShell,
        cwd: tab.rootDir || terminalCwd || rootDir || '',
      });
    }
  }, [isPrimaryActive, sessionId, resolvedShell, tab.rootDir, terminalCwd, rootDir, onActiveTerminalChange]);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.options.theme =
      theme === 'light'
        ? {
            background: '#f5f5f5',
            foreground: '#0a0a0a',
            cursor: '#0a0a0a',
            selectionBackground: '#d9d9d9',
          }
        : {
            background: '#101010',
            foreground: '#f2f2f2',
            cursor: '#ffffff',
            selectionBackground: '#2e2e2e',
          };
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    const cid = `forgex-${Math.random().toString(36).slice(2, 8)}`;
    setMyClientId(cid);
    setConnState('connecting');

    let term: Terminal | null = null;
    let fitAddon: FitAddon | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let unsubscribeIpc: (() => void) | null = null;
    let wtLaunchTimer: number | null = null;

    if (containerRef.current) {
      try {
        term = new Terminal({
          fontFamily: 'Consolas, ui-monospace, SFMono-Regular, Menlo, Monaco, monospace',
          fontSize: 13,
          lineHeight: 1.25,
          cursorBlink: true,
          convertEol: false,
          scrollback: 5000,
          theme:
            theme === 'light'
              ? {
                  background: '#f5f5f5',
                  foreground: '#0a0a0a',
                  cursor: '#0a0a0a',
                  selectionBackground: '#d9d9d9',
                }
              : {
                  background: '#101010',
                  foreground: '#f2f2f2',
                  cursor: '#ffffff',
                  selectionBackground: '#2e2e2e',
                },
        });
        fitAddon = new FitAddon();
        term.loadAddon(fitAddon);
        term.open(containerRef.current);
        try {
          fitAddon.fit();
        } catch {
          // jsdom / hidden layout safe
        }

        // Ctrl+C copies when text is selected; otherwise sends SIGINT (\x03) to ConPTY
        term.attachCustomKeyEventHandler((ev) => {
          if (ev.ctrlKey && ev.key.toLowerCase() === 'c' && term?.hasSelection()) {
            return false;
          }
          return true;
        });

        term.onData((data) => {
          const ws = wsRef.current;
          const sid = sessionIdRef.current;
          if (ipcActiveRef.current && sid) {
            void workspaceClient.writeTerminal(sid, data);
          } else if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'data', data }));
          }
          if (data.includes('\r')) {
            setTimeout(() => {
              onWorkspaceFilesMaybeChanged?.();
            }, 350);
          }
        });

        term.onResize(({ cols, rows }) => {
          const ws = wsRef.current;
          const sid = sessionIdRef.current;
          if (ipcActiveRef.current && sid) {
            void workspaceClient.resizeTerminal(sid, cols, rows);
          } else if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'resize', cols, rows }));
          }
        });

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            try {
              fitAddon?.fit();
            } catch {
              // ignore
            }
          });
          resizeObserver.observe(containerRef.current);
        }

        termRef.current = term;
        fitRef.current = fitAddon;
      } catch {
        // Safe fallback under jsdom without canvas 2D
      }
    }

    const cols = term?.cols || 120;
    const rows = term?.rows || 24;

    const targetDir = tab.rootDir || rootDir;
    void workspaceClient
      .createTerminalSession({
        cwd: targetDir,
        shell: tab.shell,
        cols,
        rows,
        title: tab.title,
      })
      .then(async (res) => {
        if (cancelled) {
          if (res.ok && res.sessionId) {
            void workspaceClient.closeTerminalSession(res.sessionId);
          }
          return;
        }
        if (!res.ok || !res.sessionId) {
          setConnState('offline');
          term?.writeln(`\r\n[ForgeX Terminal Offline: ${res.error || 'Could not spawn ConPTY shell'}]`);
          if (res.error) showToast(res.error);
          return;
        }

        const detected = normalizeShells(res.availableShells);
        if (detected.length > 0) {
          onShellsDetected(detected);
        }
        if (res.shell) setResolvedShell(res.shell);
        if (res.pid) setShellPid(res.pid);
        if (res.cwd) onCwdChange?.(res.cwd);
        setSessionId(res.sessionId);
        sessionIdRef.current = res.sessionId;

        const hasElectronIpc = Boolean(
          typeof window !== 'undefined' &&
            window.forgeXBridge?.terminal?.onData &&
            window.forgeXBridge?.terminal?.write,
        );

        if (hasElectronIpc) {
          ipcActiveRef.current = true;
          setConnState('connected');
          unsubscribeIpc = workspaceClient.subscribeTerminalEvents({
            onData: ({ sessionId: evSid, data }) => {
              if (!cancelled && evSid === res.sessionId) {
                term?.write(data);
                onTerminalOutput?.({ sessionId: evSid, data });
              }
            },
            onExit: ({ sessionId: evSid, exitCode }) => {
              if (!cancelled && evSid === res.sessionId) {
                setConnState('exited');
                term?.writeln(`\r\n[Process exited with code ${exitCode ?? 0}]`);
              }
            },
          });
        }

        const wsUrl = resolveWsUrl(res.wsUrl, res.sessionId, cid, cols, rows);
        if (!hasElectronIpc && wsUrl && typeof WebSocket !== 'undefined') {
          const ws = new WebSocket(wsUrl);
          wsRef.current = ws;

          ws.onopen = () => {
            if (!cancelled) setConnState('connected');
          };

          ws.onmessage = (event) => {
            if (cancelled) return;
            try {
              const msg = JSON.parse(String(event.data)) as {
                type: string;
                data?: string;
                replay?: string;
                exitCode?: number;
                clients?: AttachedClientInfo[];
                activeWriterId?: string | null;
                lockedBy?: string | null;
                reason?: string;
              };

              if (msg.type === 'ready') {
                setConnState('connected');
                if (msg.replay && term) {
                  term.write(msg.replay);
                }
              } else if (msg.type === 'data' && typeof msg.data === 'string') {
                term?.write(msg.data);
                onTerminalOutput?.({ sessionId: res.sessionId!, data: msg.data });
              } else if (msg.type === 'clients') {
                setClients(msg.clients ?? []);
                setActiveWriterId(msg.activeWriterId ?? null);
                setLockedBy(msg.lockedBy ?? null);
              } else if (msg.type === 'input-rejected' && msg.reason) {
                showToast(msg.reason);
              } else if (msg.type === 'exit') {
                setConnState('exited');
                term?.writeln(`\r\n[Process exited with code ${msg.exitCode ?? 0}]`);
              }
            } catch {
              // ignore malformed packets
            }
          };

          ws.onerror = () => {
            if (!cancelled) setConnState('offline');
          };

          ws.onclose = () => {
            if (!cancelled) {
              setConnState((prev) => (prev === 'exited' ? 'exited' : 'offline'));
            }
          };
        } else if (!hasElectronIpc) {
          setConnState('offline');
        }

        if (autoOpenWt && res.sessionId) {
          const sid = res.sessionId;
          const wtCwd = res.cwd || rootDir;
          const wtShell = res.shell;
          wtLaunchTimer = window.setTimeout(() => {
            if (cancelled) return;
            const key = `${sid}|${wtShell}`;
            if (launchedWtRef.current !== key) {
              launchedWtRef.current = key;
              void workspaceClient.openWindowsTerminal({
                sessionId: sid,
                cwd: wtCwd,
                shell: wtShell,
                force: false,
              });
            }
          }, 120);
        }
      });

    return () => {
      cancelled = true;
      if (wtLaunchTimer !== null) {
        window.clearTimeout(wtLaunchTimer);
        wtLaunchTimer = null;
      }
      ipcActiveRef.current = false;
      unsubscribeIpc?.();
      resizeObserver?.disconnect();
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      if (sessionIdRef.current) {
        void workspaceClient.closeTerminalSession(sessionIdRef.current);
        sessionIdRef.current = null;
      }
      term?.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [tab.tabId, tab.shell, tab.restartNonce]);

  const sendInterrupt = () => {
    const sid = sessionIdRef.current;
    if (ipcActiveRef.current && sid) {
      void workspaceClient.writeTerminal(sid, '\x03');
      return;
    }
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'data', data: '\x03' }));
    }
  };

  const handleToggleLock = () => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'lock', acquire: !isLockedByMe }));
  };

  const handleOpenWtForPane = async () => {
    const res = await workspaceClient.openWindowsTerminal({
      sessionId: sessionId ?? undefined,
      cwd: terminalCwd || rootDir,
      shell: resolvedShell,
      force: true,
    });
    if (res.ok) {
      showToast(
        res.launcher === 'powershell.exe'
          ? 'Opened PowerShell fallback window (wt.exe not found)'
          : `Opened Windows Terminal (${resolvedShell})`,
      );
    } else {
      showToast(res.error || 'Could not open Windows Terminal');
    }
  };

  return (
    <div
      className="ide-terminal-split-cell"
      style={{ display: visible ? 'flex' : 'none' }}
    >
      <div className="ide-terminal-subbar">
        <div className="ide-terminal-title-row">
          <span
            className={`status-dot ${connState === 'connected' ? 'complete' : connState === 'connecting' ? 'running' : 'blocked'}`}
            aria-hidden="true"
          />
          <span className="mono">{tab.title}</span>
          {shellPid && <span className="step-status mono">PID {shellPid}</span>}
          {hasWtClient ? (
            <span className="step-status mono">ForgeX + WT</span>
          ) : (
            <span className="step-status mono">{connState}</span>
          )}
          {lockedBy && (
            <span className="step-status mono">
              Lock: {isLockedByMe ? 'ForgeX' : lockedBy}
            </span>
          )}
          {activeWriterId && !lockedBy && (
            <span className="dropdown-item-sub mono">
              {activeWriterId === myClientId ? 'ForgeX' : 'wt.exe'}
            </span>
          )}
        </div>

        <div className="ide-terminal-actions">
          {!ipcActiveRef.current && (
            <button
              type="button"
              className={`btn-secondary inline-flex-btn ide-wt-btn ${isLockedByMe ? 'chip-selected' : ''}`}
              aria-pressed={isLockedByMe}
              onClick={handleToggleLock}
              title="Lock exclusive keyboard input to this pane"
            >
              {isLockedByMe ? (
                <Lock size={11} aria-hidden="true" />
              ) : (
                <Unlock size={11} aria-hidden="true" />
              )}
              <span>{isLockedByMe ? 'Unlock' : 'Lock Input'}</span>
            </button>
          )}
          <button
            type="button"
            className="btn-secondary ide-wt-btn mono"
            onClick={sendInterrupt}
            title="Send Ctrl+C interrupt signal"
          >
            Ctrl+C
          </button>
          <button
            type="button"
            className="btn-secondary inline-flex-btn ide-wt-btn"
            onClick={() => void handleOpenWtForPane()}
            title="Open Windows Terminal (wt.exe -d <workspace>, fallback powershell.exe)"
          >
            <ExternalLink size={11} aria-hidden="true" />
            <span>Open Windows Terminal</span>
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="xterm-host-box"
        aria-label={`Interactive Windows ConPTY terminal (${tab.title})`}
        onClick={() => termRef.current?.focus()}
      />
    </div>
  );
}

export function XtermSharedTerminal({
  rootDir,
  terminalCwd,
  onCwdChange,
  onWorkspaceFilesMaybeChanged,
  onActiveTerminalChange,
  onTerminalOutput,
  daytonaMode = false,
}: XtermSharedTerminalProps) {
  const theme = useForgeStore((s) => s.theme);
  const showToast = useForgeStore((s) => s.showToast);

  const [availableShells, setAvailableShells] = useState<TerminalShellDescriptor[]>([
    { id: 'powershell', label: 'Windows PowerShell', exe: 'powershell.exe' },
    { id: 'cmd', label: 'Command Prompt', exe: 'cmd.exe' },
  ]);
  const [tabs, setTabs] = useState<TerminalTabState[]>([
    {
      tabId: 'term-1',
      title: 'PowerShell',
      shell: 'powershell',
      restartNonce: 0,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('term-1');
  const [splitTabId, setSplitTabId] = useState<string | null>(null);
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const [autoOpenWt, setAutoOpenWt] = useState(true);

  const [daytonaCmd, setDaytonaCmd] = useState('');
  const [daytonaOutput, setDaytonaOutput] = useState<string[]>([
    'Daytona remote sandbox shell active.',
  ]);

  useEffect(() => {
    if (daytonaMode) return;
    let mounted = true;
    void workspaceClient.listAvailableShells().then((shells) => {
      if (!mounted || shells.length === 0) return;
      setAvailableShells(shells);
      const hasPwsh = shells.some((s) => s.id === 'pwsh');
      if (hasPwsh) {
        setTabs((prev) =>
          prev.map((t, idx) =>
            idx === 0 && t.restartNonce === 0 && t.shell === 'powershell'
              ? { ...t, shell: 'pwsh', title: 'PowerShell 7' }
              : t,
          ),
        );
      }
    });
    return () => {
      mounted = false;
    };
  }, [daytonaMode]);

  const activeTab = tabs.find((t) => t.tabId === activeTabId) || tabs[0];
  const splitTab = splitTabId ? tabs.find((t) => t.tabId === splitTabId) || null : null;

  useEffect(() => {
    if (daytonaMode || !rootDir) return;
    const norm = rootDir.replace(/[\\/]+$/, '').toLowerCase();
    setTabs((prev) => {
      const existing = prev.find(
        (t) => t.rootDir && t.rootDir.replace(/[\\/]+$/, '').toLowerCase() === norm,
      );
      if (existing) {
        setActiveTabId(existing.tabId);
        return prev;
      }
      if (prev.length === 1 && !prev[0].rootDir) {
        return [{ ...prev[0], rootDir }];
      }
      const baseName = rootDir.split(/[\\/]/).filter(Boolean).pop() || 'Project';
      const nextTab: TerminalTabState = {
        tabId: `term-${Date.now().toString(36)}-${prev.length + 1}`,
        title: baseName,
        shell: prev[0]?.shell || 'powershell',
        rootDir,
        restartNonce: 0,
      };
      setActiveTabId(nextTab.tabId);
      return [...prev, nextTab];
    });
  }, [rootDir, daytonaMode]);

  const handleAddTab = (shellOverride?: TerminalShellId) => {
    const chosenShell = shellOverride || activeTab?.shell || 'powershell';
    const nextNum = tabs.length + 1;
    const desc = availableShells.find((s) => s.id === chosenShell);
    const nextTab: TerminalTabState = {
      tabId: `term-${Date.now().toString(36)}-${nextNum}`,
      title: desc?.label.split(' ')[0] || chosenShell,
      shell: chosenShell,
      rootDir: rootDir || activeTab?.rootDir,
      restartNonce: 0,
    };
    setTabs((prev) => [...prev, nextTab]);
    setActiveTabId(nextTab.tabId);
  };

  const handleToggleSplit = () => {
    if (splitTabId) {
      setSplitTabId(null);
      return;
    }
    const existingOther = tabs.find((t) => t.tabId !== activeTab.tabId);
    if (existingOther) {
      setSplitTabId(existingOther.tabId);
      return;
    }
    const chosenShell = activeTab?.shell || 'powershell';
    const splitNew: TerminalTabState = {
      tabId: `term-split-${Date.now().toString(36)}`,
      title: `${activeTab?.title || 'Shell'} (Split)`,
      shell: chosenShell,
      restartNonce: 0,
    };
    setTabs((prev) => [...prev, splitNew]);
    setSplitTabId(splitNew.tabId);
  };

  const handleKillTab = (tabId: string) => {
    if (tabs.length <= 1) {
      setTabs((prev) =>
        prev.map((t) => (t.tabId === tabId ? { ...t, restartNonce: t.restartNonce + 1 } : t)),
      );
      showToast('Restarted primary shell');
      return;
    }
    const nextTabs = tabs.filter((t) => t.tabId !== tabId);
    setTabs(nextTabs);
    if (activeTabId === tabId) {
      setActiveTabId(nextTabs[0].tabId);
    }
    if (splitTabId === tabId) {
      setSplitTabId(null);
    }
  };

  const handleRestartActive = () => {
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.tabId === activeTab.tabId ? { ...t, restartNonce: t.restartNonce + 1 } : t,
      ),
    );
  };

  const commitRename = () => {
    if (!renamingTabId) return;
    const clean = renameDraft.trim();
    if (clean) {
      setTabs((prev) =>
        prev.map((t) => (t.tabId === renamingTabId ? { ...t, title: clean } : t)),
      );
    }
    setRenamingTabId(null);
  };

  const handleChangeActiveShell = (nextShell: TerminalShellId) => {
    if (!activeTab) return;
    const desc = availableShells.find((s) => s.id === nextShell);
    setTabs((prev) =>
      prev.map((t) =>
        t.tabId === activeTab.tabId
          ? {
              ...t,
              shell: nextShell,
              title: desc?.label.split(' ')[0] || nextShell,
              restartNonce: t.restartNonce + 1,
            }
          : t,
      ),
    );
  };

  const handleDaytonaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = daytonaCmd.trim();
    if (!cmd) return;
    setDaytonaCmd('');
    if (typeof window !== 'undefined' && window.forgeXBridge?.daytona) {
      const res = await window.forgeXBridge.daytona.exec(cmd);
      setDaytonaOutput((prev) => [
        ...prev,
        `$ ${cmd}\n${res.output || res.error || `(exit ${res.exitCode ?? 0})`}`,
      ]);
    }
  };

  if (daytonaMode) {
    return (
      <div className="ide-terminal-pane" aria-label="Workspace terminal">
        <div className="ide-terminal-header">
          <div className="ide-terminal-title-row">
            <span className="workspace-dot" aria-hidden="true" />
            <TerminalIcon size={13} aria-hidden="true" />
            <span>Daytona Sandbox Terminal</span>
          </div>
        </div>
        <pre className="ide-terminal-output">{daytonaOutput.join('\n\n')}</pre>
        <form className="ide-terminal-input-row" onSubmit={(e) => void handleDaytonaSubmit(e)}>
          <span className="mono ide-prompt-prefix" aria-hidden="true">
            $
          </span>
          <input
            type="text"
            className="ide-terminal-input mono"
            aria-label="Terminal command"
            placeholder="Run command inside Daytona sandbox..."
            value={daytonaCmd}
            onChange={(e) => setDaytonaCmd(e.target.value)}
          />
        </form>
      </div>
    );
  }

  return (
    <div className="ide-terminal-pane" aria-label="Workspace terminal">
      <div className="ide-terminal-header">
        <div className="ide-terminal-tabs" role="tablist" aria-label="Terminal sessions">
          <TerminalIcon size={13} aria-hidden="true" />
          {tabs.map((tab) => {
            const selected = tab.tabId === activeTab?.tabId;
            return (
              <div
                key={tab.tabId}
                className={`ide-term-tab ${selected ? 'active' : ''}`}
              >
                {renamingTabId === tab.tabId ? (
                  <input
                    type="text"
                    className="field-input mono ide-term-rename-input"
                    aria-label="Rename terminal tab"
                    value={renameDraft}
                    autoFocus
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename();
                      if (e.key === 'Escape') setRenamingTabId(null);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className="ide-term-tab-btn mono"
                    onClick={() => setActiveTabId(tab.tabId)}
                    onDoubleClick={() => {
                      setRenamingTabId(tab.tabId);
                      setRenameDraft(tab.title);
                    }}
                  >
                    {tab.title}
                  </button>
                )}
                {tabs.length > 1 && (
                  <button
                    type="button"
                    className="icon-btn ide-term-tab-close"
                    aria-label={`Close ${tab.title}`}
                    onClick={() => handleKillTab(tab.tabId)}
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            className="icon-btn"
            aria-label="New terminal tab"
            title="New terminal tab"
            onClick={() => handleAddTab()}
          >
            <Plus size={13} aria-hidden="true" />
          </button>
        </div>

        <div className="ide-terminal-actions">
          <select
            className="field-input mono ide-shell-select"
            aria-label="Windows terminal shell"
            value={activeTab?.shell || 'powershell'}
            onChange={(e) => handleChangeActiveShell(e.target.value as TerminalShellId)}
          >
            {availableShells.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="icon-btn"
            aria-label="Rename active terminal"
            title="Rename terminal tab"
            onClick={() => {
              if (!activeTab) return;
              setRenamingTabId(activeTab.tabId);
              setRenameDraft(activeTab.title);
            }}
          >
            <Pencil size={12} aria-hidden="true" />
          </button>

          <button
            type="button"
            className={`icon-btn ${splitTab ? 'chip-selected' : ''}`}
            aria-label="Split terminal pane"
            aria-pressed={Boolean(splitTab)}
            title="Split terminal side by side"
            onClick={handleToggleSplit}
          >
            <Columns2 size={13} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label="Restart active terminal"
            title="Restart shell"
            onClick={handleRestartActive}
          >
            <RefreshCw size={12} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label="Kill active terminal"
            title="Kill shell process tree"
            onClick={() => activeTab && handleKillTab(activeTab.tabId)}
          >
            <Trash2 size={12} aria-hidden="true" />
          </button>

          <button
            type="button"
            className={`btn-secondary ide-wt-btn ${autoOpenWt ? 'chip-selected' : ''}`}
            aria-pressed={autoOpenWt}
            onClick={() => setAutoOpenWt((v) => !v)}
            title="Auto-open Windows Terminal on new sessions"
          >
            Auto-open WT
          </button>
        </div>
      </div>

      <div className={`ide-terminal-split-grid ${splitTab ? 'split' : ''}`}>
        {tabs.map((tab) => {
          const isPrimary = tab.tabId === activeTab?.tabId;
          const isSplit = splitTab?.tabId === tab.tabId && !isPrimary;
          const isVisible = isPrimary || isSplit;
          return (
            <TerminalPaneInstance
              key={`${tab.tabId}:${tab.shell}:${tab.restartNonce}`}
              tab={tab}
              visible={isVisible}
              isPrimaryActive={isPrimary}
              rootDir={tab.rootDir || rootDir}
              terminalCwd={terminalCwd}
              theme={theme}
              autoOpenWt={autoOpenWt && isPrimary}
              onCwdChange={onCwdChange}
              onWorkspaceFilesMaybeChanged={onWorkspaceFilesMaybeChanged}
              onActiveTerminalChange={onActiveTerminalChange}
              onTerminalOutput={onTerminalOutput}
              onShellsDetected={(shells) => setAvailableShells(shells)}
            />
          );
        })}
      </div>
    </div>
  );
}
