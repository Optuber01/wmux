import { describe, expect, it } from 'vitest';
import { getRestorableCommand } from '../../src/renderer/utils/terminal-restore';

describe('terminal restore command normalization', () => {
  it('keeps generic commands unchanged', () => {
    expect(getRestorableCommand('ping -t 127.0.0.1')).toBe('ping -t 127.0.0.1');
  });

  it('turns plain pi launches into continue mode', () => {
    expect(getRestorableCommand('pi')).toBe('pi -c');
    expect(getRestorableCommand('pi --model gpt-5')).toBe('pi -c --model gpt-5');
  });

  it('preserves explicit pi session flags', () => {
    expect(getRestorableCommand('pi -c')).toBe('pi -c');
    expect(getRestorableCommand('pi --session C:/tmp/test.jsonl')).toBe('pi --session C:/tmp/test.jsonl');
    expect(getRestorableCommand('pi --no-session')).toBe('pi --no-session');
  });

  it('supports quoted executable paths', () => {
    expect(getRestorableCommand('"C:/Tools/pi.cmd" --provider codex')).toBe('"C:/Tools/pi.cmd" -c --provider codex');
  });
});
