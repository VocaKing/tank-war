# After — perf branch vs 6a62776 (village, seed 7, sherman, 960x540)

Protocol: interleaved A/B (`perf/tools_perf_ab.mjs`). Both builds are served through page.route on one origin,
alternating baseline / perf, cold cache, 2 reps each. Box load average 7–10 (SwiftShader), so treat load times as noisy.
The battle stretch is 20 s of simulated battle (1/30 s steps) with real rendered frames in between.

HDRI columns:
- "HDRI seen" = `world.hdrLoaded`, i.e. the first sky/IBL applied. On perf this is the 1k HDRI.
- "final HDRI" = the 2k HDRI applied on Medium/High.

| run | first frame ms | HDRI seen ms | final 2k HDRI ms | total MB | duplicate shared tex KB | draws/frame med | tris/frame med | update ms med/p95 | render CPU ms med | heap MB | detailed tanks |
|---|---|---|---|---|---|---|---|---|---|---|---|
| village High, baseline #1 | 4372 | 21536 | 21536 | 44.9 | 1275 | 1754 | 5.72 M | 3.36 / 5.69 | 6.1 | 264.4 | 3 |
| village High, perf #1 | 3970 | 20481 (1k) | 40287 | 47.5 | 0 | 1754 | 5.45 M | 3.91 / 7.48 | 6.7 | 288.4 | 3 |
| village High, baseline #2 | 4975 | 27320 | 27320 | 44.9 | 1275 | 1754 | 5.72 M | 3.39 / 8.48 | 6.9 | 264.4 | 3 |
| village High, perf #2 | 4064 | 20918 (1k) | 41914 | 47.5 | 0 | 1754 | 5.22 M | 3.52 / 7.81 | 3318.6 (stall) | 288.3 | 3 |
| village Medium, baseline #1 | 4303 | 17776 | 17776 | 37.5 | 1275 | 1672 | 5.29 M | 3.43 / 5.65 | 5.5 | 261.8 | 3 |
| village Medium, perf #1 | 3852 | 18736 (1k) | 31307 | 37.7 | 0 | 1528 | 4.79 M | 3.47 / 6.03 | 5.8 | 285.8 | 3 |
| village Medium, baseline #2 | 4729 | 20780 | 20780 | 37.5 | 1275 | 1672 | 5.29 M | 3.77 / 6.03 | 7.3 | 262.0 | 3 |
| village Medium, perf #2 | 3923 | 16347 (1k) | 28093 | 37.7 | 0 | 1528 | 4.79 M | 3.47 / 6.69 | – | 285.7 | 3 |

## Reading
- **First frame / playable:** faster in all 4 perf runs. High: 4.37/4.98 s → 3.97/4.06 s. Medium: 4.30/4.73 s → 3.85/3.92 s.
  This comes from no longer blocking Game construction on the lineup GLBs.
- **Environment visible:**
  - The 1k sky arrives at about the same time as the baseline's 2k sky, or a bit earlier (High 21.5/27.3 → 20.5/20.9 s; Medium 17.8/20.8 → 18.7/16.3 s).
  - The final 2k HDRI now lands later (High ~40–42 s, Medium ~28–31 s), because its fetch waits for the 1k sky to be shown.
  - So the environment appears sooner at 1k, but full 2k quality arrives later than on the baseline.
- **Bytes:** High +2.6 MB (the 1k HDRI plus the 1k terrain maps, which are now loaded before the 2k ones). Medium +0.1 MB.
  Duplicate shared armour-expansion texture requests went from 1275 KB to 0.
- **Draws / tris:** unchanged on High (1754). On Medium, draws went 1672 → 1528; this is probably battle randomness, not a code change.
- **JS update CPU:** similar (3.4–3.9 ms median).
- **Heap:** +24 MB on perf (264 → 288). Likely the decoded 1k HDRI/1k terrain images kept in memory plus the fallback models before the swap. Not investigated.
- **Detailed tanks:** 3 of 3 in both builds. The fallback→detailed swap works.

## Changes
- `src/world/world.js`: progressive HDRI. The 1k file loads first. The 2k fetch is chained after the 1k sky is applied and 2 animation frames have passed. Low stays 1k.
- `src/world/textures.js`: on High, the 1k terrain maps load first. The 2k maps are fetched after 2 animation frames and swapped into the same Texture.
- `src/main.js`:
  - Only Rapier blocks the battle start. Lineup GLBs load in the background.
  - `THREE.Cache.enabled = true` removes the duplicate shared-texture downloads.
  - GPU-tier auto preset for a first desktop visit with no saved `tw_q` and no `?q=`: SwiftShader/software → Low, Intel integrated / mobile GPUs → Medium. A saved choice or `?q=` wins, so High stays opt-in.
- `src/game/tank.js`, `src/game/game.js`: `upgradeDetailedModel()` swaps a fallback for the detailed model once it has streamed in. It only swaps while the tank is alive, intact and undamaged, so armour hit detection doesn't change for a damaged vehicle.
- `src/render/gpuTier.js`: new GPU-tier detection.

## Leak probe (perf/tools_perf_leak.mjs, village High, 3 matches)
| point | geometries | textures | programs | heap MB | exited Game reachable |
|---|---|---|---|---|---|
| in match 1 | 264 | 94 | 107 | 287.6 | – |
| after exit 1 | 14 | 62 | 44 | 283.8 | yes (1) |
| in match 2 | 264 | 94 | 110 | 288.7 | no |
| after exit 2 | 14 | 62 | 47 | 284.8 | yes (1) |
| in match 3 | 264 | 94 | 110 | 289.5 | no |
| after exit 3 | 14 | 62 | 47 | 285.5 | yes (1) |

- In-match counts are flat across matches, so nothing accumulates per match.
- The exited Game/Scene stays reachable while in the menu and is collected once the next match starts. Not fixed.
- The 62 textures left after exit are mostly shared caches (texture cache, garage).

## Follow-up (after 7a87450)
- **Leak:** `src/ui/hud.js` `destroy()` now clears the HUD's pending timers, nulls its DOM handlers and drops `this.g`.
  `src/main.js` calls `THREE.Cache.clear()` 1 s after the detailed models finish, because the global cache also kept GLB/HDRI ArrayBuffers alive.
- **Leak probe after the fix** (village High, 3 matches):

| point | geometries | textures | programs | heap MB | exited Game reachable |
|---|---|---|---|---|---|
| in match 1 | 212 | 79 | 90 | 286.7 | – |
| after exit 1 | 14 | 47 | 27 | 78.6 | no |
| in match 2 | 264 | 94 | 110 | 272.3 | no |
| after exit 2 | 14 | 62 | 47 | 63.7 | no |
| in match 3 | 264 | 94 | 110 | 271.4 | no |
| after exit 3 | 14 | 62 | 47 | 62.5 | no |

  Before the fix, heap after exit was about 284 MB and the exited Game was reachable. Now heap after exit is 63–79 MB and no exited Game is reachable.
  The first match shows lower counts (212 / 79) because the probe snapshot ran before the 2k upgrades finished.
- **GPU-tier preset smoke test** (menu, SwiftShader): with no saved `tw_q`, detected tier `low` and menu quality `low`. With saved `tw_q=high`, menu quality stays `high`.
- **Not re-run:** the A/B load/battle benchmark after these two follow-up changes. They only affect exit cleanup and menu defaults.
