# Walking and first-use performance

## Phase 11 follow-up: rapid camera turns from the portfolio chair

The same-position comparison isolates the seated slowdown rather than treating an entire room as expensive. In the 390 × 844 portrait phone workload, the seated eye uses a 111.4° vertical field of view to fit the curved monitor; standing uses 64.1°. Standing at the same X/Z and sweeping the camera submitted about 40,000 triangles per frame (20.8 FPS), compared with 78,000 seated (13.4 FPS). Holding the standing eye closer to seated height still submitted only about 42,500. Disabling the seated monitor projection and hiding the live portfolio raised 13.4 FPS to 14.7; bypassing only the waterfront reached 21.4. These ablations point to the combination of the wide view, repeated landscape captures and foreground geometry rather than a keyboard event loop or the embedded site alone.

The low-tier chair now switches to a fixed off-axis capture of the lounge window during rapid turns. All glass rays from the swivel circle map to the same image, even when reversing. In Safe Mode the 768 × 256 target refreshes at 2 Hz during the sweep; Low uses 1024 × 320 at 4 Hz. After the first complete capture, refresh the two halves on consecutive frames to spread the geometry cost. A 350 ms quiet interval restores the original sharp cropped path. The room, camera, inputs and live portfolio remain at input rate. Temporary wider-frustum visibility changes and render state are restored on errors; the target is released on standing, leaving Low/Safe Mode, context loss, and B1 entry.

The exact-centre desk index subset remains for small head turns. A second conservative subset covers the entire chair swivel circle, pruning only faces known to be back-facing or hidden behind the desktop/monitor throughout the circle. The two nearby hammock cats use the existing reduced-detail index buffer during fast Safe Mode swipes, restoring normal gaze detail after 180 ms of quiet or immediately on petting or pickup. No walking or desktop graphics settings are reduced.

Comparison with `b683ea6` using Chromium 158, SwiftShader, 4× CPU throttling, a fixed 336 × 728 drawing buffer, fixed weather, the live portfolio replay and three ±0.85 rad turns per 48-frame trace. Two runs per revision, 16 warmup frames each:

| Portrait seated rapid pan | Before | After |
| --- | ---: | ---: |
| Pooled FPS | 14.3 | 19.4 |
| Mean CPU submission (ms) | 8.43 | 6.35 |
| Mean submitted triangles/frame | 77,299 | 45,980 |
| Waterfront renders/48 frames | 30 | 6 |
| Frames taking ≥50 ms (96 total) | 74 | 39 |

These are software-renderer timings, not predictions for a real LG K51. The lower-rate, temporarily softer panorama and cat detail are deliberate Safe Mode tradeoffs during fast motion; detail returns at rest. Full-window initialization can still produce a brief expensive frame. The existing monitor DOM and physical keyboard remain unchanged.

The deterministic mobile rendering guard runs portrait and landscape rapid turns after the existing room and garage route, requires all 48 live room draws, limits outdoor captures to 10 per 48 frames, and checks that repeated portrait swipes do not accumulate textures. Geometry tests compare visible desk intersections through a swivel and verify the alternate buffers dispose. Window tests cover the full lounge opening, portrait/landscape, Low/Safe Mode, new batches, errors and cleanup.

## Phase 10 follow-up on repeat visits and seated CPU time

The apartment looks up two independently versioned IndexedDB entries in parallel with surface loading. On a new database the creator skips the empty read. The cat lookup gets 80 ms once setup yields. The separate 80 ms character deadline starts when the room is ready for its companion, so a busy main thread cannot spend that budget building cats and furniture. A complete `characters` entry restores the seated companion and the player's reflected head, including both detail levels, expression targets, skin weights and blink data. This skips creating the character worker on a hit. It costs another 2,110,316 bytes of typed arrays plus metadata. Direct B1 starts skip this lookup.

A slow character lookup never holds the first view. The existing local builders still win if a character comes into view first. Only an untouched pair of worker messages can replace the entry. A blocked database, quota error or damaged entry leaves the live session usable. The reload profiler reports `characters` alongside `cats.hit`.

In a production preview with Chromium 158, SwiftShader and a 390 × 844 Safe Mode viewport, the first visit launched one character worker and wrote two records. The three warm visits launched zero character workers and wrote zero records. The controls appeared after 2,961 ms cold and 2,188 to 2,330 ms warm. The comparison includes browser warm-up and both caches. Simulated stale records, a missing hair mesh, a quota failure, a stalled lookup and denied storage all reached the controls.

