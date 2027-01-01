import {
  AlertCircle,
  AppWindow,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  FileCode2,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitCommit,
  GitPullRequest,
  Globe,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Square,
  Terminal as TerminalIcon,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createOpenHandsClient } from '../api/openhandsClient';
import { tokenizeCode } from '../engine/syntaxHighlight';
import {
  workspaceClient,
  type ClonedRepoInfo,
  type DiagnosticProblem,
  type ProjectRuntimeState,
  type ProjectTasksSummary,
  type ProjectTemplateId,
  type WorkspaceTreeNode,
} from '../engine/workspaceClient';
import { useForgeStore } from '../store/useForgeStore';
import type { OpenHandsStreamEvent } from '../types/forge';
import { SplitResizer } from './SplitResizer';
import { XtermSharedTerminal, type ActiveTerminalInfo } from './XtermSharedTerminal';

interface WorkspaceIdePaneProps {
  backendConversationId?: string;
  repository?: string;
  branch?: string;
  events: OpenHandsStreamEvent[];
  onClose?: () => void;
}

const client = createOpenHandsClient();

const DEFAULT_DIFF = `diff --git a/src/main.tsx b/src/main.tsx
--- a/src/main.tsx
+++ b/src/main.tsx
@@ -1,4 +1,5 @@
 import { StrictMode } from 'react';
 import { createRoot } from 'react-dom/client';
+import App from './App';`;

