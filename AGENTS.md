# CollabDraw repository instructions

1. Identify the requested phase in the [roadmap](docs/ROADMAP.md) and implement only that phase and the requested work within it. Avoid unrelated refactoring.
2. Read [progress](docs/PROGRESS.md) and the relevant project documentation before implementation. Consult the [PRD](docs/PRD.md) for product behavior, [architecture](docs/ARCHITECTURE.md) for system boundaries, and [database design](docs/DATABASE.md) for persistence. Inspect existing code, tests, and configuration before changing them.
3. Preserve working functionality. Use strict TypeScript, follow established patterns, and avoid unnecessary dependencies. Never hardcode secrets. Validate untrusted input at transport and storage boundaries and enforce permissions server-side.
4. Include appropriate tests for changed behavior and regressions. Run the repository's lint, type checking, tests, and build commands. Fix discovered regressions and rerun affected checks. Report actual commands and outcomes, including failures and checks that could not run. Never claim an unexecuted test passed.
5. Update [progress](docs/PROGRESS.md) for every coding task. Record consequential architectural decisions in the [architecture decision log](docs/ARCHITECTURE.md#decision-log), including rationale and consequences.

## Repository skills

Load the relevant skill when its activation conditions match the task.

| Skill | Use |
| --- | --- |
| [canvas-engine](.agents/skills/canvas-engine/SKILL.md) | Canvas coordinates, rendering, tools, and gestures |
| [realtime-collaboration](.agents/skills/realtime-collaboration/SKILL.md) | Yjs, WebSockets, presence, offline replay, and fan-out |
| [database-design](.agents/skills/database-design/SKILL.md) | Prisma, PostgreSQL, migrations, persistence, and retention |
| [frontend-design](.agents/skills/frontend-design/SKILL.md) | Interface design, accessibility, and frontend state |
| [quality-assurance](.agents/skills/quality-assurance/SKILL.md) | Regression coverage, integration tests, and release verification |
| [performance-review](.agents/skills/performance-review/SKILL.md) | Profiling, load tests, bottlenecks, and performance budgets |

<!-- banger-ui:v2 -->
For UI work or when asked to use Banger, read .agents/skills/banger-ui/SKILL.md and follow its instructions. Resolve kit resources relative to that file. Respect project rules.
<!-- /banger-ui -->