The seated player now keeps the leg solution while swiveling and skips the walking arm rotations when the seated pose fully replaces them. Standing, other seats and pickups still update the affected joints. The stress sample below measures the rendering changes before this additional pose optimization.

## Phase 11 desk and garage stress test

The slowest view was a close turn beside the RAV4 in B1. A turn at the desk also cost more than looking straight ahead. Hiding the mounted website during the same turn helped in portrait, so the live screen contributes to that cost. Hiding it leaves its JavaScript running. This comparison cannot isolate every cost of the embedded page.

Compared with Phase 10 (`1401bed`) on the same Chromium 158 and SwiftShader installation. CPU throttling was 4×. Safe Mode used a 390 × 844 touch viewport and its landscape rotation, with 336 × 728 and 728 × 336 drawing buffers. The portfolio was a local replay of the deployed HTML, scripts, fonts and images in the real cross-origin frame. Weather was fixed. Each view had 12 warm-up frames and 48 measured frames per run. FPS divides total measured frames by total elapsed time over two runs per revision. Triangles are mean submissions per frame across all passes.

| View | Phase 10 FPS | Phase 11 FPS | Phase 10 triangles | Phase 11 triangles |
| --- | ---: | ---: | ---: | ---: |
| Portrait desk | 21.9 | 25.7 | 34,593 | 16,652 |
| Portrait desk turn | 14.5 | 16.9 | 78,278 | 40,905 |
| Portrait desk turn, monitor hidden | 17.7 | 19.7 | 77,826 | 40,453 |
| Portrait bay | 9.5 | 9.3 | 313,770 | 305,458 |
| Portrait bay turn | 8.9 | 10.2 | 288,590 | 275,906 |
| Portrait close side turn | 3.9 | 5.9 | 362,997 | 272,435 |
| Landscape desk | 16.6 | 23.2 | 94,832 | 32,848 |
| Landscape desk turn | 17.1 | 21.7 | 98,217 | 38,877 |
| Landscape desk turn, monitor hidden | 16.9 | 23.3 | 95,430 | 36,088 |
| Landscape bay | 9.1 | 9.1 | 336,488 | 328,176 |
| Landscape bay turn | 9.3 | 8.9 | 336,488 | 328,176 |
| Landscape close side turn | 3.2 | 4.5 | 518,964 | 507,398 |

The harness advances the simulation by 1/30 second per browser frame to keep input and resolution comparable. The timings include browser scheduling and graphics stalls. They exclude initial loading. These results describe this software renderer only. They cannot predict FPS on a K51 or iPhone. Small differences at the bay are within run-to-run variation.

- At the exact seated eye, mobile Safe Mode uses a shorter desk index buffer. Standing, another viewpoint or a shadow pass restores the full geometry. Out-of-frame clothing is culled after posing. Nearby cats use lighter fur at the edge of vision and regain detail when viewed directly.
- The monitor retains its 1440 × 600 document and input mapping. A shorter CSS mask follows the curved bezel. The distant waterfront refreshes at 4 Hz while seated, with immediate updates for changes in coverage or parallax. The foreground and controls still update every active frame.
- In B1, Safe Mode reuses the panel picker's bounds to skip unseen sections of closed-car batches. Opening any panel disables this crop. Ordinary trim uses an approximation of the studio light, which can soften highlights. Paint and glass keep their reflections.
- The mobile guard checks seated geometry in both orientations in Safe Mode and verifies the player's footwear on each floor. The test for startup failures distinguishes unavailable graphics from failures in other loading stages. Recovery from a lost WebGL context is separate from an operating system killing a tab.

Run both revisions with the same profiler and dependencies installed in each checkout.

```sh
export PROFILE_STRESS=1 PROFILE_CPU=4 PROFILE_FRAMES=48
export PROFILE_SITE=live
node scripts/profile.mjs ../phase10
node scripts/profile.mjs
```

For a stable replay, replace `live` with the path to a local copy of the deployed portfolio containing `index.html` and its assets. Without `PROFILE_SITE`, the test uses a blank page. The `deskPanHidden` row hides the frame only during the measurement. Each JSON row also reports frame p95 in milliseconds, intervals of 50 ms or more, CPU submission time, draw calls and the actual buffer size.

## Phase 10 CPU work and repeat visits

