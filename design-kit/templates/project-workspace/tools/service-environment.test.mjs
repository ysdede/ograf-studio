import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { serviceEnvironment } from './project-workflow.mjs';

test(
  'Windows startup captures a native Node script with MCP-style PATHEXT omission',
  { skip: process.platform !== 'win32' },
  async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-service-env-'));
    try {
      const script = path.join(directory, 'probe.mjs');
      await fs.writeFile(script, "console.log('native startup captured');\n");
      const inherited = { ...process.env };
      delete inherited.PATHEXT;
      const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
      const command = `$output = & ${quote(process.execPath)} ${quote(script)}; if ($LASTEXITCODE -ne 0) { exit 1 }; Write-Output $output`;
      const result = spawnSync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', command],
        { env: serviceEnvironment(inherited), encoding: 'utf8' },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /native startup captured/);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