export function WorkspaceIdePane({
  backendConversationId,
  repository = 'owner/repo',
  branch = 'main',
  events,
  onClose,
}: WorkspaceIdePaneProps) {
  const showToast = useForgeStore((s) => s.showToast);
  const settings = useForgeStore((s) => s.settings);
  const backendStatus = useForgeStore((s) => s.backendStatus);

  const [topTab, setTopTab] = useState<'workspace' | 'problems' | 'jupyter' | 'app' | 'browser'>('workspace');
  const [editorMode, setEditorMode] = useState<'code' | 'diff' | 'git'>('code');
  const [treeCollapsed, setTreeCollapsed] = useState(false);
  const [treeWidthPx, setTreeWidthPx] = useState<number>(220);
  const [terminalHeightPct, setTerminalHeightPct] = useState<number>(34);
  const ideRightPaneRef = useRef<HTMLElement>(null);

  const [repos, setRepos] = useState<ClonedRepoInfo[]>([]);
  const [syncingRepos, setSyncingRepos] = useState(false);

  const [rootName, setRootName] = useState<string>('ForgeX');
  const [rootDir, setRootDir] = useState<string | undefined>(undefined);
  const [nodes, setNodes] = useState<WorkspaceTreeNode[]>([]);
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({
    'src/': true,
  });
  const [openedFilesOrder, setOpenedFilesOrder] = useState<string[]>(['src/main.tsx']);
  const [selectedFile, setSelectedFile] = useState<string>('src/main.tsx');
  const [fileContent, setFileContent] = useState<string>('');
  const [dirty, setDirty] = useState(false);
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const [diffText, setDiffText] = useState<string>(DEFAULT_DIFF);
  const editorTextareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightPreRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  // Project runner & Problems state
  const [activeTerminal, setActiveTerminal] = useState<ActiveTerminalInfo>({
    sessionId: null,
    shell: 'powershell',
    cwd: 'C:\\Users\\Mithran.B\\ForgeX',
  });
  const [projectTasks, setProjectTasks] = useState<ProjectTasksSummary | null>(null);
  const [selectedTaskTarget, setSelectedTaskTarget] = useState<string>('__active_file__');
  const [runStatus, setRunStatus] = useState<'idle' | 'running' | 'stopped' | 'failed'>('idle');
  const [problems, setProblems] = useState<DiagnosticProblem[]>([]);
  const diagnosticsTimerRef = useRef<number | null>(null);

  // Manual project, file, and folder creation state
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [projectNameDraft, setProjectNameDraft] = useState('my-app');
  const [projectParentDraft, setProjectParentDraft] = useState('projects');
  const [projectTemplateDraft, setProjectTemplateDraft] = useState<ProjectTemplateId>('python');
  const [projectDescDraft, setProjectDescDraft] = useState('');
  const [projectInitGit, setProjectInitGit] = useState(true);
  const [projectRunSetup, setProjectRunSetup] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [inlineCreateKind, setInlineCreateKind] = useState<'file' | 'folder' | null>(null);
  const [inlineCreateName, setInlineCreateName] = useState('');

  // App & Browser tabs
  const defaultPreviewUrl =
    backendStatus.daytonaPreviewUrl ||
    (backendStatus.healthy ? backendStatus.baseUrl : '');
  const [appUrl, setAppUrl] = useState<string>(defaultPreviewUrl);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [activeProjectState, setActiveProjectState] = useState<ProjectRuntimeState | null>(null);
  const [browserUrl, setBrowserUrl] = useState<string>('https://docs.openhands.dev');
  const [jupyterInput, setJupyterInput] = useState<string>('print("ForgeX + OpenHands kernel ready")');
  const [jupyterCells, setJupyterCells] = useState<{ code: string; output: string }[]>([
    {
      code: 'import os; print("Runtime:", os.getenv("RUNTIME", "docker"))',
      output: 'Runtime: docker',
    },
  ]);

  // Terminal pane state (backed by shared Windows ConPTY + wt.exe)
  const [terminalOpen, setTerminalOpen] = useState(true);
  const [terminalCwd, setTerminalCwd] = useState<string>('C:\\Users\\Mithran.B\\ForgeX');

  // Git commit & PR
  const [commitMsg, setCommitMsg] = useState('feat: update workspace changes');
  const [prTitle, setPrTitle] = useState('ForgeX automated update');
  const [prBody, setPrBody] = useState('Verified via ForgeX + OpenHands.');
  const [prResultUrl, setPrResultUrl] = useState<string | null>(null);

  useEffect(() => {
    if (backendStatus.daytonaPreviewUrl) {
      setAppUrl(backendStatus.daytonaPreviewUrl);
    }
  }, [backendStatus.daytonaPreviewUrl]);

  const loadFileContent = async (filePath: string, currentRootDir?: string) => {
    setDirty(false);
    if (backendConversationId) {
      const res = await client.readFile(backendConversationId, filePath);
      if (res.ok && res.data) {
        setFileContent(res.data.content);
        return;
      }
    }
    const localRes = await workspaceClient.readFile(currentRootDir ?? rootDir, filePath);
    if (localRes.ok && localRes.content !== undefined) {
      setFileContent(localRes.content);
      return;
    }
    setFileContent(
      `// ${filePath}\n// Repository: ${repository} (${branch})\n`,
    );
  };

  const refreshProjectTasks = useCallback(async (dir?: string) => {
    const [summary, runtime] = await Promise.all([
      workspaceClient.detectProjectTasks(dir),
      workspaceClient.getProjectRuntimeState(dir),
    ]);
    if (summary.ok) {
      setProjectTasks(summary);
    }
    if (runtime.ok) {
      setActiveProjectState(runtime);
      setRunStatus(runtime.running ? 'running' : 'idle');
      if (runtime.previewUrl) {
        setAppUrl(runtime.previewUrl);
      } else {
        setAppUrl(backendStatus.daytonaPreviewUrl || '');
      }
    }
  }, [backendStatus.daytonaPreviewUrl]);

  const refreshProblemsNow = useCallback(async () => {
    const list = await workspaceClient.listProblems();
    setProblems(list);
  }, []);

  const scheduleProblemsRefresh = useCallback(() => {
    if (diagnosticsTimerRef.current) {
      window.clearTimeout(diagnosticsTimerRef.current);
    }
    diagnosticsTimerRef.current = window.setTimeout(() => {
      void refreshProblemsNow();
    }, 180);
  }, [refreshProblemsNow]);

  const loadWorkspaceFiles = async (targetDir?: string) => {
    if (backendConversationId) {
      const [filesRes, diffRes] = await Promise.all([
        client.listFiles(backendConversationId),
        client.getGitDiff(backendConversationId),
      ]);
      if (filesRes.ok && filesRes.data?.files?.length) {
        const mapped: WorkspaceTreeNode[] = filesRes.data.files.map((p) => ({
          path: p,
          name: p.replace(/\/$/, '').split('/').pop() || p,
          kind: p.endsWith('/') ? 'dir' : 'file',
          depth: p.replace(/\/$/, '').split('/').length - 1,
        }));
        setNodes(mapped);
      }
      if (diffRes.ok && diffRes.data?.diff) {
        setDiffText(diffRes.data.diff);
      }
      return;
    }

    const res = await workspaceClient.listFiles(targetDir ?? rootDir);
    if (res.ok) {
      setNodes(res.nodes);
      if (res.rootDir) {
        setRootDir(res.rootDir);
        setTerminalCwd(res.rootDir);
        void refreshProjectTasks(res.rootDir);
      } else {
        void refreshProjectTasks(undefined);
      }
      if (res.rootName) setRootName(res.rootName);

      const defaultFile =
        res.nodes.find((n) => n.path === 'src/main.tsx')?.path ??
        res.nodes.find((n) => n.path === 'README.md')?.path ??
        res.nodes.find((n) => n.kind === 'file')?.path;

      if (defaultFile) {
        setSelectedFile(defaultFile);
        setOpenedFilesOrder((prev) =>
          targetDir ? [defaultFile] : prev.includes(defaultFile) ? prev : [defaultFile, ...prev],
        );
        await loadFileContent(defaultFile, res.rootDir);
      }
    }
  };

  useEffect(() => {
    void workspaceClient.listRepos(false).then((res) => {
      if (res.ok && res.repos.length > 0) {
        setRepos(res.repos);
      }
    });
  }, []);

  useEffect(() => {
    void loadWorkspaceFiles();
    const unsubDiag = workspaceClient.subscribeDiagnostics((list) => {
      setProblems(list);
    });
    const unsubRun =
      typeof window !== 'undefined' && window.forgeXBridge?.run?.onStatus
        ? window.forgeXBridge.run.onStatus((st) => {
            setRunStatus(st.status === 'running' ? 'running' : st.status === 'stopped' ? 'stopped' : st.status === 'failed' ? 'failed' : 'idle');
          })
        : () => {};
    return () => {
      unsubDiag();
      unsubRun();
    };
  }, [backendConversationId]);

  const handleSaveActiveFile = useCallback(async () => {
    if (!selectedFile) return false;
    const res = await workspaceClient.writeFile(rootDir, selectedFile, fileContent);
    if (res.ok) {
      setDirty(false);
      showToast(`Saved ${selectedFile}`);
      return true;
    }
    showToast(res.error || `Failed saving ${selectedFile}`);
    return false;
  }, [rootDir, selectedFile, fileContent, showToast]);

  const handleRunActive = useCallback(async () => {
    if (!terminalOpen) {
      setTerminalOpen(true);
    }
    if (!activeTerminal.sessionId) {
      showToast('Integrated terminal is still initializing — try again in a moment.');
      return;
    }
    if (dirty && selectedFile) {
      const saved = await handleSaveActiveFile();
      if (!saved) return;
    } else if (selectedFile) {
      // Save file before every run per Run Code spec
      await workspaceClient.writeFile(rootDir, selectedFile, fileContent);
      setDirty(false);
    }

    const isUserSubProject = Boolean(rootDir && /[/\\]projects[/\\]/i.test(rootDir));
    const isWebRunTarget =
      selectedTaskTarget === 'npm:dev' ||
      selectedTaskTarget === 'npm:start' ||
      selectedFile.toLowerCase().endsWith('.html') ||
      (isUserSubProject &&
        (selectedTaskTarget === '__active_file__' &&
          ['.js', '.mjs', '.cjs', '.py', '.html', '.json'].some((ext) =>
            selectedFile.toLowerCase().endsWith(ext),
          )));

    if (rootDir && isWebRunTarget) {
      const runtimeRes = await workspaceClient.startProjectRun({
        projectDir: rootDir,
        sessionId: activeTerminal.sessionId || undefined,
        shell: activeTerminal.shell,
        entryFile: selectedFile,
        scriptName: selectedTaskTarget.startsWith('npm:') ? selectedTaskTarget.slice(4) : undefined,
      });
      if (!runtimeRes.ok) {
        setRunStatus('failed');
        showToast(runtimeRes.error || 'Could not start project');
        return;
      }
      setActiveProjectState(runtimeRes);
      setRunStatus('running');
      setProblems([]);
      if (runtimeRes.previewUrl) {
        setAppUrl(runtimeRes.previewUrl);
        setPreviewNonce((n) => n + 1);
      }
      if (runtimeRes.reassigned && runtimeRes.reason) {
        showToast(runtimeRes.reason);
      } else {
        showToast(
          `Running ${runtimeRes.projectName} on ${runtimeRes.previewUrl} (PID ${runtimeRes.pid})`,
        );
      }
      scheduleProblemsRefresh();
      return;
    }

    let payload: Parameters<typeof workspaceClient.runCode>[0] = {
      sessionId: activeTerminal.sessionId,
      rootDir,
      filePath: selectedFile,
      initiator: 'user',
      approved: true,
    };

    if (selectedTaskTarget.startsWith('npm:')) {
      payload = {
        sessionId: activeTerminal.sessionId,
        rootDir,
        scriptKind: 'npm',
        scriptName: selectedTaskTarget.slice(4),
        initiator: 'user',
        approved: true,
      };
    } else if (selectedTaskTarget === 'maven:test') {
      payload = {
        sessionId: activeTerminal.sessionId,
        rootDir,
        scriptKind: 'maven',
        scriptName: 'test',
        initiator: 'user',
        approved: true,
      };
    } else if (selectedTaskTarget === 'gradle:test') {
      payload = {
        sessionId: activeTerminal.sessionId,
        rootDir,
        scriptKind: 'gradle',
        scriptName: 'test',
        initiator: 'user',
        approved: true,
      };
    } else if (selectedTaskTarget.startsWith('vscode:')) {
      payload = {
        sessionId: activeTerminal.sessionId,
        rootDir,
        filePath: selectedFile,
        overrideTaskLabel: selectedTaskTarget.slice(7),
        initiator: 'user',
        approved: true,
      };
    }

    const res = await workspaceClient.runCode(payload);
    if (!res.ok) {
      setRunStatus('failed');
      showToast(res.error || 'Could not run code');
      return;
    }
    setRunStatus('running');
    setProblems([]);
    scheduleProblemsRefresh();
  }, [
    terminalOpen,
    activeTerminal.sessionId,
    dirty,
    selectedFile,
    rootDir,
    fileContent,
    selectedTaskTarget,
    handleSaveActiveFile,
    showToast,
    scheduleProblemsRefresh,
  ]);

  const handleStopActive = async () => {
    if (rootDir && activeProjectState?.running) {
      const res = await workspaceClient.stopProjectRun(rootDir);
      setActiveProjectState((prev) => (prev ? { ...prev, running: false } : prev));
      setRunStatus('stopped');
      showToast(
        res.stopped
          ? `Stopped ${activeProjectState.projectName} (port ${activeProjectState.port})`
          : 'Project is not running',
      );
      return;
    }
    if (!activeTerminal.sessionId) return;
    await workspaceClient.stopCodeRun(activeTerminal.sessionId);
    setRunStatus('stopped');
    showToast('Sent stop signal to running process');
  };

  const handleRerunActive = async () => {
    if (rootDir && activeProjectState?.port) {
      if (selectedFile) {
        await workspaceClient.writeFile(rootDir, selectedFile, fileContent);
        setDirty(false);
      }
      const res = await workspaceClient.restartProjectRun({
        projectDir: rootDir,
        sessionId: activeTerminal.sessionId || undefined,
        shell: activeTerminal.shell,
        entryFile: selectedFile,
        scriptName: selectedTaskTarget.startsWith('npm:') ? selectedTaskTarget.slice(4) : undefined,
      });
      if (res.ok) {
        setActiveProjectState(res);
        setRunStatus('running');
        if (res.previewUrl) {
          setAppUrl(res.previewUrl);
          setPreviewNonce((n) => n + 1);
        }
        showToast(`Restarted ${res.projectName} on ${res.previewUrl}`);
        scheduleProblemsRefresh();
      } else {
        showToast(res.error || 'Restart failed');
      }
      return;
    }
    if (!activeTerminal.sessionId) return;
    if (selectedFile) {
      await workspaceClient.writeFile(rootDir, selectedFile, fileContent);
      setDirty(false);
    }
    const res = await workspaceClient.rerunCode(activeTerminal.sessionId);
    if (res.ok) {
      setRunStatus('running');
      scheduleProblemsRefresh();
    } else {
      showToast(res.error || 'Nothing to re-run yet');
    }
  };

  const handleInlineCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetPath = inlineCreateName.trim().replace(/^[/\\]+/, '');
    if (!targetPath || !inlineCreateKind) return;

    if (inlineCreateKind === 'folder') {
      const res = await workspaceClient.createDirectory(rootDir, targetPath);
      if (!res.ok) {
        showToast(res.error || 'Could not create folder');
        return;
      }
      setExpandedDirs((prev) => ({ ...prev, [`${res.path}/`]: true }));
      showToast(`Created folder ${res.path}`);
    } else {
      const res = await workspaceClient.writeFile(rootDir, targetPath, '');
      if (!res.ok) {
        showToast(res.error || 'Could not create file');
        return;
      }
      const createdPath = res.path || targetPath;
      setSelectedFile(createdPath);
      setOpenedFilesOrder((prev) => (prev.includes(createdPath) ? prev : [...prev, createdPath]));
      setFileContent('');
      setDirty(false);
      setEditorMode('code');
      showToast(`Created ${createdPath}`);
    }

    setInlineCreateKind(null);
    setInlineCreateName('');
    await loadWorkspaceFiles(rootDir);
  };

  const handleCreateProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingProject) return;
    setCreatingProject(true);
    const res = await workspaceClient.createProject({
      rootDir,
      projectName: projectNameDraft.trim(),
      parentFolder: projectParentDraft.trim() || 'projects',
      template: projectTemplateDraft,
      description: projectDescDraft.trim(),
      initGit: projectInitGit,
    });
    setCreatingProject(false);

    if (!res.ok || !res.projectDir) {
      showToast(res.error || 'Failed to create project');
      return;
    }

    setNewProjectOpen(false);
    setTopTab('workspace');
    setEditorMode('code');
    setExpandedDirs({ 'src/': true });

    const repoRefresh = await workspaceClient.listRepos(false);
    if (repoRefresh.ok) {
      setRepos(repoRefresh.repos);
    }

    await loadWorkspaceFiles(res.projectDir);
    if (res.entryFile) {
      setSelectedFile(res.entryFile);
      setOpenedFilesOrder([res.entryFile]);
      await loadFileContent(res.entryFile, res.projectDir);
    }

    if (projectRunSetup && res.setupCommand && activeTerminal.sessionId) {
      await workspaceClient.writeTerminal(
        activeTerminal.sessionId,
        `cd "${res.projectDir}"; ${res.setupCommand}\r`,
      );
    }

    showToast(`Created ${res.relativeDir} (${res.filesCreated?.length || 0} files)`);
  };

  const jumpToProblem = async (problem: DiagnosticProblem) => {
    setTopTab('workspace');
    setEditorMode('code');
    setSelectedFile(problem.file);
    setHighlightedLine(problem.line);
    setOpenedFilesOrder((prev) => (prev.includes(problem.file) ? prev : [...prev, problem.file]));
    await loadFileContent(problem.file);

    window.setTimeout(() => {
      const textarea = editorTextareaRef.current;
      if (!textarea) return;
      const lines = textarea.value.split('\n');
      const targetIdx = Math.max(0, Math.min(lines.length - 1, problem.line - 1));
      let offset = 0;
      for (let i = 0; i < targetIdx; i += 1) {
        offset += lines[i].length + 1;
      }
      const colOffset = Math.max(0, (problem.column || 1) - 1);
      const startPos = Math.min(textarea.value.length, offset + colOffset);
      const endPos = Math.min(textarea.value.length, offset + lines[targetIdx].length);
      textarea.focus();
      textarea.setSelectionRange(startPos, endPos);
      textarea.scrollTop = Math.max(0, targetIdx * 19 - 80);
    }, 60);
  };

  // Global keyboard shortcuts inside IDE: Ctrl+F5 to Run, Ctrl+S to Save active file
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'F5') {
        e.preventDefault();
        void handleRunActive();
      } else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 's') {
        if (topTab === 'workspace' && editorMode === 'code' && selectedFile) {
          e.preventDefault();
          void handleSaveActiveFile();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRunActive, handleSaveActiveFile, topTab, editorMode, selectedFile]);

  const handleSelectRepo = async (repoPath: string) => {
    setExpandedDirs({ 'src/': true });
    await loadWorkspaceFiles(repoPath);
    const chosen = repos.find((r) => r.path === repoPath);
    if (chosen) {
      showToast(`Switched workspace to ${chosen.name} (${chosen.branch})`);
    }
  };

  const handleSyncAllRepos = async () => {
    if (syncingRepos) return;
    setSyncingRepos(true);
    const res = await workspaceClient.syncAllRepos();
    setSyncingRepos(false);
    if (res.ok) {
      const okCount = res.results.filter((r) => r.ok).length;
      showToast(`Synced ${okCount}/${res.results.length} cloned repositories`);
      const refreshed = await workspaceClient.listRepos(true);
      if (refreshed.ok) setRepos(refreshed.repos);
    } else {
      showToast('Failed syncing repositories');
    }
  };

  const visibleNodes = useMemo(() => {
    return nodes.filter((node) => {
      const parts = node.path.replace(/\/$/, '').split('/');
      for (let i = 1; i < parts.length; i += 1) {
        const parentDir = `${parts.slice(0, i).join('/')}/`;
        if (!expandedDirs[parentDir]) {
          return false;
        }
      }
      return true;
    });
  }, [nodes, expandedDirs]);

  const toggleDir = (dirPath: string) => {
    setExpandedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const handleOpenFile = async (node: WorkspaceTreeNode) => {
    if (node.kind === 'dir') {
      toggleDir(node.path);
      return;
    }
    setSelectedFile(node.path);
    setEditorMode('code');
    setOpenedFilesOrder((prev) =>
      prev.includes(node.path) ? prev : [...prev, node.path],
    );
    await loadFileContent(node.path);
  };

  const handleOpenVsCode = async () => {
    const ordered = Array.from(
      new Set([...openedFilesOrder, selectedFile].filter((f) => f && !f.endsWith('/'))),
    );
    const res = await workspaceClient.openInVsCode(rootDir, ordered);
    if (res.ok) {
      showToast(
        `Opened VS Code (${rootName}) with ${ordered.length} ${ordered.length === 1 ? 'file' : 'files'} in order`,
      );
    } else {
      showToast(res.error || 'Could not launch VS Code');
    }
  };

  const browseEvents = useMemo(() => {
    return events.filter((e) => e.kind === 'browser' || e.actionType === 'browse');
  }, [events]);

  const handleRunJupyter = (e: React.FormEvent) => {
    e.preventDefault();
    const code = jupyterInput.trim();
    if (!code) return;
    setJupyterCells((prev) => [
      ...prev,
      {
        code,
        output: `Out[${prev.length + 1}]: executed in ${settings.runtime} kernel`,
      },
    ]);
    setJupyterInput('');
  };

  const handleCommit = async () => {
    if (!commitMsg.trim()) return;
    if (backendConversationId) {
      const res = await client.gitCommit(backendConversationId, commitMsg);
      if (!res.ok) {
        showToast(res.error || 'Git commit failed');
        return;
      }
    }
    showToast(`Committed: "${commitMsg}"`);
  };

  const handlePush = async () => {
    if (backendConversationId) {
      const res = await client.gitPush(backendConversationId, branch);
      if (!res.ok) {
        showToast(res.error || 'Git push failed');
        return;
      }
    }
    showToast(`Pushed branch ${branch} to ${repository}`);
  };

  const handleCreatePr = async () => {
    const provider = settings.integrations.gitlab.connected
      ? 'gitlab'
      : settings.integrations.bitbucket.connected
        ? 'bitbucket'
        : 'github';

    if (backendConversationId) {
      const res = await client.createPullRequest(backendConversationId, {
        provider,
        title: prTitle,
        body: prBody,
        head: branch,
        base: 'main',
      });
      if (!res.ok) {
        showToast(res.error || 'Failed to create Pull Request');
        return;
      }
      if (res.data?.url) {
        setPrResultUrl(res.data.url);
      }
    } else {
      setPrResultUrl(`https://github.com/${repository}/pull/new/${branch}`);
    }
    showToast(`Pull request created on ${provider}`);
  };

  const fileLines = fileContent.split('\n');
  const highlightedTokens = useMemo(
    () => tokenizeCode(fileContent, selectedFile),
    [fileContent, selectedFile],
  );

  const handleEditorScroll = () => {
    const ta = editorTextareaRef.current;
    if (!ta) return;
    if (highlightPreRef.current) {
      highlightPreRef.current.scrollTop = ta.scrollTop;
      highlightPreRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  return (
    <section ref={ideRightPaneRef} className="ide-right-pane" aria-label="Workspace IDE">
      {/* Top Pane: Workspace / Jupyter / App BETA / Browser */}
      <div className="ide-top-pane">
        <div className="ide-tabs-bar" role="tablist" aria-label="Workspace surfaces">
          <button
            type="button"
            role="tab"
            aria-selected={topTab === 'workspace'}
            aria-pressed={topTab === 'workspace'}
            className={`ide-tab-btn ${topTab === 'workspace' ? 'active' : ''}`}
            onClick={() => setTopTab('workspace')}
          >
            <Code2 size={14} aria-hidden="true" />
            <span>Workspace</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={topTab === 'problems'}
            aria-pressed={topTab === 'problems'}
            className={`ide-tab-btn ${topTab === 'problems' ? 'active' : ''}`}
            onClick={() => {
              setTopTab('problems');
              void refreshProblemsNow();
            }}
          >
            <AlertCircle size={14} aria-hidden="true" />
            <span>Problems</span>
            {problems.length > 0 && (
              <span className="ide-problem-badge">{problems.length}</span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={topTab === 'jupyter'}
            aria-pressed={topTab === 'jupyter'}
            className={`ide-tab-btn ${topTab === 'jupyter' ? 'active' : ''}`}
            onClick={() => setTopTab('jupyter')}
          >
            <span className="mono" style={{ fontSize: 12 }} aria-hidden="true">
              ::
            </span>
            <span>Jupyter</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={topTab === 'app'}
            aria-pressed={topTab === 'app'}
            className={`ide-tab-btn ${topTab === 'app' ? 'active' : ''}`}
            onClick={() => setTopTab('app')}
          >
            <AppWindow size={14} aria-hidden="true" />
            <span>App</span>
            <span className="beta-badge">BETA</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={topTab === 'browser'}
            aria-pressed={topTab === 'browser'}
            className={`ide-tab-btn ${topTab === 'browser' ? 'active' : ''}`}
            onClick={() => setTopTab('browser')}
          >
            <Globe size={14} aria-hidden="true" />
            <span>Browser</span>
          </button>

          <div className="composer-toolbar-spacer" />

          <button
            type="button"
            className={`ide-tab-btn ${terminalOpen ? 'active' : ''}`}
            aria-pressed={terminalOpen}
            onClick={() => setTerminalOpen((v) => !v)}
            title="Toggle Shared Windows ConPTY Terminal"
          >
            <TerminalIcon size={13} aria-hidden="true" />
            <span>Terminal</span>
          </button>

          {onClose && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Close workspace split view"
              onClick={onClose}
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="ide-tab-panel">
          {topTab === 'workspace' && (
            <div className="ide-workspace-grid">
              {!treeCollapsed ? (
                <>
                  <div className="ide-tree-col" style={{ width: `${treeWidthPx}px` }}>
                  <div className="ide-tree-header">
                    <span className="ide-tree-title">Workspace</span>
                    <div className="conversations-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="New file"
                        title="Create new file in workspace"
                        onClick={() => {
                          setInlineCreateKind('file');
                          setInlineCreateName('');
                        }}
                      >
                        <FilePlus2 size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="New workspace folder"
                        title="Create new folder in workspace"
                        onClick={() => {
                          setInlineCreateKind('folder');
                          setInlineCreateName('');
                        }}
                      >
                        <FolderPlus size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Refresh workspace files"
                        onClick={() => void loadWorkspaceFiles(rootDir)}
                      >
                        <RefreshCw size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Collapse file tree"
                        onClick={() => setTreeCollapsed(true)}
                      >
                        <ChevronLeft size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="ide-new-project-btn"
                    onClick={() => setNewProjectOpen(true)}
                  >
                    <FolderPlus size={13} aria-hidden="true" />
                    <span>New Project</span>
                  </button>

                  {inlineCreateKind && (
                    <form className="ide-inline-create" onSubmit={(e) => void handleInlineCreateSubmit(e)}>
                      <input
                        type="text"
                        className="field-input mono"
                        aria-label={inlineCreateKind === 'file' ? 'New file path' : 'New folder path'}
                        placeholder={inlineCreateKind === 'file' ? 'src/app.py' : 'src/utils'}
                        value={inlineCreateName}
                        autoFocus
                        onChange={(e) => setInlineCreateName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setInlineCreateKind(null);
                            setInlineCreateName('');
                          }
                        }}
                      />
                      <button type="submit" className="btn-secondary ide-wt-btn">
                        Add
                      </button>
                    </form>
                  )}

                  {repos.length > 1 && (
                    <div className="ide-repo-switcher">
                      <select
                        className="field-input mono ide-repo-select"
                        aria-label="Active cloned repository"
                        value={rootDir || repos[0]?.path || ''}
                        onChange={(e) => void handleSelectRepo(e.target.value)}
                      >
                        {repos.map((r) => (
                          <option key={r.id} value={r.path}>
                            {r.name} ({r.branch})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn-secondary ide-wt-btn"
                        disabled={syncingRepos}
                        onClick={() => void handleSyncAllRepos()}
                        title="Fast-forward pull all cloned repositories in parallel"
                      >
                        {syncingRepos ? 'Syncing...' : `Sync (${repos.length})`}
                      </button>
                    </div>
                  )}

                  <div className="ide-tree-root mono">
                    <FolderOpen size={13} aria-hidden="true" />
                    <span>{rootName}</span>
                  </div>

                  <div className="ide-tree-list" role="list" aria-label="Workspace files">
                    {visibleNodes.map((node) => {
                      const isExpanded = Boolean(expandedDirs[node.path]);
                      return (
                        <button
                          key={node.path}
                          type="button"
                          role="listitem"
                          className={`ide-tree-item ${selectedFile === node.path ? 'active' : ''}`}
                          style={{ paddingLeft: `${8 + node.depth * 12}px` }}
                          onClick={() => void handleOpenFile(node)}
                        >
                          {node.kind === 'dir' ? (
                            isExpanded ? (
                              <ChevronDown size={12} aria-hidden="true" />
                            ) : (
                              <ChevronRight size={12} aria-hidden="true" />
                            )
                          ) : null}
                          {node.kind === 'dir' ? (
                            <Folder size={13} aria-hidden="true" />
                          ) : (
                            <FileCode2 size={13} aria-hidden="true" />
                          )}
                          <span className="conversation-row-title mono">{node.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className="vscode-btn"
                    onClick={() => void handleOpenVsCode()}
                  >
                    <Code2 size={14} aria-hidden="true" />
                    <span>Open in VS Code</span>
                  </button>
                  </div>
                  <SplitResizer
                    orientation="vertical"
                    ariaLabel="Resize workspace file tree and editor"
                    ariaValueNow={treeWidthPx}
                    ariaValueMin={150}
                    ariaValueMax={460}
                    onDragDelta={(delta) =>
                      setTreeWidthPx((prev) => Math.max(150, Math.min(460, prev + delta)))
                    }
                    onDoubleClickReset={() => setTreeWidthPx(220)}
                  />
                </>
              ) : (
                <div className="ide-tree-collapsed">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Expand file tree"
                    onClick={() => setTreeCollapsed(false)}
                  >
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className="ide-editor-col">
                <div className="ide-editor-bar">
                  <div className="ide-open-tabs">
                    {editorMode === 'code' ? (
                      openedFilesOrder.map((f) => (
                        <button
                          key={f}
                          type="button"
                          className={`ide-file-tab mono ${selectedFile === f ? 'active' : ''}`}
                          onClick={() => {
                            setSelectedFile(f);
                            void loadFileContent(f);
                          }}
                        >
                          {f.split('/').pop()}
                        </button>
                      ))
                    ) : (
                      <span className="mono ide-editor-path">
                        {editorMode === 'diff'
                          ? `git diff (${branch})`
                          : `${repository} · ${branch}`}
                      </span>
                    )}
                  </div>
                  <div className="ide-editor-controls">
                    <select
                      className="field-input mono ide-shell-select"
                      aria-label="Run target or task"
                      value={selectedTaskTarget}
                      onChange={(e) => setSelectedTaskTarget(e.target.value)}
                    >
                      <option value="__active_file__">Current File</option>
                      {projectTasks?.packageScripts &&
                        Object.keys(projectTasks.packageScripts).map((script) => (
                          <option key={`npm:${script}`} value={`npm:${script}`}>
                            npm: {script}
                          </option>
                        ))}
                      {projectTasks?.hasPomXml && <option value="maven:test">mvn test</option>}
                      {projectTasks?.hasGradle && <option value="gradle:test">gradle test</option>}
                      {projectTasks?.vscodeTasks?.map((t) => (
                        <option key={`vscode:${t.label}`} value={`vscode:${t.label}`}>
                          task: {t.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      className="btn-secondary inline-flex-btn ide-wt-btn"
                      aria-label="Save file"
                      onClick={() => void handleSaveActiveFile()}
                      title="Save active file (Ctrl+S)"
                    >
                      <Save size={12} aria-hidden="true" />
                      <span>{dirty ? 'Save*' : 'Save'}</span>
                    </button>

                    <button
                      type="button"
                      className="btn-primary inline-flex-btn ide-wt-btn"
                      aria-label="Run code"
                      onClick={() => void handleRunActive()}
                      title="Save and run active file in integrated terminal (Ctrl+F5)"
                    >
                      <Play size={12} aria-hidden="true" />
                      <span>Run</span>
                    </button>

                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Re-run last command"
                      title="Re-run last command"
                      onClick={() => void handleRerunActive()}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Stop running code"
                      title="Stop active process (Ctrl+C)"
                      disabled={runStatus !== 'running' && !activeTerminal.sessionId}
                      onClick={() => void handleStopActive()}
                    >
                      <Square size={12} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="segmented-control" role="group" aria-label="Editor mode">
                    <button
                      type="button"
                      className="segment-btn"
                      aria-pressed={editorMode === 'code'}
                      onClick={() => setEditorMode('code')}
                    >
                      Code
                    </button>
                    <button
                      type="button"
                      className="segment-btn"
                      aria-pressed={editorMode === 'diff'}
                      onClick={() => setEditorMode('diff')}
                    >
                      Diff
                    </button>
                    <button
                      type="button"
                      className="segment-btn"
                      aria-pressed={editorMode === 'git'}
                      onClick={() => setEditorMode('git')}
                    >
                      Commit & PR
                    </button>
                  </div>
                </div>

                {editorMode === 'code' && (
                  <div className="ide-code-editor-wrap">
                    <div ref={gutterRef} className="ide-code-gutter" aria-hidden="true">
                      {fileLines.map((_line, idx) => (
                        <div
                          key={idx}
                          className={`ide-code-line ${highlightedLine === idx + 1 ? 'highlighted' : ''}`}
                        >
                          <span className="ide-line-num">{idx + 1}</span>
                        </div>
                      ))}
                    </div>
                    <div className="ide-code-stage">
                      <pre
                        ref={highlightPreRef}
                        className="ide-code-highlight mono"
                        aria-hidden="true"
                      >
                        {highlightedTokens.map((tok, idx) => (
                          <span key={idx} className={`syn-${tok.kind}`}>
                            {tok.text}
                          </span>
                        ))}
                        {'\n'}
                      </pre>
                      <textarea
                        ref={editorTextareaRef}
                        className="ide-code-textarea mono"
                        aria-label="Workspace file editor"
                        spellCheck={false}
                        value={fileContent}
                        onScroll={handleEditorScroll}
                        onChange={(e) => {
                          setFileContent(e.target.value);
                          setDirty(true);
                          setHighlightedLine(null);
                        }}
                      />
                    </div>
                  </div>
                )}

                {editorMode === 'diff' && (
                  <pre className="ide-code-scroll mono" style={{ padding: 14, margin: 0 }}>
                    {diffText}
                  </pre>
                )}

                {editorMode === 'git' && (
                  <div className="ide-git-panel">
                    <label className="field-group">
                      <span className="field-label">
                        <GitBranch size={12} aria-hidden="true" /> Commit Message
                      </span>
                      <input
                        type="text"
                        className="field-input"
                        aria-label="Commit message"
                        value={commitMsg}
                        onChange={(e) => setCommitMsg(e.target.value)}
                      />
                    </label>
                    <div className="card-inline-actions">
                      <button
                        type="button"
                        className="btn-secondary inline-flex-btn"
                        onClick={() => void handleCommit()}
                      >
                        <GitCommit size={13} aria-hidden="true" />
                        <span>Commit</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary inline-flex-btn"
                        onClick={() => void handlePush()}
                      >
                        <Upload size={13} aria-hidden="true" />
                        <span>Push</span>
                      </button>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Pull Request Title</span>
                      <input
                        type="text"
                        className="field-input"
                        aria-label="Pull request title"
                        value={prTitle}
                        onChange={(e) => setPrTitle(e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span className="field-label">Description</span>
                      <textarea
                        rows={3}
                        className="field-input"
                        aria-label="Pull request description"
                        value={prBody}
                        onChange={(e) => setPrBody(e.target.value)}
                      />
                    </label>
                    <div>
                      <button
                        type="button"
                        className="btn-primary inline-flex-btn"
                        onClick={() => void handleCreatePr()}
                      >
                        <GitPullRequest size={14} aria-hidden="true" />
                        <span>Create Pull Request</span>
                      </button>
                    </div>
                    {prResultUrl && (
                      <div className="field-hint mono">PR ready: {prResultUrl}</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {topTab === 'problems' && (
            <div className="ide-subtab-pad" aria-label="Problems panel">
              <div className="inline-input-row">
                <span className="step-status mono">
                  {problems.length === 0
                    ? 'No compiler or runtime problems detected.'
                    : `${problems.length} problem${problems.length === 1 ? '' : 's'} detected — click to jump to line`}
                </span>
                {problems.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setProblems([]);
                      void workspaceClient.clearProblems();
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              {problems.length > 0 && (
                <div className="ide-problems-list" role="list">
                  {problems.map((prob) => (
                    <button
                      key={prob.id}
                      type="button"
                      role="listitem"
                      className="ide-problem-row"
                      onClick={() => void jumpToProblem(prob)}
                    >
                      <div className="ide-problem-main">
                        <span className="ide-problem-msg">{prob.message}</span>
                        <span className="ide-problem-loc mono">
                          {prob.file}:{prob.line}:{prob.column} · {prob.source}
                        </span>
                      </div>
                      <span className="step-status mono">{prob.severity}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {topTab === 'jupyter' && (
            <div className="ide-subtab-pad">
              <div className="jupyter-cells">
                {jupyterCells.map((cell, i) => (
                  <div key={i} className="jupyter-cell">
                    <div className="mono jupyter-in">In [{i + 1}]: {cell.code}</div>
                    <pre className="mono jupyter-out">{cell.output}</pre>
                  </div>
                ))}
              </div>
              <form className="inline-input-row" onSubmit={handleRunJupyter}>
                <input
                  type="text"
                  className="field-input mono"
                  aria-label="Jupyter cell code"
                  placeholder="Enter Python / notebook cell expression..."
                  value={jupyterInput}
                  onChange={(e) => setJupyterInput(e.target.value)}
                />
                <button type="submit" className="btn-secondary">
                  Run cell
                </button>
              </form>
            </div>
          )}

          {topTab === 'app' && (
            <div className="ide-subtab-pad">
              <div className="inline-input-row">
                <input
                  type="url"
                  className="field-input mono"
                  aria-label="App preview URL"
                  placeholder="Click Run on a project to launch its dedicated localhost server..."
                  value={appUrl}
                  onChange={(e) => setAppUrl(e.target.value)}
                />
                {activeProjectState?.port && (
                  <span className="step-status mono">
                    port {activeProjectState.port}
                    {activeProjectState.pid ? ` · PID ${activeProjectState.pid}` : ''}
                  </span>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPreviewNonce((n) => n + 1)}
                >
                  Reload
                </button>
              </div>
              <div className="ide-preview-frame-wrap">
                {appUrl ? (
                  <iframe
                    key={`${appUrl}#${previewNonce}`}
                    title="Workspace App Preview"
                    src={appUrl}
                    className="ide-preview-iframe"
                    sandbox="allow-scripts allow-same-origin allow-forms"
                  />
                ) : (
                  <div className="automations-empty">
                    No active preview URL for this workspace yet. Click Run on a web project to assign a dedicated port and start its preview.
                  </div>
                )}
              </div>
            </div>
          )}

          {topTab === 'browser' && (
            <div className="ide-subtab-pad">
              <div className="inline-input-row">
                <input
                  type="url"
                  className="field-input mono"
                  aria-label="Agent browser URL"
                  value={browserUrl}
                  onChange={(e) => setBrowserUrl(e.target.value)}
                />
                <span className="step-status mono">
                  {settings.enableBrowsing ? 'browsing enabled' : 'browsing disabled'}
                </span>
              </div>
              {browseEvents.length === 0 ? (
                <div className="automations-empty">
                  Agent browser actions and page snapshots will appear here while browsing is enabled.
                </div>
              ) : (
                <div className="jupyter-cells">
                  {browseEvents.map((ev) => (
                    <div key={ev.id} className="jupyter-cell">
                      <div className="mono jupyter-in">{ev.title}</div>
                      <pre className="mono jupyter-out">{ev.content}</pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Pane: Shared Windows ConPTY Terminal */}
      {terminalOpen && (
        <>
          <SplitResizer
            orientation="horizontal"
            ariaLabel="Resize workspace editor and terminal"
            ariaValueNow={Math.round(terminalHeightPct)}
            ariaValueMin={18}
            ariaValueMax={75}
            onDragDelta={(delta) => {
              const totalH = ideRightPaneRef.current?.clientHeight || 640;
              setTerminalHeightPct((prev) => {
                const next = prev - (delta / totalH) * 100;
                return Math.max(18, Math.min(75, Number(next.toFixed(2))));
              });
            }}
            onDoubleClickReset={() => setTerminalHeightPct(34)}
          />
          <div className="ide-terminal-host" style={{ height: `${terminalHeightPct}%` }}>
            <XtermSharedTerminal
              rootDir={rootDir}
              terminalCwd={terminalCwd}
              onCwdChange={setTerminalCwd}
              onWorkspaceFilesMaybeChanged={() => void loadWorkspaceFiles(rootDir)}
              onActiveTerminalChange={setActiveTerminal}
              onTerminalOutput={() => scheduleProblemsRefresh()}
              daytonaMode={backendStatus.mode === 'daytona'}
            />
          </div>
        </>
      )}

      {newProjectOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setNewProjectOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setNewProjectOpen(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-project-dialog-title"
            className="project-wizard-dialog"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleCreateProjectSubmit(e)}
          >
            <div className="project-wizard-header">
              <h2 id="new-project-dialog-title" className="project-wizard-title">
                Create New Project
              </h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close new project dialog"
                onClick={() => setNewProjectOpen(false)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            <label className="field-group">
              <span className="field-label">Project Name</span>
              <input
                type="text"
                className="field-input mono"
                aria-label="Project name"
                value={projectNameDraft}
                autoFocus
                required
                onChange={(e) => setProjectNameDraft(e.target.value)}
              />
            </label>

            <label className="field-group">
              <span className="field-label">Location inside ForgeX workspace</span>
              <input
                type="text"
                className="field-input mono"
                aria-label="Parent folder"
                value={projectParentDraft}
                onChange={(e) => setProjectParentDraft(e.target.value)}
              />
              <span className="field-hint mono">
                Target: {(projectParentDraft.trim() || 'projects').replace(/\/+$/, '')}/{projectNameDraft.trim() || 'my-app'}
              </span>
            </label>

            <div className="field-group">
              <span className="field-label">Stack / Template</span>
              <div className="project-template-grid" role="group" aria-label="Project template">
                {(
                  [
                    { id: 'python', label: 'Python' },
                    { id: 'node', label: 'Node.js' },
                    { id: 'typescript', label: 'TypeScript' },
                    { id: 'react-vite', label: 'React + Vite' },
                    { id: 'java', label: 'Java' },
                    { id: 'c', label: 'C' },
                    { id: 'cpp', label: 'C++' },
                    { id: 'empty', label: 'Empty' },
                  ] as const
                ).map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="project-template-btn"
                    aria-pressed={projectTemplateDraft === tpl.id}
                    onClick={() => setProjectTemplateDraft(tpl.id)}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="field-group">
              <span className="field-label">Description (optional)</span>
              <input
                type="text"
                className="field-input"
                aria-label="Project description"
                placeholder="What are you building?"
                value={projectDescDraft}
                onChange={(e) => setProjectDescDraft(e.target.value)}
              />
            </label>

            <label className="inline-check-row">
              <input
                type="checkbox"
                checked={projectInitGit}
                onChange={(e) => setProjectInitGit(e.target.checked)}
              />
              <span>Initialize Git repository (git init)</span>
            </label>

            {(projectTemplateDraft === 'typescript' ||
              projectTemplateDraft === 'react-vite' ||
              projectTemplateDraft === 'python') && (
              <label className="inline-check-row">
                <input
                  type="checkbox"
                  checked={projectRunSetup}
                  onChange={(e) => setProjectRunSetup(e.target.checked)}
                />
                <span>
                  Run setup in integrated terminal (
                  {projectTemplateDraft === 'python' ? 'python -m venv .venv' : 'npm install'})
                </span>
              </label>
            )}

            <div className="card-inline-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setNewProjectOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={creatingProject}>
                {creatingProject ? 'Creating...' : 'Create Project'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