The apartment reuses fixed transforms for the shell, lighting, displays and stationary doors. The moving desktop and cabinet update their own subtrees. B1 reuses baked transforms for the garage shell and parked neighbors. Pearl, the player and active hinges still move. The seated companion now draws each upper arm with its sleeve and chooses detail once per camera pass. A full view takes 20 draws, down from 22, with the same 57,024 full-detail triangles. The combined bounds can submit a few more triangles near a frame or doorway edge.

The table compares `37c9b0e` with Phase 10 in Chromium 158, SwiftShader, Safe Mode, 390 × 844 touch viewport. Values count calls to Three's `updateMatrix` per sampled frame, rounded per view. All seven screenshots matched pixel for pixel. Draw counts and triangle counts also matched for these views.

| View | Phase 9 | Phase 10 |
| --- | ---: | ---: |
| Desk | 68 | 41 |
| Lounge | 108 | 80 |
| Kitchen | 52 | 38 |
| Refrigerator | 16 | 2 |
| Window | 36 | 9 |
| Bedroom | 21 | 4 |
| Vanity | 45 | 25 |

The sum fell from 346 to 199, a 42.5% reduction in this operation. Hover and tap occlusion now reuse static batch bounds to skip blocks of triangles. An isolated Node 24 check of 2,000 rays from four positions returned the same first blocker on every ray. The median of three runs fell from 536 ms to 61 ms for the whole set. This work runs during picking.

### Geometry cache

The `cats` record in `simulation-geometry` holds packed cat buffers, both index ranges, eye textures, blink and jaw data, and picking bounds. The four skeletons and their animations are always independent. Vite fingerprints the generator files and lockfile. On a version mismatch or invalid data, one replacement overwrites the previous record. The read overlaps other setup work. Its 80 ms timeout starts when the app needs the cats, so slow setup cannot consume the storage budget. Missing storage, quota errors and blocked connections leave the procedural path available. Hot-reloading development sessions skip persistent reads.

Use the current profiler against both checkouts, supplying the baseline directory after `scripts/profile.mjs`. Each reload test starts with fresh browser storage. Visit zero is the first load. Later visits reload the same origin. The cat timer includes any outstanding wait for IndexedDB after the first loading stage. `readyMs` includes the entire startup through the first draw. The walk reports per-lap CPU mean, median and p95 in milliseconds. These callback times include synchronous driver waits. Software WebGL and CPU throttling do not establish physical phone FPS.

```sh
PROFILE_DEVICE=phone PROFILE_QUALITY=ultra-low PROFILE_DETAIL=1 PROFILE_SHOTS=/tmp/phase10 node scripts/profile.mjs
PROFILE_DEVICE=phone PROFILE_QUALITY=ultra-low PROFILE_RELOADS=3 node scripts/profile.mjs
PROFILE_DEVICE=phone PROFILE_QUALITY=ultra-low PROFILE_WALK=1 PROFILE_CPU=4 node scripts/profile.mjs
```

## Phase 9 mobile shading and overdraw

Safe Mode now draws the opaque foreground before the larger surfaces behind it. The apartment prioritizes the mirrors, desk screen and fridge doors on touch tier 0. B1 draws the cars before the floor and walls at tier 0. This uses the existing depth buffer. Geometry, resolution, interactions and transparent queues stay intact.

- Touch tier 0 uses a linear Smith GGX visibility approximation on kitchen, fridge and floor finishes. Specular highlights can shift slightly. The monitor light stays on the floor. Tests check the kitchen and moving doors stay outside its radius and that changing quality restores standard shading.
- A cached tier 0 waterfront frame now fills the remaining far-depth pixels inside the window scissor in the room pass. Six sampled desk, window and bedroom frames went from 13 renderer submissions to 7, with unchanged draw and triangle counts. The pane stays hidden during mirror captures.
- All tiers move weather colors, wind roughness and homogeneous projection to the four vertices of the Hudson quad. Waves, reflection lookup, fog and the perspective divide remain per pixel. In 18 day, night and rain comparisons the largest channel difference was 1/255.

A depth-counting diagnostic replayed opaque batches in draw order with additive colors. This estimates potential fragment shading, excluding transparency and secondary passes. Actual early depth rejection depends on the GPU. These counts are separate from frame time.

| Safe Mode view | Phase 8 samples | Phase 9 samples | Reduction |
| --- | ---: | ---: | ---: |
| Desk | 396,052 | 329,471 | 16.8% |
| Kitchen | 507,349 | 400,078 | 21.1% |
| Fridge | 332,034 | 319,233 | 3.9% |
| Vanity | 638,675 | 257,820 | 59.6% |
| B1, six views combined | 3,349,638 | 2,427,059 | 27.5% |

