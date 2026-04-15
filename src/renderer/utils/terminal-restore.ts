const PI_RESUME_BLOCKING_FLAGS = [
  '-c',
  '-r',
  '--resume',
  '--session',
  '--fork',
  '--no-session',
];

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

export function getRestorableCommand(command?: string): string | undefined {
  const trimmed = command?.trim();
  if (!trimmed) return undefined;

  const parsed = extractLeadingExecutable(trimmed);
  if (!parsed) return undefined;

  const executable = normalizeExecutableName(parsed.executable);

  // Resume-aware adapters can opt commands back into their persisted sessions
  // while the default behavior remains generic: rerun the same typed command.
  if ((executable === 'pi' || executable === 'pi.cmd' || executable === 'pi.exe') && !hasAnyFlag(trimmed, PI_RESUME_BLOCKING_FLAGS)) {
    return `${parsed.executable} -c${parsed.remainder}`.trim();
  }

  return trimmed;
}
