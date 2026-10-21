import { describe, expect, it, vi } from 'vitest';
import type { CoordinatedPreviewRuntime } from './coordinatedPreviewRuntime';
import { runCoordinatedPreviewCommand } from './coordinatedPreviewCommands';

function fixture() {
  const customAction = vi.fn().mockResolvedValue({ statusCode: 200 });
  return {
    customAction,
    runtime: { graphic: { customAction } } as unknown as CoordinatedPreviewRuntime,
  };
}

describe('coordinated operator command dispatch', () => {
  it('routes the MCP and preview template action to exactly the named lane', async () => {
    const f = fixture();
    await runCoordinatedPreviewCommand(f.runtime, {
      type: 'template-action',
      slotId: 'main',
      actionId: 'show-ad',
      data: { mode: 'advertising' },
    });
    expect(f.customAction).toHaveBeenCalledExactlyOnceWith({
      id: 'template.action',
      payload: { slotId: 'main', actionId: 'show-ad', data: { mode: 'advertising' } },
    });
  });
  it('omits optional data to retain the runtime lane data', async () => {
    const f = fixture();
    await runCoordinatedPreviewCommand(f.runtime, {
      type: 'template-action',
      slotId: 'main',
      actionId: 'return-to-program',
    });
    expect(f.customAction).toHaveBeenCalledExactlyOnceWith({
      id: 'template.action',
      payload: { slotId: 'main', actionId: 'return-to-program' },
    });
  });
  it('surfaces an inactive-lane rejection without issuing an additional Take', async () => {
    const f = fixture();
    f.customAction.mockResolvedValue({
      statusCode: 409,
      statusMessage: 'Take the template first.',
    });
    await expect(
      runCoordinatedPreviewCommand(f.runtime, {
        type: 'template-action',
        slotId: 'main',
        actionId: 'show-ad',
      }),
    ).rejects.toThrow('Take the template first.');
    expect(f.customAction).toHaveBeenCalledTimes(1);
  });
});
