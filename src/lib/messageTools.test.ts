import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MESSAGE_TEMPLATES,
  DEFAULT_QUICK_REPLIES,
  buildFinalMessage,
  insertTextAtCursor,
  resolveMessageTools,
} from './messageTools';
import type { AppSettings } from './types';

const settings = (patch: Partial<AppSettings> = {}): AppSettings => ({
  id: 'app',
  ownerName: '',
  timezone: 'Asia/Tehran',
  defaultSimId: null,
  signature: '',
  createdAt: '2026-12-17T10:00:00.000Z',
  lastBackupAt: null,
  ...patch,
});

describe('message tools', () => {
  it('uses built-in defaults when saved lists are missing', () => {
    const tools = resolveMessageTools(settings());
    expect(tools.templates).toEqual(DEFAULT_MESSAGE_TEMPLATES);
    expect(tools.quickReplies).toEqual(DEFAULT_QUICK_REPLIES);
    expect(tools.autoSignature).toBe(true);
    const ids = [...tools.templates, ...tools.quickReplies].map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(tools.templates.every((item) => item.title.trim() && item.text.trim())).toBe(true);
    expect(tools.quickReplies.every((item) => item.title.trim() && item.text.trim())).toBe(true);
  });

  it('keeps an explicitly emptied list and a disabled signature', () => {
    const tools = resolveMessageTools(settings({ messageTemplates: [], quickReplies: [], autoSignature: false }));
    expect(tools.templates).toEqual([]);
    expect(tools.quickReplies).toEqual([]);
    expect(tools.autoSignature).toBe(false);
  });

  it('builds the final message with one trimmed signature', () => {
    expect(buildFinalMessage('  سلام  ', 'مکدان', true)).toBe('سلام\nمکدان');
    expect(buildFinalMessage('سلام', '  ', true)).toBe('سلام');
    expect(buildFinalMessage('سلام', 'مکدان', false)).toBe('سلام');
    expect(buildFinalMessage('   ', 'مکدان', true)).toBe('');
    expect(buildFinalMessage('سلام\nمکدان', 'مکدان', true)).toBe('سلام\nمکدان');
    expect(buildFinalMessage('سلام علی', 'علی', true)).toBe('سلام علی\nعلی');
  });

  it('inserts a snippet at the cursor with safe spacing', () => {
    expect(insertTextAtCursor('سلام دنیا', 'عزیز', 4, 4)).toEqual({ text: 'سلام عزیز دنیا', caret: 9 });
    expect(insertTextAtCursor('سلام', 'دوستان', 4, 4)).toEqual({ text: 'سلام دوستان', caret: 11 });
    expect(insertTextAtCursor('سلام ', 'دنیا', 5, 5)).toEqual({ text: 'سلام دنیا', caret: 9 });
    expect(insertTextAtCursor('', 'سلام', null, null)).toEqual({ text: 'سلام', caret: 4 });
    expect(insertTextAtCursor('متن', '   ', 1, 1)).toEqual({ text: 'متن', caret: 1 });
    expect(insertTextAtCursor('abcdef', 'X', 99, 200)).toEqual({ text: 'abcdef X', caret: 8 });
  });
});
