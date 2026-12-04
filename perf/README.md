# perf branch (recreated 2026-12-04)

Worktree /workspace/tw-perf, branch `perf`, created fresh from origin/main **6a62776**
(env-lighting: treat water body colour as sRGB). The previous `perf` branch (stale, based on the
old 41d4564 / 7bcfc8c history) was renamed to `perf-stale-7bcfc8c` and is NOT merged here.

Tooling only, copied as files (no history merge):
- perf/tools_bench.mjs   <- qa branch tools_bench.mjs (load milestones, draw calls, tris, frame/update/render ms, heap)
- perf/tools_qa_leak.mjs <- qa branch tools_qa_leak.mjs (between-match leak probe)
- old perf harness tools_perf_baseline.mjs archived at /workspace/perf-harness-archive (built for the stale code)
