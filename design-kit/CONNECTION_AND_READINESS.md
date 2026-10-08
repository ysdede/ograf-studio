# Connected workspace and readiness diagnostics

`diagnoseConnectedWorkspace` is a bounded, read-only helper for a design-kit process that already
has the current source identity and generated `source-lock.json`. It consumes those existing
objects instead of maintaining another source hashing or contract implementation.

It reports three separate facts:

- **Source contract match:** current `studioVersion` and `sourceDigest` equal the generated lock.
  A stale version or digest throws `stale-source-lock` before contacting the server.
- **Endpoint workspace identity:** the only accepted endpoint is loopback `/mcp`. Its paired
  `/health` response must name `workspaceRoot`, and both that path and the caller's expected root
  must resolve on the local machine to the same real path. Unknown or different roots fail closed.
- **Connection and editor readiness:** successful capability retrieval establishes MCP transport
  connectivity. `editor.connected`, `editor.responsive`, and `editor.certificationReady` are copied
  independently from the existing `ograf_get_capabilities` response. A reachable server can
  therefore report an unresponsive or uncertifiable editor without being mislabeled disconnected.

The current `/health` route exposes `{ ok, editorConnected, workspaceRoot }`; capability responses
expose the `editor` health object with the three editor readiness booleans. The endpoint does not
publish its own Studio source version or digest, so this helper does not claim to verify the running
server's code revision. It validates the calling kit's lock and the actual workspace root served by
the endpoint. A later protocol change could publish source identity if server-code parity is needed.

## Root selection

The reusable diagnostic accepts an explicit `expectedWorkspaceRoot`, but the CLI wrapper binds it to
the actual `kit.repo`. The CLI does not support matching arbitrary external roots or copying any
skill, contract, package, or configuration. An unresolvable or different endpoint root fails closed.
Path casing follows the current host by default (case-insensitive on Windows, case-sensitive on
POSIX). Tests and callers that need deterministic behavior can pass `pathPlatform` explicitly.
Endpoint credentials, query parameters, and fragments are rejected. The default `/health` fetch
aborts after five seconds; SDK capability reads should also use the caller's normal bounded request
timeout.

## CLI integration in `scripts/design-kit/cli.ts`

`diagnose [--url <loopback/mcp>] [--require transport|editor|certification]` runs a read-only
preflight. Its default threshold is `transport`; the command prints source, workspace, transport,
editor, and required-threshold state as JSON. It exits nonzero if the selected threshold is not met.
The transport threshold requires successful identity checks and a working MCP capabilities request.
The editor threshold additionally requires `editor.connected && editor.responsive`; certification
requires `editor.certificationReady`.

`apply <design.json> [--url <loopback/mcp>]` calls `verifiedConnection` before `buildPackage`, so
workspace/lock mismatches fail before session creation. Its summary includes the readiness report.
`validate` keeps the isolated in-memory connection and existing cleanup behavior. `snapshot`,
`check-lock`, `init-workspace`, and `migrate-v1` retain their existing behavior.

`verifiedConnection` calls the existing `sourceIdentity()`, reads the generated source lock, checks
the paired `/health` route and real workspace root, then lazily opens MCP and calls
`ograf_get_capabilities` with `sections: ['editor']`. The SDK connection handshake and capability request each have a 5-second timeout and
5-second total timeout, using the shared kit connection/result parser. If the capability preflight fails after connect, it closes the client
before returning the error. It does not claim that the endpoint's running source digest matches the
local checkout because the current server schema does not expose that identity.

Run from the current repository root. The dedicated design-kit config is required because the
root Vitest configuration only selects application/package tests:

```powershell
node node_modules/vitest/vitest.mjs run --config scripts/design-kit/vitest.config.ts scripts/design-kit/diagnostics.test.ts scripts/design-kit/live-connection.test.ts
```

The tests cover lock staleness, wrong workspace, endpoint restrictions, unknown roots,
case-sensitive path comparison, contradictory readiness, connection ordering/cleanup, threshold
behavior, and connected-but-unready editor state.

Because the current source identity includes scripts/design-kit/, integrating these files changes the source digest. Regenerate the existing source lock and review the generated contract after integration; this helper does not perform that write.
