import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsScheduleTool } from '../../../src/tools/posts/schedule.js';

interface RequestCall {
  0: string;
  1: {
    body?: Record<string, unknown>;
  };
}

const scheduledSample = {
  id: 80,
  date: '2026-12-25T09:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'xmas',
  status: 'future',
  type: 'post',
  link: 'https://example.com/?p=80',
  title: { rendered: 'Holiday Post' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Ho ho ho</p>', protected: false },
  author: 1,
  featured_media: 0,
  categories: [],
  tags: [],
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

describe('wp_posts_schedule', () => {
  it('sets status=future with provided date', async () => {
    const client = mockClient(scheduledSample);
    const result = await postsScheduleTool(client).handler({
      id: 80,
      date: '2026-12-25T09:00:00Z',
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toMatchObject({ status: 'future', date: '2026-12-25T09:00:00Z' });
  });

  it('rejects date in the past', async () => {
    const client = mockClient(scheduledSample);
    const result = await postsScheduleTool(client).handler({
      id: 80,
      date: '2020-01-01T00:00:00Z',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('requires publish tier', async () => {
    const client = mockClient(scheduledSample);
    await postsScheduleTool(client).handler({ id: 80, date: '2030-01-01T00:00:00Z' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('publish');
  });
});
