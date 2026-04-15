const PI_RESUME_BLOCKING_FLAGS = [
  '-c',
  '-r',
  '--resume',
  '--session',
  '--session-dir',
  '--fork',
  '--no-session',
];

interface RestoreCommandOptions {
  surfaceId?: string;
  workspaceId?: string;
  shell?: string;
}

function hasAnyFlag(command: string, flags: string[]): boolean {
  const lower = ` ${command.toLowerCase()} `;
  return flags.some((flag) => lower.includes(` ${flag.toLowerCase()} `));
}

function extractLeadingExecutable(command: string): { executable: string; remainder: string } | null {
  const trimmed = command.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('"')) {
    const endQuote = trimmed.indexOf('"', 1);
    if (endQuote === -1) return { executable: trimmed, remainder: '' };
    return {
      executable: trimmed.slice(0, endQuote + 1),
      remainder: trimmed.slice(endQuote + 1),
    };
  }

  const firstSpace = trimmed.search(/\s/);
  if (firstSpace === -1) {
    return { executable: trimmed, remainder: '' };
  }

  return {
    executable: trimmed.slice(0, firstSpace),
    remainder: trimmed.slice(firstSpace),
  };
}

function normalizeExecutableName(executable: string): string {
  return executable
    .trim()
    .replace(/^"|"$/g, '')
    .split(/[\\/]/)
    .pop()
    ?.toLowerCase() || '';
}

function isUnixShell(shell?: string): boolean {
  const lower = shell?.toLowerCase() || '';
  return lower.includes('bash')
    || lower.includes('zsh')
    || lower.includes('wsl')
    || lower.includes('/bin/')
    || lower.endsWith('/sh')
    || lower.endsWith(' sh')
    || lower === 'sh';
}

function getPiSessionRoot(shell?: string): string {
  if (isUnixShell(shell)) return '~/.pi/agent/sessions';
  const userProfile = process.env.USERPROFILE || 'C:\\Users\\%USERNAME%';
  return `${userProfile}\\.pi\\agent\\sessions`;
}

function getPiWorkspaceSessionDir(workspaceId?: string, shell?: string): string | undefined {
  if (!workspaceId) return undefined;
  const root = getPiSessionRoot(shell);
  return `${root}${isUnixShell(shell) ? '/' : '\\'}--wmux-workspace-${workspaceId}--`;
}

function getPiLegacySurfaceSessionDir(surfaceId?: string, shell?: string): string | undefined {
  if (!surfaceId) return undefined;
  if (isUnixShell(shell)) return `~/.wmux/tool-sessions/pi/${surfaceId}`;
  const appData = process.env.APPDATA || 'C:\\Users\\%USERNAME%\\AppData\\Roaming';
  return `${appData}\\wmux\\tool-sessions\\pi\\${surfaceId}`;
}

function escapeForRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function rewriteLegacyPiSessionDir(command: string, options: RestoreCommandOptions): string {
  const workspaceSessionDir = getPiWorkspaceSessionDir(options.workspaceId, options.shell);
  const legacySurfaceSessionDir = getPiLegacySurfaceSessionDir(options.surfaceId, options.shell);
  if (!workspaceSessionDir || !legacySurfaceSessionDir || workspaceSessionDir === legacySurfaceSessionDir) {
    return command;
  }

  const quotedPattern = new RegExp(`(--session-dir\\s+)"${escapeForRegex(legacySurfaceSessionDir)}"`, 'i');
  if (quotedPattern.test(command)) {
    return command.replace(quotedPattern, `$1"${workspaceSessionDir}"`);
  }

  const barePattern = new RegExp(`(--session-dir\\s+)${escapeForRegex(legacySurfaceSessionDir)}(?=\\s|$)`, 'i');
  if (barePattern.test(command)) {
    return command.replace(barePattern, `$1"${workspaceSessionDir}"`);
  }

  return command;
}

export function getRestorableCommand(command?: string, options: RestoreCommandOptions = {}): string | undefined {
  const trimmed = command?.trim();
  if (!trimmed) return undefined;

  const parsed = extractLeadingExecutable(trimmed);
  if (!parsed) return undefined;

  const executable = normalizeExecutableName(parsed.executable);
  if (executable !== 'pi' && executable !== 'pi.cmd' && executable !== 'pi.exe') {
    return trimmed;
  }

  const normalized = rewriteLegacyPiSessionDir(trimmed, options);

  // Resume-aware adapters can opt commands back into their persisted sessions
  // while the default behavior remains generic: rerun the same typed command.
  if (!hasAnyFlag(normalized, PI_RESUME_BLOCKING_FLAGS)) {
    const sessionDir = getPiWorkspaceSessionDir(options.workspaceId, options.shell)
      ?? getPiLegacySurfaceSessionDir(options.surfaceId, options.shell);
    if (sessionDir) {
      return `${parsed.executable} -c --session-dir "${sessionDir}"${parsed.remainder}`.trim();
    }
    return `${parsed.executable} -c${parsed.remainder}`.trim();
  }

  return normalized;
}
