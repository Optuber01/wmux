import { describe, expect, it } from 'vitest';
import { getRestorableCommand } from '../../src/renderer/utils/terminal-restore';

const WINDOWS_APPDATA = process.env.APPDATA || 'C:\\Users\\%USERNAME%\\AppData\\Roaming';
const WINDOWS_USERPROFILE = process.env.USERPROFILE || 'C:\\Users\\%USERNAME%';
const WINDOWS_WORKSPACE_ROOT = `${WINDOWS_USERPROFILE}\\.pi\\agent\\sessions`;

describe('terminal restore command normalization', () => {
  it('keeps generic commands unchanged', () => {
    expect(getRestorableCommand('ping -t 127.0.0.1')).toBe('ping -t 127.0.0.1');
  });

  it('turns plain pi launches into exact per-workspace session-dir restores when a workspace is known', () => {
    expect(getRestorableCommand('pi', { workspaceId: 'ws-123', surfaceId: 'surf-123', shell: 'pwsh.exe' }))
      .toBe(`pi -c --session-dir "${WINDOWS_WORKSPACE_ROOT}\\--wmux-workspace-ws-123--"`);
    expect(getRestorableCommand('pi --model gpt-5', { workspaceId: 'ws-123', surfaceId: 'surf-123', shell: 'pwsh.exe' }))
      .toBe(`pi -c --session-dir "${WINDOWS_WORKSPACE_ROOT}\\--wmux-workspace-ws-123--" --model gpt-5`);
  });

  it('falls back to legacy per-surface session dirs when no workspace is known', () => {
    expect(getRestorableCommand('pi', { surfaceId: 'surf-123', shell: 'pwsh.exe' }))
      .toBe(`pi -c --session-dir "${WINDOWS_APPDATA}\\wmux\\tool-sessions\\pi\\surf-123"`);
  });

  it('uses unix-style per-workspace session dirs for unix shells', () => {
    expect(getRestorableCommand('pi', { workspaceId: 'ws-abc', surfaceId: 'surf-abc', shell: '/bin/bash' }))
      .toBe('pi -c --session-dir "~/.pi/agent/sessions/--wmux-workspace-ws-abc--"');
  });

  it('falls back to pi continue mode when no surface is known', () => {
    expect(getRestorableCommand('pi')).toBe('pi -c');
  });

  it('preserves explicit pi session flags', () => {
    expect(getRestorableCommand('pi -c')).toBe('pi -c');
    expect(getRestorableCommand('pi --session C:/tmp/test.jsonl')).toBe('pi --session C:/tmp/test.jsonl');
    expect(getRestorableCommand('pi --no-session')).toBe('pi --no-session');
  });

  it('rewrites legacy wmux surface session-dir restores onto workspace session dirs', () => {
    expect(
      getRestorableCommand(
        `pi -c --session-dir "${WINDOWS_APPDATA}\\wmux\\tool-sessions\\pi\\surf-123" --model gpt-5`,
        { workspaceId: 'ws-123', surfaceId: 'surf-123', shell: 'pwsh.exe' },
      ),
    ).toBe(`pi -c --session-dir "${WINDOWS_WORKSPACE_ROOT}\\--wmux-workspace-ws-123--" --model gpt-5`);
  });

  it('supports quoted executable paths', () => {
    expect(getRestorableCommand('"C:/Tools/pi.cmd" --provider codex', { workspaceId: 'ws-xyz', surfaceId: 'surf-xyz', shell: 'pwsh.exe' }))
      .toBe(`"C:/Tools/pi.cmd" -c --session-dir "${WINDOWS_WORKSPACE_ROOT}\\--wmux-workspace-ws-xyz--" --provider codex`);
  });
});
