import { describe, expect, it, vi } from 'vitest';
import { REPORT_REPLY_COPY, reportAssistantReply, reportReplyToast } from './feedback';

describe('reportAssistantReply', () => {
  it('sends the reason the person typed', async () => {
    const report = vi.fn(async () => ({ ok: true }));
    expect(await reportAssistantReply('m1', { prompt: async () => '  rude  ', report })).toBe('sent');
    expect(report).toHaveBeenCalledWith('m1', 'rude');
  });

  it('sends nothing when the dialog is cancelled', async () => {
    const report = vi.fn();
    expect(await reportAssistantReply('m1', { prompt: async () => null, report })).toBe('cancelled');
    expect(report).not.toHaveBeenCalled();
  });

  it('tells an old server apart from a failure', async () => {
    const fail = (status: number) => async () => {
      throw Object.assign(new Error('x'), { status });
    };
    expect(await reportAssistantReply('m1', { prompt: async () => '', report: fail(404) })).toBe('old-server');
    expect(await reportAssistantReply('m1', { prompt: async () => '', report: fail(500) })).toBe('failed');
  });

  it('maps each outcome to its toast', () => {
    expect(reportReplyToast('cancelled')).toBeNull();
    expect(reportReplyToast('sent')).toEqual({ ok: true, text: REPORT_REPLY_COPY.sent });
    expect(reportReplyToast('old-server')?.ok).toBe(false);
  });
});