Run `PROFILE_DEVICE=phone PROFILE_QUALITY=ultra-low PROFILE_WALK=1 npm run profile` on both revisions, alternating in ABBA order. In Chromium software rendering, 1,732 scripted frames per revision took 67.884 s on `8ec3db1` and 65.500 s on Phase 9 (25.51 to 26.44 FPS). Frames above 50 ms fell from 459 to 437. These are development measurements. Physical phone FPS depends on the driver, GPU and thermal state.

## Phase 8 first-use stalls

The first turn away from the fridge briefly exposes the vanity. In an instrumented Chrome trace at 24× CPU slowdown, a single reflection added 15 shader programs in that frame. On touch devices at tier 0 the vanity and cabinet now share the direct room's sRGB programs. Three r180 selects its display pipeline using the render target flag in `mirrorOutput.js`. Recheck this when upgrading Three. ACES runs before the mirror tint, so highlights in the glass can differ slightly. Higher tiers keep the linear reflection path.

Run `PROFILE_GUARD=1 PROFILE_QUALITY=ultra-low npm run profile` against each revision. These are fixed phone views in Chromium compared with `fe61332`. The vanity count includes the reflected view. The shader limit applies after both mirrors and includes programs linked at idle.

| Work | Phase 7 | Phase 8 |
| --- | ---: | ---: |
| Open fridge triangles | 37,610 | 36,098 |
| Vanity calls | 81 | 71 |
| Vanity triangles | 102,565 | 89,241 |
| Programs retained after returning from B1 | 100 | 66 |
| Textures retained after returning from B1 | 60 | 58 |

- The reflection checks each rigid part of the seated typist against the bathroom doorway after posing. Skinned hair keeps its full extent. The main camera restores visibility.
- The existing geometry worker sends the kitchen model first and the reflected player head separately. A fast first sighting or a blocked worker still uses the synchronous path. Idle work prioritizes the kitchen on touch tier 0 only if its geometry has arrived.
- Refrigerator batches share vertices and omit hidden jar and bottle surfaces. The shelf and door bounds are checked against the geometry in tests. The controls and collision volumes stay unchanged.
- The tier 0 window cache can spend more of the existing 200,000-pixel allowance on vertical margins during landscape turns. It checks projected corners before reuse. Stationary pixel density and weather timing are unchanged.
- The Vite entry grows by 1.44 kB compressed. The worker grows by about 2.25 kB compressed. The garage remains on demand.

## Real-time mobile route

```sh
PROFILE_REALTIME=1 PROFILE_CPU=12 PROFILE_GPU=1 PROFILE_QUALITY=ultra-low node scripts/profile.mjs . candidate
```

Run this revision of the profiler against each checkout by replacing `.` with its path. Chrome runs the original animation loop, including adaptive resolution and frame budgeting. Only the weather clock is fixed. The test throttles the CPU before loading, waits 900 ms at the desk, stands, then drives the joystick and look controls. It opens the refrigerator, checks that walking away closes it and continues past the window to the bathroom mirror. E returns to the desk for the second lap. Chrome uses the host GPU. Test on hardware before drawing conclusions about a particular phone.

Each JSON record includes a lap and per-leg breakdown. Compare FPS using total frames divided by total elapsed seconds. Here `p95` measures intervals between completed draw callbacks. `cpuP95` includes render submission and any synchronous driver waits. `gpuP95` uses sparse asynchronous results that can arrive on a later leg. `max` is the longest interval in milliseconds. `programs` and `maxPrograms` measure the net change in linked programs and the largest single-interval change. `readyMs` ends at animation loop setup, before the stand and walk. The real-time and fixed-step methods use different time bases, so their FPS numbers should be compared only within the same test.

### Fixed camera comparison with 1869468

Safe Mode, Chromium, 390 × 844 CSS viewport, 336 × 728 drawing buffer, clear weather. Run `PROFILE_DEVICE=phone PROFILE_QUALITY=ultra-low npm run profile` to repeat. The sums weight all seven views equally. They measure submitted work, independent of display rate.

