import { describe, expect, it, vi } from 'vitest';
import { deleteRejectedBuiltSession } from './submission-cleanup';

describe('rejected apply build-session cleanup', () => {
  it('deletes only the fresh build session and records success', async () => {
    const remove = vi.fn(async (_id: string) => ({ deleted: true }));
    const outcome = await deleteRejectedBuiltSession('design-kit-fresh-123', remove);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith('design-kit-fresh-123');
    expect(outcome).toEqual({ sessionId: 'design-kit-fresh-123', status: 'deleted' });
  });

  it('preserves deletion failure details so the CLI can fail explicitly', async () => {
    const remove = vi.fn(async (_id: string) => {
      throw new Error('delete denied');
    });
    const outcome = await deleteRejectedBuiltSession('design-kit-fresh-456', remove);
    expect(remove).toHaveBeenCalledWith('design-kit-fresh-456');
    expect(outcome).toEqual({
      sessionId: 'design-kit-fresh-456',
      status: 'failed',
      error: 'delete denied',
    });
  });
});
