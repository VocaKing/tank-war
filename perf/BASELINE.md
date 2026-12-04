# Baseline — origin/main 6a62776 (shipped)

Branch `perf` was recreated from `6a62776` (not the stale 7bcfc8c perf history).
Protocol: production build (`vite build`, `game-DgC3nfIY.js` = live deploy), `vite preview` on port 4180
(`/tank-war/`), Playwright + system Chrome 156 with ANGLE SwiftShader, viewport 960x540,
`?autostart=1&map=<map>&tank=sherman&q=<q>&seed=7`. Box: 8 cores, software GL, so GPU FPS is not meaningful;
rAF frame intervals are SwiftShader raster time and are NOT used as a success metric.

Tools: `perf/tools_bench.mjs` (QA bench, load milestones + renderer.info), `perf/tools_perf_load.mjs`
(bytes per resource, long tasks), `perf/tools_perf_census.mjs` (draw calls by pass/category),
`perf/tools_qa_leak.mjs` (between-match leak probe).

## Load milestones (ms since navigation, localhost, cold cache)
| map | preset | menu ready | game built | first frame | HDRI seen | env visible | draws/frame (median) | tris/frame (median) | heap MB | JS update / render CPU ms |
|---|---|---|---|---|---|---|---|---|---|---|
| village | High | 912 | 4290 | 4307 | 23151 | 26012 | 856 | 2.80 M | 263.1 | 9.5 / 7.5 |

The bench samples 5 rendered frames after "env visible". SwiftShader rAF interval median 1399 ms / p95 5715 ms (ignore).
Box load average during this run: 4.33.

## Bytes loaded (village/High, cache disabled) — 41.2 MB total
| resource | KB |
|---|---|
| models/maus-engineering.glb | 8761 |
| models/armour-expansion/jagdtiger.glb | 3898 |
| models/armour-expansion/su100.glb | 3631 |
| tex/kloofendal_48d_partly_cloudy_puresky_2k.hdr | 3540 (file 5.45 MB) |
| 2k terrain textures (leafy_grass, forest_ground_04, aerial_rocks_02, gravel_road; diff+nor) | ~8150 |
| tex/studio_1k.hdr (garage) | 979 |
| assets/rapier (physics wasm) | 811 |
| assets/main js | 494 |
| armour-expansion `shared/*` textures: each requested twice (two GLBs) | ~1.3 MB duplicated |

Seed-7 lineup: sherman at52 panther tiger r17 **jagdtiger*** m6a1 | panther sherman t34 pershing **su100*** **mauseng*** at52
(`*` = detailed GLB). `main.js` awaits every lineup GLB + Rapier before `new Game(...)`.

Main-thread long tasks (ms [start,duration]): [70,810] [900,581] [1959,2312] [4292,9068] [13387,738] [14134,3107] [17310,4324] [21634,2941].

## Draw-call census (village/High, one frame with both shadow cascades forced to redraw)
Total 1103 draws / 4.00 M tris. Pass sequence: near shadow 219, far shadow 248, scene (post buffer) 613, ~23 post quads.
| category | shadow/depth passes | scene pass |
|---|---|---|
| vegetation | 384 draws / 0.78 M | 154 / 0.87 M |
| tanks | 118 / 0.46 M | 266 / 1.04 M |
| structures | 49 / 0.28 M | 46 / 0.28 M |
| terrain | 40 / 0.19 M | – |
Without forcing, the bench median is 856 draws: the far cascade (248) is already throttled
(every 12th shadow update or >40 m camera move), the near cascade redraws when vehicles move.

Vegetation: 175 m chunks, each chunk × tree type has LOD0 + LOD1 InstancedMeshes, each with 2 material groups.
Tanks: jagdtiger 71 meshes, sherman 25, at52 20 ... (enemy tanks hidden until spotted).

## Other maps / Medium / leaks
See the comparison in AFTER.md for any additional baseline runs.