| View | Draw calls before | After | Triangles before | After |
| --- | ---: | ---: | ---: | ---: |
| Desk | 32 | 30 | 34,397 | 33,347 |
| Lounge | 15 | 12 | 15,952 | 14,828 |
| Kitchen | 14 | 12 | 7,160 | 6,140 |
| Refrigerator | 11 | 10 | 4,034 | 2,874 |
| Window | 13 | 9 | 4,982 | 3,646 |
| Bedroom | 7 | 7 | 12,104 | 11,516 |
| Vanity | 24 | 22 | 21,902 | 20,723 |
| Total | 116 | 102 | 100,531 | 93,074 |

## Fixed-step walk

The walking benchmark records two 433-frame laps through the kitchen, fridge doors, turn toward the glass, waterfront, vanity and medicine cabinet. Use the same script against both worktrees. Start from each checkout with its own dependencies installed. Replace the label with the revision under test.

```sh
PROFILE_WALK=1 PROFILE_GPU=1 PROFILE_CPU=4 PROFILE_DEVICE=phone PROFILE_QUALITY=ultra-low node scripts/profile.mjs . candidate
PROFILE_WALK=1 PROFILE_GPU=1 PROFILE_CPU=4 PROFILE_DEVICE=phone PROFILE_QUALITY=medium node scripts/profile.mjs . candidate
```

Each step advances scene time by 1/60 second. The FPSRUN lines divide submitted frames by real elapsed time across animation callbacks. Combine runs by summing frames and dividing by total seconds. Alternate revisions to reduce thermal or cache bias. Compare initial and repeat laps separately.

- `wallP95` includes missed refreshes. `p95` and `max` measure JS time through render submission in milliseconds.
- `above25` and `above50` count intervals over 25 ms and at least 50 ms. A 16.7 ms refresh has ordinary timing jitter, so a single 17 ms interval is a poor indicator of a hitch.
- `programs` counts the net change in renderer programs during the step. Idle preparation between steps is excluded.
- The test uses fixed weather, seeded roaming, silent audio, a stubbed portfolio, and an explicit tier. CPU throttling starts after scene creation. It does not emulate a phone GPU, measure load time or exercise Auto. Test audio, quality switching and B1 entry separately.

## Runtime choices

- Low and Safe Mode retain the cropped Hudson target through quick pans. Medium can still draw straight to its HDR target. The room, mullions and input remain live.
- Distant phone mirrors use a smaller area of the same target and refresh less frequently. Walking past a mirror no longer requires a full body pose unless a live reflection or the first-person view needs it.
- The kitchen, lounge and bathroom reorder opaque index blocks once. The camera clips complete blocks conservatively. Shadow bakes restore the full range.
- Low tiers sample far resting poses and distant typing at 24 Hz, or 12 Hz when Safe Mode is under pressure. Motion, pickup, petting and near interactions retain their normal cadence.
- WebGL shader linking and actor uploads move into setup or idle gaps. Geometry staging relies on Three r180 updating attributes before testing material visibility. Check the first walk after a Three upgrade.
- Auto defers increases during input. Medium prepares High's post programs over several quiet ticks. Sustained pressure can still reduce quality while moving.

# Phase 3 rendering measurements

Compared with commit `e54aca0`. The priority was to avoid invisible work while keeping the same render resolution, visible particles, weather, shadows, and character detail. A touch viewport on a computer measures the mobile code path. It does not establish phone frame rates, heat, or battery life.

## Combined results

The table sums per-view mean counts across seven equally weighted views, including reflection passes. Each view had three warmup and six sampled frames. These are reproducible work counts, not percentages of frame time. A real player can spend more time in any one view.

| Work | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| Phone triangles | 228,797 | 189,585 | 17.1% |
| Desktop triangles | 437,952 | 422,096 | 3.6% |
| Phone draw calls | 159 | 155 | 2.5% |
| Desktop draw calls | 242 | 241 | 0.4% |

| Camera | Phone before | Phone after | Desktop before | Desktop after |
| --- | ---: | ---: | ---: | ---: |
| Desk | 55,687 | 42,331 | 103,609 | 98,241 |
| Lounge | 33,424 | 33,424 | 107,780 | 107,780 |
| Kitchen | 12,376 | 12,376 | 40,768 | 40,768 |
| Refrigerator | 5,928 | 5,928 | 14,856 | 14,856 |
| Window | 22,630 | 14,776 | 30,948 | 25,968 |
| Bedroom | 44,822 | 30,686 | 53,622 | 48,114 |
| Vanity | 53,930 | 50,064 | 86,369 | 86,369 |

