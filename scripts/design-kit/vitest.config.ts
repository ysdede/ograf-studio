import { defineConfig } from 'vitest/config';
import base from '../../vitest.config.ts';

export default defineConfig({
  resolve: base.resolve,
  test: { include: ['scripts/design-kit/*.test.ts'], environment: 'node' },
});
