import { describe, expect, it } from 'vitest';
import * as projection from './inAppPromptProjection';

describe('recovered in-app source projection', () => {
  it('keeps guidance and web links while removing unreadable local reference URLs', () => {
    const project = (projection as any).projectInAppSource;
    expect(project).toBeTypeOf('function');
    expect(
      project('Read [paths](./references/path-editing.md) and [EBU](https://www.ebu.ch/).'),
    ).toBe('Read paths and [EBU](https://www.ebu.ch/).');
  });
  it('preserves blank lines and local-looking literal data inside fenced code', () => {
    const project = (projection as any).projectInAppSource;
    expect(project).toBeTypeOf('function');
    const code = '```json\n{\n  "first": 1,\n\n  "caption": "[keep](./asset.md)"\n}\n```';
    expect(project(code)).toBe(code);
  });
});