The phone used a 390 × 844 CSS viewport with a 566 × 1224 drawing buffer. Desktop used 1440 × 900. In Chromium with software WebGL, 13 of the 14 paired screenshots were identical. The phone vanity differed at 41 pixels out of 329,160, with normalized RGB RMSE 0.000704. The screenshot fixture hides the asynchronously loaded portfolio iframe. Its interactions are tested separately in Playwright.

## Individual changes

The following probes isolated each change. Several optimize the same frame, so their savings overlap.

| Probe | Before | After |
| --- | ---: | ---: |
| Vanity and cabinet, mobile reflection texels across six views | 1,974,272 | 928,336 |
| Same mobile reflection passes, draw calls | 912 | 578 |
| Same mobile reflection passes, triangles | 1,463,036 | 965,250 |
| Desktop reflection texels across six views | 12,451,840 | 10,650,232 |
| Phone window, visible district bounds, triangles | 22,630 | 14,776 |
| Phone river, eligible reflection texture reads in isolated window view | 786,882 | 615,093 |
| Desk batch trimming alone, phone triangles | 55,687 | 48,103 |
| Bedroom batch trimming alone, phone triangles | 44,822 | 36,806 |
| Object matrix updates across seven phone views | 2,160 | 947 |
| Object matrix updates across seven desktop views | 2,356 | 1,071 |
| Heavy rain or snow, phone particle triangles | 3,520 | 1,760 |
| Heavy rain or snow, desktop particle triangles | 6,400 | 3,200 |
| Four near cat meshes, unique attribute and index bytes | 2,317,768 | 1,909,048 |
| Floor and fleece source textures, bytes before mipmaps | 786,432 | 196,608 |
| Keyboard legend texture, bytes including mipmaps | 2,389,228 | 1,194,614 |

The mirrors reuse the original texel grid and guard its edges during camera turns. The six-view run kept all 16 phone and 44 desktop reflection passes. The river probe counted where the shader condition permits a lookup, using a 0.2 radian yaw and -0.18 radian pitch. Hardware caching and shader execution can change the actual bandwidth. The mesh and texture figures only cover the listed resources. Joint matrices and cat colors remain independent.

## GPU timing check

Chrome with hardware WebGL, three runs per build. Values are medians of the three per-run median GPU timer readings in milliseconds. Each run took 36 samples per view. The phone columns use the same desktop GPU. These short queries were noisy, especially at the window. They exclude CPU work, input and compositing. The timing run advances more animation frames than the work-count run, so the roaming cat can enter a different view.

| Camera | Phone before | Phone after | Desktop before | Desktop after |
| --- | ---: | ---: | ---: | ---: |
| Desk | 0.105 | 0.113 | 0.441 | 0.412 |
| Lounge | 0.018 | 0.018 | 0.101 | 0.101 |
| Kitchen | 0.022 | 0.022 | 0.070 | 0.070 |
| Refrigerator | 0.011 | 0.011 | 0.042 | 0.042 |
| Window | 0.021 | 0.018 | 0.203 | 0.047 |
| Bedroom | 0.034 | 0.034 | 0.078 | 0.077 |
| Vanity | 0.129 | 0.033 | 0.466 | 0.313 |

The mobile desk took 0.008 ms longer in this sample despite lower geometry counts. The strongest repeatable improvement was the mobile vanity. No overall FPS or total GPU memory target is inferred from these results.

## Repeating the comparison

Use the current profiler for both checkouts. Install dependencies in each checkout with `npm ci`. Run `npx playwright install chromium` in the current checkout. With an unchanged browser and GPU, compare the JSON lines from these commands in a POSIX shell.

```sh
PROFILE_DETAIL=1 PROFILE_SHOTS=/tmp/before node scripts/profile.mjs ../baseline
PROFILE_DETAIL=1 PROFILE_SHOTS=/tmp/after node scripts/profile.mjs
PROFILE_MIRRORS=1 node scripts/profile.mjs ../baseline
PROFILE_MIRRORS=1 node scripts/profile.mjs
PROFILE_WEATHER=65 node scripts/profile.mjs ../baseline
PROFILE_WEATHER=65 node scripts/profile.mjs
PROFILE_GPU=1 node scripts/profile.mjs ../baseline
PROFILE_GPU=1 node scripts/profile.mjs
```

The mirror profile reports reflection totals over eight sampled frames at each of six camera angles. The normal profile reports mean per-frame counts. Use `PROFILE_DETAIL=1` for matrix updates and mesh detail. The GPU option requires Chrome with the WebGL disjoint timer query extension.
