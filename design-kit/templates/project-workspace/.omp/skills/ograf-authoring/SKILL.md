---
name: ograf-authoring
description: Author editable OGraf graphics with canonical source contracts and native Studio tools.
---

# ograf-authoring (project router)

This file is a router, not the skill. Resolve the canonical skill through this projects root's
binding instead of a guessed path:

```text
node tools/ograf.mjs info
```

That prints the physical path of the bound Studio checkout's `skills/ograf-authoring/SKILL.md`;
`.ograf/agent-context.md` records the same bindings. Read that file before acting — it is the
current source-locked skill for this project. Never rely on a stored absolute path, and never
resolve the path by assuming the Studio directory name: the binding is authoritative and a
sibling `../ograf-studio` is only a default.
