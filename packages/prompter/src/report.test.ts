import { describe, expect, it } from 'vitest';
import { REPORT_REPLY_MAX, reportEmail } from './report.ts';

describe('reportEmail (spec 04, section 4.6)', () => {
  const base = {
    text: 'The reply.',
    reason: 'wrong' as const,
    mode: 'explain' as const,
    version: '2.0.0',
    date: new Date('2026-12-04T10:00:00Z'),
  };

  it('goes to the feedback address with the reason, the reply, the mode, its model and the version', () => {
    const email = reportEmail(base);
    expect(email.to).toBe('feedback@storystage.org');
    expect(email.subject).toBe('StoryStage: a Prompter reply reported');
    expect(email.body.split('\n')).toEqual([
      'I’m reporting this reply from StoryStage’s Prompter.',
      'Why: It’s wrong',
      '',
      'The reply:',
      'The reply.',
      '',
      'Mode: explain',
      'Model: claude-haiku-5-5',
      'StoryStage: 2.0.0',
      'Date: 2026-12-04',
    ]);
    expect(email.copy).toBe(email.body);
  });

  it('shortens a long reply in the email, and Copy keeps the whole of it', () => {
    const long = 'word '.repeat(600).trim();
    const email = reportEmail({ ...base, text: long, version: null });
    expect(email.body).toContain('… (shortened: the whole reply is in Copy)');
    expect(email.body).not.toContain(long);
    expect(email.body.length).toBeLessThan(REPORT_REPLY_MAX + 400);
    expect(email.copy).toContain(long);
    expect(email.copy).toContain('StoryStage: development build');
  });
});
