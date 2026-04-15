import { describe, expect, it } from 'vitest';
import { getRestorableCommand } from '../../src/renderer/utils/terminal-restore';

const WINDOWS_APPDATA = process.env.APPDATA || 'C:\\Users\\%USERNAME%\\AppData\\Roaming';

describe('terminal restore command normalization', () => {
  it('keeps generic commands unchanged', () => {
    expect(getRestorableCommand('ping -t 127.0.0.1')).toBe('ping -t 127.0.0.1');
  });

  it('turns plain pi launches into exact per-surface session-dir restores when a surface is known', () => {
    expect(getRestorableCommand('pi', { surfaceId: 'surf-123', shell: 'pwsh.exe' }))
      .toBe(`pi -c --session-dir "${WINDOWS_APPDATA}\\wmux\\tool-sessions\\pi\\surf-123"`);
    expect(getRestorableCommand('pi --model gpt-5', { surfaceId: 'surf-123', shell: 'pwsh.exe' }))
      .toBe(`pi -c --session-dir "${WINDOWS_APPDATA}\\wmux\\tool-sessions\\pi\\surf-123" --model gpt-5`);
  });

  it('uses unix-style per-surface session dirs for unix shells', () => {
    expect(getRestorableCommand('pi', { surfaceId: 'surf-abc', shell: '/bin/bash' }))
      .toBe('pi -c --session-dir "~/.wmux/tool-sessions/pi/surf-abc"');
  });

  it('falls back to pi continue mode when no surface is known', () => {
    expect(getRestorableCommand('pi')).toBe('pi -c');
  });

  it('preserves explicit pi session flags', () => {
    expect(getRestorableCommand('pi -c')).toBe('pi -c');
    expect(getRestorableCommand('pi --session C:/tmp/test.jsonl')).toBe('pi --session C:/tmp/test.jsonl');
    expect(getRestorableCommand('pi --no-session')).toBe('pi --no-session');
  });

  it('supports quoted executable paths', () => {
    expect(getRestorableCommand('"C:/Tools/pi.cmd" --provider codex', { surfaceId: 'surf-xyz', shell: 'pwsh.exe' }))
      .toBe(`"C:/Tools/pi.cmd" -c --session-dir "${WINDOWS_APPDATA}\\wmux\\tool-sessions\\pi\\surf-xyz" --provider codex`);
  });
});
