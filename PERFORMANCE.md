# Walking and first-use performance

## Mobile apartment startup and the first walk

Holding the joystick pauses the idle queue. On Low, turning away from the refrigerator exposes the bathroom reflection before the player reaches the hall. That reflection needs its own linear shader programs for the room, refrigerator, characters and fixtures. Compiling those programs on the first visible frame stalled the turn. The loading overlay now covers the initial submissions after the room lights are ready. Safe Mode shares its display shaders with the mirrors. Medium and High reuse their linear shaders. Real mirror captures still wait for a visible surface. Character geometry joins the batch only when the worker or cache has already delivered it.

Chrome with a 390 by 844 touch viewport and 6x CPU slowdown ran the same joystick route using the local profiler. The comparison isolates the apartment startup change from the earlier B1 and seat optimizations. Weather and the portfolio are controlled. The graphics processor is still the desktop GPU, so the results cannot predict frame rates on a particular phone.

| Low first walk | Before | After |
| --- | ---: | ---: |
| Average FPS | 54.08 | 59.64 |
| Longest frame interval | 386.0 ms | 56.3 ms |
| Turn away from fridge, longest interval | 386.0 ms | 37.1 ms |
| Hallway, longest interval | 373.2 ms | 25.5 ms |
| Intervals of at least 50 ms | 11 | 1 |
| New shader programs during the route | 34 | 0 |
| Second lap FPS | 59.73 | 59.87 |

Safe Mode was already near 60 FPS on this walk. A separate startup probe measured the preparation step at 27 to 465 ms on Low and 23 to 223 ms on Safe Mode, before and after respectively. Total startup time varied across runs. Compiling sooner increases the initial shader count and leaves less work for the first walk. The earlier unthrottled numbers below describe the changes before this final startup pass.

Run this test in a fresh PowerShell session. Use `ultra-low` to test Safe Mode.

```powershell
$env:PROFILE_DEVICE='phone'
$env:PROFILE_GPU='1'
$env:PROFILE_CPU='6'
$env:PROFILE_QUALITY='low'
$env:PROFILE_REALTIME='1'
node scripts/profile.mjs
```

## B1 mirror preparation and desk rendering

The biggest first-visit stall was the first side view of Pearl. The baseline linked 17 programs on that view and none on the repeat. The controlled route made no new network requests during either pass. B1 now submits the car, instanced wheel and reflected material programs just after the first aisle draw under the loading overlay. The mirrors still allocate their real targets and capture the actual door pose only when needed. B1 stays out of the apartment's initial download.

The apartment prepares first-turn materials under its own overlay. Small idle jobs stage geometry and static maps and pause during input. The seated mobile camera reuses the desk's occlusion indices at all tiers. Walking, reflections, shadow bakes and interaction targets keep their original geometry. The High anti-aliasing pass stores two edge channels, saving two bytes per pixel. The overlay now includes shader-only texture references in the memory estimate.

Local comparison against `0fed97a` used Chrome with the desktop GPU, a 390 by 844 touch viewport and controlled weather and portfolio responses. Actual handset performance remains unmeasured. The first-use profiler waits 1.1 seconds after setup, then submits five frames per view on two identical passes. Peak submission time includes driver stalls and excludes display latency. It measures a different quantity from an on-screen frame interval.

| Workload | Baseline | Updated |
| --- | ---: | ---: |
| High B1 time to first draw and setup, median of three runs | 4.13 s | 4.31 s |
| High first car side, median peak submission | 1,004 ms | 30 ms |
| Safe first hood view, two runs each | 79 to 83 ms | 23 to 24 ms |
| Safe first side view, two runs each | 897 to 901 ms | 32 to 44 ms |
| High first apartment pass, geometry buffer uploads | 1,802 KiB | 1,121 KiB |
| High first lounge view, peak submission | 37 ms | 24 ms |
| High seated desk, draws and triangles | 48 and 44,637 | 42 and 22,843 |
| High liftgate, draws | 167 | 145 |
| High post-processing at 488 by 1,055 | 12.28 MiB | 11.29 MiB |

The Low joystick walk ran at 59.54 and 59.56 FPS on the first lap and 60 FPS on both repeats. The first vanity view still peaked near 90 ms on High. The first close Safe view still uploads around 7.5 MiB of buffers, keeping that allocation optional for visitors who never approach the car. Individual repeat-view timings varied. Avoid interpreting a single sample as a general FPS gain.

To reproduce from the project root in PowerShell, use a fresh process for each profile type. Pass a second checkout path to the same profiler for the baseline. Set `PROFILE_GARAGE` to `0` for the apartment and use `ultra-low` for Safe Mode.

```powershell
$env:PROFILE_DEVICE='phone'
$env:PROFILE_GPU='1'
$env:PROFILE_QUALITY='high'
$env:PROFILE_FIRST_USE='1'
$env:PROFILE_GARAGE='1'
node scripts/profile.mjs
```

For a live check, open `?quality=high&debug=performance`, stand up, go to B1 and walk from the hood around to the side twice. Compare the shader count and active peaks. The panel retains the latest 212 active samples and omits deliberate idle and reading intervals. Return to the desk and repeat to check that resource counts settle.

## Phase 51: Paint repeat-visit portrait wallpaper off the main thread

The deterministic sky, clouds and meadow painter lives in a shared module. Eligible touch Auto/Low/Safe repeat visits may run that same painter in a small module worker using OffscreenCanvas, transfer five ImageBitmaps, copy them to the original CanvasTexture backing canvases and close every bitmap. The first real portrait draw records eligibility in localStorage. The first visit, direct B1, manual Medium/High, unavailable/denied storage, unavailable OffscreenCanvas, blocked worker, or a worker not finished when the portrait first draws keeps the original local painter. Never await the worker at the render boundary; terminate a late worker and expire unused ready results after five seconds. Clock, icon, parallax, shader and monitor interactions are unchanged.

Reproduce with `node scripts/wallpaperStartupProfile.mjs /path/to/phase50`. The script builds both checkouts with the same dev-only first-paint probe, then runs ABBA at each CPU/network/viewport combination, two fresh Chromium touch contexts per revision per combination, each with a repeat navigation. Software WebGL, 60 ms network latency and fixed weather. Mean wall-clock results, milliseconds:

| Workload | Cold online before / after | Repeat online before / after | Repeat portrait paint before / after |
| --- | ---: | ---: | ---: |
| 4x CPU, 500 KB/s, portrait | 5201 / 5142 | 3052 / 2587 | 96.5 / 1.5 |
| 4x CPU, 150 KB/s, portrait | 10751 / 10913 | 2860 / 2762 | 109.3 / 1.5 |
| 8x CPU, 500 KB/s, landscape | 7245 / 6951 | 4237 / 4225 | 157.1 / 4.9 |

All six repeat candidate samples used the worker. First visits requested no worker, adding 575 bytes of local preview transfer; first repeat adds a 2,286-byte worker request. Online timing is noisy and includes unrelated scene work; the primary evidence is the eliminated synchronous portrait paint. No steady-state FPS or physical-phone result is inferred.

`node scripts/wallpaperPixels.mjs` compares all five native layer canvases (2,496,192 RGBA bytes) in the same engine. Chromium and Firefox had zero differing bytes; the available WebKit host has no OffscreenCanvas and uses the original painter. The production regressions cover first-to-repeat eligibility, worker termination, missing OffscreenCanvas, blocked worker, manual High, storage denial and invalid transferred result.

Rejected alternatives: eager lossless WebP atlas (252,304 bytes) reduced paint but delayed the cold 150 KB/s startup from about 10.1 s to 11.8 s. A background cached atlas avoided the first-load request, but the cache-body read and image decode missed the first portrait draw when CPU throttled. An eager worker saved the paint but added about half a second to slow-connection cold startup; starting it only after material downloads instead missed the first draw. None of these paths or image assets ships.

Verification: full unit suite, production build, wallpaper production cases, cross-browser suite, cache/context/legacy regressions and Low resource/desk-swipe guard. A transient Windows Node subprocess access violation in the unchanged companion LOD file passed on isolated rerun and full-suite rerun.

## Phase 50: Do not require optional Canvas, image-decode or font readiness APIs

WebGL2 availability alone is not enough if nonessential texture painting calls are missing. The laptop keyboard, portrait monitor taskbar and Pearl license plate now use a shared numeric-radius rounded path helper. Native roundRect remains the normal path; a local arcTo fallback handles the positive-size uniform-radius shapes used here, without changing browser prototypes. The pinned Pearl importer regenerates the two plate calls. Avatar decode failures or missing methods fall back to normal image load/error; unavailable font readiness promises settle without preventing room setup.

Reproduce with `node scripts/canvasApiProfile.mjs /path/to/build` after running npm run build in the target checkout. In a production Chromium phone context, independently hiding roundRect, HTMLImageElement.decode and document.fonts caused the previous build to stop at apartment setup in all three cases. The candidate reached the online desktop in all three, without page or console errors. The ordinary unmasked path also reached the desk. This is feature compatibility, not evidence that the reported iPhone OS-process crash had the same cause or an FPS improvement.

`node scripts/canvasPathProfile.mjs` compares native versus fallback for the plate, laptop keys and taskbar shapes. Out of 524,288 pixels, Chromium differed in zero, WebKit in 632 (0.121%), Firefox in 145 (0.028%); differences are edge rasterization/alpha. The production cross-engine regression masks roundRect, visits the apartment and B1, pans, rotates and returns; a second masks image decode and font availability together. Helper regressions cover radius clamping, native forwarding, load/error readiness and missing/throwing font methods.

Verification: unit suite, production build, cross-browser, production cache, context-recovery, legacy mobile and Low resource/desk-swipe guard.


## Phase 49: Release private apartment targets on extended mobile backgrounding

On touch Low/Safe, release the apartment's private framebuffers after 1.5 seconds continuously hidden (best effort: a mobile OS can suspend the timer). A persisted pagehide releases them immediately, stops the renderer and resets frame clocks, and persisted pageshow resumes the current floor even if visibilitychange ordering differs. Brief app switches cancel the timer. Keep all geometry, materials with scene state, regular textures, quality choice and player pose. Do not release active B1's studio target, since the measured rebuild cost outweighed its smaller allocation saving.

Reproduce after building both checkouts with `node scripts/backgroundProfile.mjs /path/to/baseline`. The production Chromium phone profile uses 4x CPU throttling and synthetic lifecycle events, with short (250 ms), long (6500 ms) and persisted-page transitions. ABBA covered 48 transitions. In all final long and persisted apartment samples, two private framebuffers, two color textures and two depth renderbuffers were retired and recreated on resume; no such release occurred in the baseline or on short transitions. The retired nominal color and depth storage was about 1.45 MiB in Safe (330x524 and 512x85 attachments) and 2.83 MiB in Low (339x734 and 1024x171). These figures derive from requested SRGB8_ALPHA8 and DEPTH_COMPONENT24 dimensions, excluding driver padding and other memory.

Measured first resumed draw plus gl.finish was 5.3-8.4 ms in Safe and 6.2-11.9 ms in Low, versus 2.2-2.8 and 2.6-3.0 ms respectively before. This intentionally trades a small resume cost for less background GPU storage; no steady-state FPS or OS process survival claim. B1 retained its attachments. The rejected all-floor version freed only 336x128 or 336x256 RGBA16F in B1 and took up to 33.7 ms to resume, so it was narrowed to the apartment. Background timers may not fire when the real OS suspends a page.

A cross-engine production regression also exercises persisted pagehide/pageshow without an accompanying visibility event, regular hide/show, B1 return, camera drag, preserved quality and WebGL error checks. These are simulated lifecycle events, not a real mobile OS or BFCache eviction test.

Verification: full unit suite, production build, cross-browser suite, cache and context-recovery cases, Low resource/desk-swipe guard.


## Phase 48: Retire hidden room and instance GPU buffers in Safe mode

While a touch device uses Safe (ultra-low) and enters B1, retire geometry buffers for the hidden bedroom, bathroom, hallway and closets as well as the outdoor scene. Retain their CPU data, materials and textures for return; the desk and immediate lounge stay warm. Three's InstancedMesh dispose event also releases its separately owned matrix/color buffers without deleting the CPU arrays. Instances with a morph texture retain their state. Higher quality tiers are unchanged.

Reproduce with `PROFILE_GL_BUFFERS=1 PROFILE_REVISIT_ROOMS=1 PROFILE_GUARD=1 PROFILE_DEVICE=phone PROFILE_QUALITY=ultra-low npm run profile`. The opt-in WebGL2 allocation probe sums requested bufferData sizes minus corresponding deleteBuffer calls; it is not total VRAM, CPU memory, or a physical GPU measurement. Before the first garage visit and after the last return, the same bedroom, vanity, hallway and kitchen poses are drawn; the existing garage and seated-pan guards remain active.

In ABBA (six visits per revision), every sampled B1 frame requested 16,491,569 versus 14,516,461 live buffer bytes (-12.0%, 855 to 787 allocations), and the desk returns 12,206,585 versus 10,340,853 (-15.3%). Peak across the three visits was 25,011,703 versus 23,036,595 (-7.9%). B1 retained 201 rather than 213 geometries, with identical 73 textures, 92 programs, 103 draws and 256,974 triangles. Returned room and desk draw/triangle counts matched.

A separate ABBA with `PROFILE_TRIP_TIME=1` instead of the allocation probe timed software-rendered frames with gl.finish. Initial return steps were 11/13 ms before and 3/12 ms after; subsequent returns 2-3 versus 3-4 ms. First redraws of the four prewarmed rooms were 0-2 ms in both revisions, with no WebGL errors. The first-frame garage timing is mixed. This is a memory-working-set reduction, not a steady-state FPS or real-device crash-immunity claim.

Verification: instance CPU array and morph-state regression, full unit suite, build, cross-browser suite, production cache tests, repeated Safe resource and desk-swipe guard.


## Phase 47: Repair valid cache records with stale source layouts

An index record can pass its storage-format validation while its source signature disagrees with a newly generated vehicle. Previously that caused a correct live rebuild without replacing the record, so every subsequent visit repeated the work. B1 now keeps a writable connection until the live layout check has finished; collect replacement arrays only on an actual mismatch, save once, and close as before. Ordinary hits do not build replacement records or write storage. The other geometry caches retain their existing read-only hit behavior.

The production browser regression deliberately changes a stored signature without corrupting its indices. Before this change the repair assertion timed out; after it, the record matches the original, exactly one replacement is written, and the next visit has zero writes. Unit coverage also checks that a valid hit with collection requested returns no new record, while a layout mismatch returns a valid replacement.

Normal 4x CPU-throttled Low browser ABBA with cache enabled retained all four warm hits per revision; warm LOD means were 56.75 to 63.75 ms and whole entry means were approximately unchanged (1759.7 to 1762.5 ms). This is a correctness improvement for stale-geometry repeat visits, not a faster normal cache hit or an FPS claim.

Verification: unit suite, production build, cross-browser, production cache cases and Low resource/desk-swipe guard preceding push.

## Phase 46: Bound Safe-mode trim preparation and repair delayed cache reads

The existing coarse parked trim now uses one reusable numeric cell table per synchronous build, with full numeric-key comparison after hashing. Identical cell representatives, triangle order, colors, normals, and source masks are retained. The table is capped at 1.5 MiB of transient scratch; larger meshes and exceptional numeric keys use the original Map path. Nothing persists after construction. A regression compares exact proxy attributes and indices on both paths, including negative cells, duplicate cells, degenerate triangles and restoration of the source layer.

`node --expose-gc scripts/compactTrimProfile.mjs /path/to/baseline` compares all proxy attributes and indices across 20 builds. The 9 proxy meshes (70,440 vertices and 105,541 triangles) matched exactly. Isolated numeric lookup medians without the final fallback were 44.38 to 40.79 and 45.44 to 39.50 ms; the capped version's isolated rerun was noisier, 43.61 to 54.54 ms. The browser measurement is the primary acceptance evidence.

`PROFILE_COMPACT_TRIM=1 PROFILE_TRIPS=1 PROFILE_ENTRY_TIME=1 PROFILE_QUALITY=ultra-low PROFILE_DEVICE=phone PROFILE_CPU=4 npm run profile` records only the synchronous trim creation in the first garage frame. In a final ABBA run (six visits per revision), mean fell from 97.83 to 83.83 ms (14.3%); four warm visits fell from 91.75 to 63.25 ms (31.1%). Cold means were 110 to 125 ms; whole entry time was roughly flat. This is a repeat-visit preparation improvement, not a steady-state FPS or physical-device measurement. The direct packed-attribute/color shortcut was rejected because its isolated timing regressed.

### Slow-storage cache repair

Phase 45's Linux deployment regression failed because a corrupted garage index record could remain invalid after reload. The generic geometry-cache helper already supports a deferred wait budget, but B1 started its 80 ms timer immediately rather than at its first actual cache await. B1 now overlaps the read with scene construction and starts the 80 ms deadline only when LOD preparation requires the result. Cancellation or failure settles the deadline and closes any outstanding connection. No change to the cache format, record limit or validation.

The production cache regression now delays the first garage read callback by 140 ms while holding the construction loading stage for 240 ms. The previous code reproducibly failed to repair the invalid record; the candidate repaired it and returned upstairs without errors. A mock-timer regression also verifies that a 240 ms setup interval does not consume the storage budget and that an actually stalled read still falls back after 80 ms. Normal unforced 4x CPU-throttled Low browser ABBA with PROFILE_LOD_CACHE=1 retained all four warm cache hits in each revision; warm LOD mean was 64.5 to 57.75 ms. This is a correctness and repeat-visit reliability fix, not a device FPS claim.

Verification: unit suite, build, cross-browser, cache and Safe resource/desk-swipe guard preceding push.

## Phase 45: Reuse exact body contour profiles

Six fixed rear/front/belt/sill/shoulder/fold tables now live outside the repeated contour evaluations. Skip the lower crease lookup when its door weight is zero, the second facet when any original fade is zero, and the final shoulder blend below its zero-weight threshold. All knots and nonzero arithmetic are unchanged. The pinned Pearl importer regenerates the optimized module. SHA-256 comparisons of every generated mesh attribute, index, component range and transform matched the previous Low and full-detail vehicles, closed and open.

Reproduce with `node --expose-gc scripts/pearlSurfaceProfile.mjs /path/to/baseline`: two balanced Node comparisons gave body build medians 225.34 to 204.05 ms and 222.22 to 203.16 ms. After regenerating the source, another comparison gave 220.53 to 210.54 ms. In 4x CPU-throttled Chromium phone Low (entry stages, uncached, ABBA, six entries each), body mean was 842.67 to 810.67 ms (3.8% lower), cold body 1020.5 to 948.5 ms, and whole entry mean 1847 to 1818.5 ms (1.5% lower). These are modest construction improvements, not steady-state or physical mobile FPS claims.

Rejected experiments: numeric fender welding matched geometry but left entire Node body timing effectively unchanged (225.50 to 225.11 and 219.25 to 219.23 ms). Applying Safe lighting simplification alone to Low gave mixed fixed 8x-throttled seated panning (portrait 28.09 to 28.71 FPS, landscape 32.19 to 30.95); not shipped. A central side body-shape shortcut also lacked consistent additional savings.

Verification: full unit suite, production build, cross-browser suite, production-cache cases and Low guard preceding push.

## Phase 44: Distribute exact parked-trim hashes across the vertex tuple

Mix all three packed normal components into the existing position/finish hash, then avalanche before open-addressing lookup. Exact position, normal and finish comparisons still decide equality; representative order, draw ranges and mesh/material ownership are unchanged. A collision regression covers coincident coordinates with different normals and finish IDs. SHA-256 comparisons of all generated mesh attributes, indices, component ranges and local transforms matched the previous Low and full-detail parked vehicle, both with panels closed and opened.

Two balanced eight-pair Node comparisons of Low parked-detail preparation (GC outside timing) measured median 45.63 to 44.26 ms and 47.61 to 41.11 ms. A final run verifying both detail tiers and open poses measured 48.04 to 36.06 ms. Reproduce with `node --expose-gc scripts/parkedDetailProfile.mjs /path/to/baseline`. These are isolated preparation measurements.

The new opt-in `PROFILE_ENTRY_STAGES=1 PROFILE_ENTRY_TIME=1 PROFILE_TRIPS=1 PROFILE_DEVICE=phone PROFILE_QUALITY=low PROFILE_CPU=4 npm run profile` adds synchronous shell, neighbors, freeze, assembly, parked-detail, sight and lighting timers beside the existing body and LOD timers. Across two ABBA pairs (six entries per revision), parked-detail mean fell from 193 to 173.2 ms (10.3%); four warm entries fell from 181.5 to 149.5 ms (17.6%). Cold detail means 216 to 220.5 ms. Whole entry handlers averaged 1911.5 to 1840.8 ms (3.7% lower), with cold handlers essentially unchanged. Draw/triangle counts were identical in the fixed bay view. Not a physical mobile FPS claim.

Rejected experiments: mobile Low foreground-first order gave mixed portrait/landscape pan results (28.62 to 28.17 FPS and 31.82 to 32.15); allowing the emergency seated Low scale to reach 50% cut pixels by 25.7% but did not improve both orientations in the 4x 90-ms-training replay (55.76 to 53.63 and 51.64 to 52.26 FPS). Neither ships. Exact LOD color lookup/chunk-loop and scratch reuse, and branch-based parked-normal packing, did not provide sufficiently consistent CPU savings and are also excluded.

Verification: 484 unit tests, production build, 11 available cross-browser cases (seven opt-in or unsupported ETC2 skips), two production cache cases and Low resource/desk-swipe guard passed.

## Phase 43: Native ETC2 surfaces for older GPUs and repeated cross-engine visits

Build a third optional native surface bundle for ETC2-capable devices without ASTC or BC7. Use the same Basis transcoder and target selection as Three's UASTC worker: RGB uses 8-byte ETC2 blocks, alpha-bearing maps retain 16-byte RGBA/EAC blocks. Preserve every mip, texture color space and original source. Only the selected native bundle is fetched; missing gzip streaming, failed bundle transfer or parsing retains the existing KTX2 worker fallback and local generators. Extra published asset: 413,111 bytes, not downloaded by ASTC/BC7 clients.

Reproduce after building both revisions: `node scripts/etc2Profile.mjs /path/to/baseline`. Eight fresh Chromium phone contexts ran ABBA twice, with real host ETC2 support, ASTC/BC7/S3TC masked, 4x CPU throttling, 60 ms network latency and 500,000 bytes/s download. Median navigation-to-online-monitor time was 6405.85 to 4524.65 ms (29.4% lower). Surface/decoder resource requests fell from 12 to 1, and observed local-preview transfer from 1,204,022 to 409,015 bytes (66.0% lower). Both versions uploaded the same counts of RGB and RGBA compressed mip levels before monitor readiness, without GL errors or fallback warnings. Network timings are simulated and local-preview transfer sizes may differ from deployed CDN compression. This is a startup improvement, not a physical phone FPS measurement.

The opt-in `SIMULATION_LONG_COMPAT=1 npm run test:compat` workload adds four same-page B1 visits per browser, with garage orientation changes, return to the desk, context/error checks and post-warm attached mesh/texture estimate bounds. This complements the ordinary cross-engine smoke tests. Attached estimates are not total GPU/process memory and do not prove immunity to OS tab termination.

Verification: 483 unit tests, production build, 14 browser cases passed (including all three long round-trip runs and Chromium ETC2 native/fallback), four ETC2 cases skipped because the WebKit/Firefox host lacks the required APIs, both production cache cases and Low resource/desk-swipe guard passed.

## Phase 42: Exact packed position, finish and color LOD reads

Extend the cold render-index builder's exact fast paths to ordinary Float32 XYZ positions, Uint8 finish IDs and normalized Uint8 RGB. The existing 15-level color quantization is identical to rounding a byte divided by 17 (all 256 values tested). Other layouts and custom getters fall back to the original path. Source geometry, colors, materials, picking and visual detail do not change.

The Node profiler now constructs each model with its own checkout's Three.js instance; applying a baseline prototype check to attributes from another checkout can incorrectly disable a packed fast path. Using the corrected `node --expose-gc scripts/lodProfile.mjs /path/to/baseline`, both comparisons returned exactly the same 65 alternate arrays, with 527,798 original triangles and 265,689 alternate triangles. Preparation medians were 23.94 to 20.59 ms and 25.51 to 18.98 ms (14% and 26% lower). A same-module control produced 23.74 to 20.68 and 23.77 to 20.85 ms.

Browser ABBA, 4x CPU-throttled Chromium phone Low, uncached: `PROFILE_TRIPS=1 PROFILE_ENTRY_TIME=1 PROFILE_DEVICE=phone PROFILE_QUALITY=low PROFILE_CPU=4 npm run profile`. Six entries per revision: mean LOD preparation 191.2 to 151.3 ms (20.8% lower), mean whole entry handler 1929.5 to 1811.2 ms (6.1% lower). This is a cold-rebuild improvement, not an FPS measurement.

Verification: 482 unit tests, production build, nine Chromium/WebKit/Firefox cases, two production cache tests and Low three-trip resource/desk-swipe guard passed.

## Phase 41: Exact packed-normal LOD preparation

The parked car uses signed-normalized Int16 normals. During render-only vertex clustering, use the exact integer thresholds for rounding a normalized short to -1, 0 or 1. Float, interleaved, custom and other nonstandard attributes retain the generic Three getters. The source geometry, normals, indices, LOD representative keys and crop offsets are unchanged.

Two independent Node comparisons using `node --expose-gc scripts/lodProfile.mjs /path/to/baseline` verified byte-identical alternate indices for all 65 swapped meshes (527,798 original triangles, 265,689 render triangles). Median uncached preparation was 36.23 to 25.36 ms and 36.52 to 25.97 ms (29-30% lower). The regression compares exact index and offset arrays against the generic getters around the signed-normalized rounding thresholds.

Browser ABBA, 4x CPU-throttled Chromium phone Low: `PROFILE_TRIPS=1 PROFILE_ENTRY_TIME=1 PROFILE_DEVICE=phone PROFILE_QUALITY=low PROFILE_CPU=4 npm run profile`, without dev cache opt-in. Across six entries per revision, average LOD work fell from 220.2 to 179.3 ms (18.5% lower); whole entry handlers averaged 1905.5 to 1885.5 ms (1.0% lower). With cache enabled, the first-entry LOD averages were 242 to 220.5 ms and one candidate second visit was a cache miss (cause not isolated); subsequent hits worked. This is a cold-rebuild CPU optimization, not a guarantee of cache availability or physical phone FPS.

Verification: 481 unit tests, production build, nine Chromium/WebKit/Firefox cases, two production Chromium garage-cache persistence/repair/denied-storage cases, and Low three-trip resource/desk-swipe guard passed.

A lazy moving-panel picker refresh trial saved only about 8 ms over 600 simulated frames when aim checks were sparse, with no reliable gain if every frame queried. It was not adopted.

## Phase 40: Nearest-hit bounds for the B1 panel picker

The full-resolution panel picker now retains each rigid mesh's inverse matrix and conservative world-space bounding box in a per-visit WeakMap. A ray that misses the padded world bounds, or enters beyond a nearer exact triangle hit, skips local triangle tests. If the ray starts inside a box, retain the mesh; if a matrix or local box changes, refresh its cached transform. Singular transforms fall back to the original local test. Ray order, exact triangle intersections, material sidedness, barriers, draw ranges and panel activation are unchanged.

Browser ABBA: `PROFILE_TRIPS=1 PROFILE_PICKING=1 PROFILE_DEVICE=phone PROFILE_QUALITY=low PROFILE_CPU=4 npm run profile`. Each fresh Chromium context performs three B1 round trips and five measured sweeps of 1,320 rays after a warm-up. Median aggregate pick time across ten sweeps per revision fell **466.5 to 246.5 ms (47.2%)**; every sweep returned the same 234 actionable hits and result hash 1886643038. This is an isolated CPU picking measurement, not an FPS claim. The independent Node comparison, `node scripts/garagePickProfile.mjs /path/to/baseline`, verified identical actions on 1,320 rays each for closed, open and Safe car configurations. Final paired medians improved approximately 40%, 37% and 43%, respectively.

Regression: 480 unit tests, production build, nine Chromium/WebKit/Firefox cases, and Low three-trip resource and desk-swipe guard passed. An initial Windows Node subprocess access violation in the unchanged cat-carry test file passed on isolated and full-suite reruns.

Rejected nearby experiments: a 256 KiB rounded-trim cache did not consistently improve warm garage entry; direct-array static range construction slowed the instrumented 539,268-index apartment setup; direct positive-vertex frustum checks and early rejection in seated-index construction showed no consistent material benefit. None ship.

## Phase 39: Independent seated, standing and garage resolution budgets

Touch devices remember the learned desk buffer separately from walking and B1. The initial desk still uses its existing preset ceiling. First standing inherits the proven scale, not an untested full-resolution jump; repeat standing and seating restore their own scales. Wait until the standing transition ends before restoring the walking budget. Direct B1 launch retains the existing apartment ceiling on return. Explicit quality changes and graphics recovery clear learned budgets. No camera, input, scene or High preset definitions changed.

Reproducible Low desk-return profile: `PROFILE_STRESS=1 PROFILE_ADAPTIVE=1 PROFILE_ZONES=1 PROFILE_QUALITY=low PROFILE_CPU=4 npm run profile`. It trains each orientation using 80 synthetic 65 ms callbacks, stands, advances 300 synthetic 60 Hz callbacks and immediately reseats, then times a 48-frame pan in Chromium with 4x CPU throttling and an offline portfolio stub. Two baseline and two final-candidate runs both trained to 58%, inherited 58% at first stand, and recovered walking to 66%. Before, reseating carried 66% into the desk (143,149 pixels); after, reseating instantly restored 58% (110,740 pixels, 22.64% fewer).

Mean post-return wall-clock FPS in these short host traces: portrait 49.82 to 50.74; landscape 53.27 to 56.67. Mean p95 interval 41.0 to 40.25 ms in portrait; 43.35 to 33.1 ms in landscape. Adaptive relief differed in some samples, so these describe the integrated replay rather than isolating GPU throughput. Physical Android/iOS frame rate and battery impact remain unverified.

Regression: 479 unit tests, production build, nine Chromium/WebKit/Firefox cases, Low three-trip guard and Safe 30-trip guard passed. Warm Safe room counts remained 129 geometries, 59 textures and 66 programs at return 30.

## Phase 38: Mobile active frame pacing

Pinned Low and Safe touch sessions now cap active scene draws near 60 Hz after eight consecutive raw callbacks less than 14.5 ms apart. Eight ordinary callbacks remove the cap; switching to Auto, Medium or High disables it immediately. The existing idle and reading budgets remain, and their interval changes no longer wait for an obsolete deadline. Input event processing remains uncapped. This targets avoidable draw submissions and potential thermal pressure, not a measured battery or phone FPS improvement.

Deterministic eight-second active trace (after two seconds warm-up), previous and new draw counts: 30 Hz 240/240, 60 Hz 480/480, 75 Hz 600/480, 90 Hz 720/480, 120 Hz 960/480, 144 Hz 1152/480, 240 Hz 1920/480. The ordinary 60 Hz jitter, high-to-ordinary cadence changes and immediate wake/high-quality transitions are unit tested. Noninteger refresh ratios may produce uneven spacing; Auto remains uncapped to avoid masking governor headroom.

Exploratory 8x Chromium/SwiftShader adaptive Low desk pan ABBA (96 frames, blank monitor) before the final manual-only restriction and cadence recovery: portrait mean wall-clock FPS 45.37 to 45.83 with mean pixels 236,640 to 237,440; landscape 45.48 to 48.75 at the same 189,736 pixels. These host results are diagnostic and not evidence of a phone FPS gain.

Rejected three independent experiments: stable hand morph geometry had virtually unchanged rapid-pan FPS (portrait 38.96 to 38.91, landscape 41.44 to 41.47). Safe-mode compressed floor/tile mip trimming saved 0.75 MiB estimated GPU texture storage but lowered portrait rapid-pan FPS (46.76 to 44.63). Direct contiguous position-array access during Pearl surface generation retained exact closed/open Low/High geometry hashes and improved Node body medians (228.81 to 219.13 ms and 224.62 to 219.79 ms) but four paired 4x browser entry runs showed slower cold entry and essentially flat warm preparation. None of these three changes was shipped.

## Phase 37: Cross-engine regression and rejected visibility experiment

The production preview passed all nine tests in Chromium, WebKit and Firefox on the same Windows host: the first-visit Safe Mode selection, seated camera drag, portrait-to-landscape resize, stand/sit and B1 return, plus two startup-failure cases per engine (missing WebGL2 and failed context allocation). No interactive test was skipped. This exercises the engine behavior, not real mobile GPU, memory or thermal limits.

A separate experimental static-range hierarchy retained identical draws and triangles but did not reliably reduce submission work. Four runs per viewport (ABBA, Low, 8x CPU throttle, SwiftShader, 96-frame fixed desk pan) gave portrait mean frame intervals of 38.91 to 39.34 ms, and landscape 41.72 to 41.49 ms. Visibility CPU time averaged 0.825 to 0.845 ms in portrait, and 0.82 to 0.895 ms in landscape. Rejected; no scene or quality changes were shipped.

## Phase 36: bounded garage render-index cache

Read one revisioned IndexedDB record alongside B1 build stages, only for initial Low/Safe garage visits in production. Store the generated alternate index arrays and crop offsets, never the source vertex arrays, materials, meshes, GL objects or entire garage. The cache revision includes the parked model, batching, detail and LOD generators and Three's lockfile. The ordered source layout, counts, attribute formats and sampled bytes must match before hydration. Reject sparse/oversized records, incorrect offset ranges, degenerate or out-of-range indices. The shared storage helper fails open after its 80 ms read budget, on private/denied storage or quota errors. A mismatched record regenerates from the exact source; later High-to-Low switches still use the uncached path. Teardown and context recovery continue to dispose all live garage resources.

The actual Low vehicle recorded 67 unique eligible source geometries, 46 alternate index buffers, 65 swapped meshes and 1,343,642 bytes of index/offset payload (1.28 MiB), below the 4 MiB cap. All hydrated indices match the previous renderer's arrays byte-for-byte. In Windows Node 22.23.5 alternating seven measured runs, median uncached preparation 38.68 ms, cache-miss preparation including validation 42.74 ms, and cache-hit hydration including a structured clone 10.31 ms. Repeat: `node --expose-gc scripts/lodCacheProfile.mjs /path/to/baseline`.

Two ABBA comparisons with 4x CPU-throttled Chromium, Low phone-layout, three garage visits per context, used `PROFILE_TRIPS=1 PROFILE_ENTRY_TIME=1 PROFILE_LOD_CACHE=1 PROFILE_CPU=4 PROFILE_DEVICE=phone PROFILE_QUALITY=low`. Initial warm LOD means 213.5 to 51.75 ms (75.8% lower), overall warm handler 1748.25 to 1533.25 ms (12.3% lower). Final run after strengthened record validation and explicit hit instrumentation: warm LOD 208.5 to 73.5 ms (64.7% lower), overall warm handler 1717 to 1659 ms (3.4% lower). All four final warm candidate entries were genuine hits. Final cold LOD 260 to 271.5 ms, and cold entry handler 2462.5 to 2320.5 ms. Mixed cold and whole-handler results are not claimed as physical mobile FPS or first-paint gains. This diagnostic flag enables only the garage cache in the Vite development profile; normal development does not persist it.

Production Chromium and WebKit 27.2 passed the reload-persistence, corrupted-record repair and denied-storage tests; newly generated vehicle geometries share only their own live attributes, and cache hydration retains the original picker geometry. Headless WebKit 27.2 and Firefox 162.0.1 on Windows also passed a separate Low apartment/rotation/stand/sit/B1/return smoke test for Phase 35. These are browser-engine checks, not physical Safari/iOS or Android device certifications.

Local verification: 474 unit tests, production build, six targeted Chromium tests, two WebKit production cache tests and Low budget guard with three B1 round trips and both desk-swipe orientations passed.

## Phase 35: exact indexed normal preparation

The Phase 34 CPU trace of 22 Low body builds attributed 1,027 ms of cumulative sample time to indexed and nonindexed normal computation, nested inside the 1,658 ms surface preparation stage. For ordinary indexed Float32 sheets, accumulate the area-weighted cross products directly in the normal attribute's Float32 array, retaining the original per-triangle rounding, duplicate-index behavior and final normalization. Unsupported layouts and nonindexed geometry use Three's generic method. Tests compare raw bytes, including degenerate triangles, repeated indices, unused vertices, rotated shapes, existing normals and alternative attribute formats. The pinned Pearl source regenerates exactly, and Low and full-detail closed/open bodies have identical attribute, index, metadata and pose hashes.

Two alternating paired Node 22.23.5 Low body build benchmarks (seven measured pairs after warmup) yielded medians 245.06 to 225.27 ms (8.1% lower), and 257.27 to 233.10 ms (9.4% lower) with order reversed. All seven initial candidate samples and six of seven reverse samples were faster. Repeat using `node --expose-gc scripts/pearlSurfaceProfile.mjs /path/to/baseline`.

A 4x CPU-throttled headless Chromium phone-layout Low ABBA comparison using `PROFILE_ENTRY_TIME=1 PROFILE_TRIPS=1 PROFILE_CPU=4 PROFILE_DEVICE=phone PROFILE_QUALITY=low` measured first entry handler means 2441 to 2384 ms (2.3% lower), and warm entry means 2118.25 to 1661.75 ms (21.6% lower). Warm vehicle body preparation averaged 1091.75 to 737.75 ms (32.4% lower); first-entry body preparation 1170.5 to 1143.5 ms. This host workload includes JIT and repeated entry variance, not physical mobile hardware, first paint or FPS.

Rejected adjacent trials: avoiding the wheel expand/reindex round trip retained exact final geometry but measured 26.30 to 24.53 ms then 23.31 to 23.00 ms, with several slower samples. Skipping unused UV and normal allocation in untextured tubes matched the body hashes but only lowered median body preparation 240.82 to 238.15 ms then 242.43 to 234.05 ms. These did not justify additional implementation.

Local verification: 472 unit tests, production build, four targeted Chromium interaction/recovery tests and Low budget guard with three B1 round trips and both desk-swipe orientations passed.

## Phase 34: indexed fender welding without repeated attribute hashes

The parked Pearl's indexed fender sheets have 8,674 position/color vertices referenced by 47,676 triangle corners. Memoize each source vertex's first welded index, retaining Three's position quantization, RGB8 equality and first-occurrence index order. Unexpected attribute layouts and geometry metadata use the original generic weld. Exact Low and full-detail closed/open mesh hashes and pinned importer output match the previous source. The unit regression covers all 256 normalized color bins, position bin boundaries, repeated indices and metadata fallback.

Windows Node 22.23.5 paired Low body builds (seven samples each, reverse order for the second run) gave median 286.71 to 240.87 ms (16.0% lower), and 303.82 to 242.81 ms (20.1% lower). All 14 candidate runs were faster. Repeat using `node --expose-gc scripts/pearlSurfaceProfile.mjs /path/to/baseline`.

In a 4x CPU-throttled Chromium software-WebGL Low phone round-trip ABBA comparison, mean cold entry handler time was 2696.5 to 2372 ms, and the body preparation stage was 1189.5 to 1122.5 ms. Mean warm entry handler time was 1859.75 to 2005.75 ms and body stage 950 to 985.75 ms. A preceding ABBA without the stage timer gave cold 2633 to 2684 ms and warm 2018.75 to 2002.25 ms. Thus the isolated generator improvement is reliable; whole-browser entry latency improvement is not established. The handler timer excludes the first draw. These are not mobile FPS measurements. Use `PROFILE_TRIPS=1 PROFILE_ENTRY_TIME=1 PROFILE_CPU=4 PROFILE_DEVICE=phone PROFILE_QUALITY=low` with the profiler.

Rejected desk trials: conditional furniture fibre texture reads at 8x fixed Low software-WebGL gave portrait mean FPS 38.76 to 39.12 but landscape 39.82 to 42.67 with higher portrait p95 (49.85 to 52.25 ms). Reusing panel projection intermediates matched 1,024 poses and improved isolated projection math by about 22-23%, but the actual monitor CPU stage rose from 0.50 to 0.53 ms portrait and 0.50 to 0.66 ms landscape. Neither mixed result justified changing the shipped desk path.

Local verification: 470 unit tests, production build, four targeted Chromium interaction/recovery tests and Low budget guard with three B1 round trips and both desk-swipe orientations passed.

## Phase 33: exact immutable tube-path preparation

Pearl's parked tubes never modify their path after construction. Use an immutable polyline with the same 200-sample segment-length arithmetic as Three's LineCurve3, retaining the original cumulative-length interpolation including duplicate points and endpoints. This avoids allocating hundreds of temporary vectors and per-segment tables, and uses binary search over cumulative distances. The importer generates the new path automatically. Unit coverage compares length, points, arc-length mapping, complete TubeGeometry attributes and triangle indices against Three's CurvePath.

Windows Node 22.23.5 alternating paired Low body preparation (seven warm measured pairs per run): median 316.25 → 304.15 ms (3.8% lower), reverse order 340.64 → 313.04 ms (8.1% lower), final extracted helper 322.63 → 295.75 ms (8.3% lower). All 21 candidate samples were faster than their paired baseline. Exact SHA-256 hashes matched all Low and full-detail closed and open vehicle meshes and poses. The pinned Pearl reimport produced a byte-for-byte match. These are warm CPU preparation measurements, not end-to-end first visit or mobile FPS.

Rejected trials: conservative seated chair culling removed one draw and 1,212 triangles, and improved landscape pan in two 8× software-WebGL blank-monitor samples (48.60 → 55.49 mean FPS), but portrait fell 44.52 → 42.63 and CPU time increased. Coarse chair bounds failed to recover portrait performance or reliably eliminate the draw. Both were rejected. Exact alternative flat-normal calculation was slower (318.82 → 330.93 ms); skipping old normal transforms (329.88 → 326.05 ms) and simply caching the original CurvePath lengths (324.95 → 323.18 ms) gave small mixed results and were not adopted.

Local verification: 469 unit tests, production build, four targeted Chromium interaction and recovery tests, and Low render-budget guard with three B1 round trips and both desk-swipe orientations passed.

## Phase 32: less CPU allocation during RAV4 preparation

Reuse one coordinate triple during synchronous surface baking. Skip identity deformation for the central cabin and untouched nonpaint loops, and assign packed color bytes directly. The original topology, shape formulas, normals, textures, paint and panel articulation remain unchanged. The importer reapplies these changes and the previously shipped mirror capture budget and target LOD.

Two alternating paired Node 24.24.0 benchmarks (two warmups, seven measured Low vehicle-body builds per checkout, GC outside timing) gave median 471.52 → 453.11 ms (3.9% lower), then 502.26 → 478.47 ms (4.7% lower) with reversed order. All 14 paired candidate measurements were faster. The Windows Node 22.23.5 revalidation independently gave 332.92 → 319.85 ms (3.9% lower median). Do not compare absolute times across platforms. SHA-256 hashes of mesh attributes, indices, metadata and poses matched the previous Low and full-detail body, both closed and with panels open, on both platforms. Low retains 206 meshes, 489,639 vertices and 459,152 triangles before render LOD. This measures CPU body preparation, not total B1 load or real-device FPS.

Repeat: `node --expose-gc scripts/pearlSurfaceProfile.mjs /path/to/earlier/checkout`. The pinned Pearl source revision afc98a1ac2d6388fe8bbbede7240026dcc99cf29 was reimported on Windows and generated a byte-for-byte match. The CPU split diagnostic also accepts CRLF worktrees; a regression explicitly compares LF and CRLF instrumentation. The prior Windows test failed on both the baseline and candidate before the fix. Full 468 unit tests and production build passed on Windows. Earlier Linux validation passed the same unit suite, production build, four targeted Chromium interaction/recovery tests and the Low render-budget guard (three B1 visits and seated swipes in both orientations).

## Phase 31: portfolio compatibility without optional browser APIs

The one-time monitor cursor animation and standing-to-desk fade fail open when Web Animations is missing or throws. The two leaf focus targets (canvas and iframe) fall back to preserved tabindex, aria-hidden and pointer-event blocking when native inert is unavailable. Modern browsers keep the native behavior. A Chromium mobile test disabling both APIs and explicitly allowing animation verified monitor opening, reader zoom in/out and stand/sit without page errors. This is compatibility coverage, not an FPS change.

The opt-in `PROFILE_CPU_SPLIT=1` stress profiler separates CPU submission stages, including nested room and outdoor draws. In an integrated Low diagnostic (8× CPU throttle, 96 measured frames per view, software WebGL, portfolio replay, adaptive resolution), the seated pan stages were:

| Mean CPU ms | Portrait | Landscape |
| --- | ---: | ---: |
| Whole frame submission | 14.94 | 13.08 |
| Main draw (includes room/outdoor) | 10.12 | 8.73 |
| Room render (includes transforms) | 8.92 | 7.61 |
| Outdoor render | 0.79 | 0.72 |
| Room transforms | 0.56 | 0.59 |
| Visibility | 1.71 | 1.61 |
| Controls | 0.42 | 0.43 |
| Monitor projection | 0.65 | 0.84 |

The nested rows overlap. Both swipes averaged 110,740 drawing-buffer pixels. The results identify CPU submission cost, not GPU time or iframe composition; the 18.8/22.99 FPS wall-clock samples are host software-rendering diagnostics, not physical-device measurements.

The shoreline deferral experiment was not adopted. It removed 72 of 72 normal shoreline classification passes in each fixed Low swipe at the same average triangles, draw calls and image dimensions. Portrait FPS was 15.04 → 15.19, but CPU frame submission time worsened (7.23 → 8.04 ms) and p95 wall time rose (109.2 → 114.5 ms). Landscape FPS was 18.12 → 18.74 and p95 improved (101.3 → 91.6 ms). This mixed single comparison did not justify the extra state and restoration complexity.

An exact finite-range kitchen spotlight omission for static desk Lambert batches was also rejected. At 8× adaptive Low, same 110,740 mean pan pixels, portrait FPS 20.89 → 20.32 and p95 92.6 → 86 ms; landscape FPS 22.16 → 22.46 and p95 82.1 → 95.1 ms. The mixed tails and slower portrait stationary sample did not justify extra shader variants.

Extending only Safe Mode’s opaque depth ordering to mobile Low was not adopted either. An 8× adaptive comparison at the same 110,740 mean pan pixels produced 19.83 → 20.09 FPS portrait and 22.18 → 23.07 landscape, but landscape p95 rose 87.9 → 91.7 ms. These small, single-pair changes did not establish a consistent win.

Verification: 468 unit tests and production build; the dedicated mobile Chromium compatibility regression passed, and the opt-in stage profiler completed both orientations without errors.

## Phase 30: lower resident geometry count in B1 on Safe mobile

Safe touch devices release GPU geometry allocations belonging to the hidden waterfront on B1 entry. Source geometry arrays, texture storage and shader programs stay in memory; Three uploads any required buffers when the user returns. The apartment, controls and scene state are retained. Manual Low, Medium, High and non-touch devices retain their previous warm geometry policy.

In three direct desk/B1 round trips before warming the apartment, the garage resident geometry count was 137 → 121. After the full apartment guard walkthrough it was 256 → 213 across all three trips, with the same 73 textures, 92 programs, initial bay calls and triangles. The return desk held 129 instead of 156 resident geometries, and all repeated swipe and resource ceilings passed. First return step ms (one software render with `gl.finish`, not total interaction latency) measured 24/5/6 before and 24/6/6 after the warmed walkthrough. The small cold run had a single 18 ms return instead of 8 ms. Reupload time on real mobile hardware can vary. Geometry counts are not a measure of physical VRAM bytes.

Reproduce with `PROFILE_GUARD=1 PROFILE_TRIP_TIME=1 PROFILE_TRIP_COUNT=3 PROFILE_QUALITY=ultra-low node scripts/profile.mjs /path/to/checkout`.

Integrated verification: 465 unit tests, production build, five targeted Chromium interaction/recovery tests, and three-trip Safe, Low and Medium resource guards passed. WebKitGTK software WebGL 2 completed desk-to-B1-to-desk in Safe (simulated coarse pointer) and Low with zero recorded WebGL or runtime errors. This is engine coverage, not a physical iOS device test.

The separate seated Low severe-resolution experiment was rejected: 8× throttling did not reach the new 50% scale, and at 16× it reached 50% during pan but produced essentially flat average FPS (portrait 12.00 → 12.06; landscape 13.41 → 13.65), with a blurrier view and mixed stationary results. Those samples are diagnostic, not a physical-GPU stress model.

## Phase 29: lower-cost B1 surface shading

On Low and Safe the rough concrete and epoxy use the existing calibrated studio hemisphere approximation instead of the full specular and diffuse environment atlas lookups. The epoxy reuses its middle-frequency aggregate sample for fine grain. Painted lines, wall fixtures, contact masks, car and lamp reflections, body paint, glass and Medium/High shading stay unchanged.

Two independent AB/BA paired runs per isolated shader change, 4× CPU-throttled Chromium/SwiftShader, 72 frames per view, local portfolio replay. The medians (two runs per build) below show the diagnostic wide pan improvements; the concrete change was compared to the Phase 26 trim baseline, then epoxy to the concrete candidate.

| Isolated change | Orientation | FPS | Frame p95 (ms) | Mean buffer pixels |
| --- | --- | ---: | ---: | ---: |
| Concrete | Portrait | 21.55 → 25.23 | 93.70 → 78.50 | 96,515 → 96,515 |
| Concrete | Landscape | 13.80 → 15.18 | 117.05 → 79.55 | 82,290 → 82,290 |
| Epoxy | Portrait | 23.64 → 24.60 | 81.90 → 88.15 | 110,740 → 110,740 |
| Epoxy | Landscape | 12.97 → 14.84 | 107.00 → 95.60 | 82,290 → 82,290 |

Fixed Low screenshots at the bay, column and elevator show slight concrete tone and aggregate texture changes, while the floor markings and soft lamp/car reflections are retained. The concrete landscape close-side result was effectively flat and tail latency worsened. Epoxy's landscape stationary bay was 14.43 → 15.96 FPS, with p95 100.5 → 74.6 ms at 82,290 pixels; the portrait wide pan p95 worsened. The separate experiments cannot be added into a real-device FPS claim. Reproduce using the adaptive B1 profiler documented below.

## Phase 28: cheaper B1 mobile mirror refreshes

Use the existing render-only vehicle index LOD during actual Low/Safe mirror captures. Cached mirror frames do not swap anything; restore the original geometry even if a capture throws. Open panels, engine detail, picking geometry, capture frequency and target resolution retain their existing behavior. High and Medium mirrors are unchanged.

Forced mirror invalidation at fixed portrait poses, Low (320 × 692 main buffer), Chromium software WebGL. The offscreen triangle counts below sum all mirror passes over eight frames; the number of passes, texels and draw calls is identical.

| View | Captures | Earlier triangles | Candidate triangles | Reduction |
| --- | ---: | ---: | ---: | ---: |
| Side | 1 | 381,182 | 220,762 | 42.1% |
| Liftgate | 3 | 1,260,107 | 728,441 | 42.2% |
| Driver/passenger wing (each) | 3 | 1,172,489 | 681,929 | 41.8% |

The side and rear results repeated in a second trace. Matched Low screenshots at both wings, side and rear showed no obvious change. This measures offscreen geometry work, not a real-device FPS improvement. Reproduce with `PROFILE_GARAGE=1 PROFILE_B1_MIRRORS=1 PROFILE_DEVICE=phone PROFILE_QUALITY=low node scripts/profile.mjs /path/to/checkout`.

## Phase 27: recover from an interrupted Auto startup

A tab that is restored with its session storage after an abrupt startup exit can temporarily start Auto at the smallest render tier with the existing emergency resolution ceiling (68% of that tier). The marker expires after 30 minutes, clears on a successfully submitted first frame or normal navigation, and does not change the saved graphics choice. Explicit Low/Medium/High/Safe selections never force a different tier. Auto can recover normally through its existing governor. This cannot detect process exits that discard session storage, guarantee crash prevention, or diagnose a particular iPhone failure.

## Phase 26: simpler opaque trim lighting in B1 Low

Use the already existing Safe-mode hemisphere approximation for opaque batched trim on Low as well. Only the trim's PMREM texture lookups are replaced; Pearl paint, glass, lenses, chrome badges, direct lighting, geometry and picking remain unchanged. Medium and High retain their previous lighting. Paired Low screenshots at the nose and side show slightly softer trim reflections.

Two paired adaptive runs (AB and BA order), 72 measured frames per view, 4× Chromium CPU throttle, software WebGL, local portfolio replay. The same side-sweep geometry, calls and main render buffer were submitted in every sample.

| Close side pan | Earlier FPS | Candidate FPS | Earlier p95 (ms) | Candidate p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Portrait | 9.97 | 12.63 | 152.75 | 120.00 |
| Landscape | 8.33 | 10.16 | 159.20 | 127.55 |

Values are medians of the two runs per build. Stationary bay and wide bay pan were mixed or modestly better. These are diagnostic software-rendering results, not physical phone FPS. Repeat with `PROFILE_STRESS=1 PROFILE_ADAPTIVE=1 PROFILE_GARAGE_ONLY=1 PROFILE_QUALITY=low PROFILE_CPU=4 PROFILE_FRAMES=72 PROFILE_SITE=/path/to/portfolio-fixture node scripts/profile.mjs /path/to/checkout`.

Verification for Phases 26–27: 462 unit tests and production build; eight Chromium regressions covering first visit, legacy dialogs, context loss, rapid mobile panning, B1 return and interrupted Auto startup. Low, Safe and Medium render guards passed, and production WebKitGTK Low and recovered-Auto walkthroughs completed the apartment/B1 round trip without page or GL errors. The emergency-resolution recovery test was repeated after its final adjustment.

CI: split the complete browser suite into two single-worker shards on independent runners, because the previous single job approached its 18-minute limit. The publish job requires the unchanged unit/build gate and both browser shards. Local `--list` verifies 18 + 17 disjoint tests exactly match the unsharded 35-test suite. No browser test is dropped.

The nearby-cat pose pacing and slower compact panorama refresh experiments did not show consistent pan FPS improvements and were left out. A grouped B1 culling experiment was exact across 768 sampled poses but did not materially reduce CPU time.

## Phase 25: WebGL2 browsers with older runtime APIs

Use native dialogs where available. A small fallback supplies an accessible backdrop, keyboard focus containment, Escape/submit behavior and focus restoration for the intro and settings when native dialog methods are missing. A non-enumerable Array.at fallback is installed only where that native method is absent; it is required by several apartment and B1 generators. The normal graphics startup and previously saved quality mode are unchanged. WebGL 2 is still required.

Verification: 459 unit tests, production build, five targeted Chromium browser regressions (including missing native dialog and Array.at, first-visit Safe Mode, garage entry/return, fullscreen and orientation handling), and three WebKitGTK software-WebGL walkthroughs (Safe, Auto and simulated missing APIs). All three WebKit runs reached the desk, B1 and the desk again without page or GL errors. These exercise browser-engine behavior, not physical Safari or iOS hardware.

## Phase 24: faster B1 render LOD preparation and memory accounting

The vertex-cluster representative lookup uses a bounded typed open-addressed hash table in place of boxed Map keys. Full safe-integer keys are compared, so collisions do not change the output. Large future models and failed scratch allocations preserve the original geometry. Diagnostics also count registered inactive index buffers, sharing attributes only once and dropping released variants from estimates.

In the actual RAV4 and wheel fixture, the earlier and newer algorithms produced byte-identical index arrays for all 65 swapped meshes (527,798 original triangles; 265,689 render triangles). Alternating seven measured preparation runs after two warm-ups, Node 24.24.0 with GC outside the timed interval, median preparation was 64.73 → 50.65 ms (22% lower); one candidate sample was 97.9 ms. This measures only LOD preparation on the test host, not total garage entry time or frame rate. Both use temporary scratch memory; neither adds a persistent vertex buffer.

Repeat with `node --expose-gc scripts/lodProfile.mjs /path/to/earlier/checkout`.

Phases 23–24 verification: 457 unit tests, production build, three targeted browser regressions (memory overlay, context loss and recovery, 4× CPU throttled desk/garage swipes), and Low, Safe, Medium rendering guards passed locally.

## Phase 23: pressure-sized seated skyline panorama

Under sustained pressure at drawing-buffer areas below 145,000 pixels, temporarily render the rapid-turn panorama at 512×160 (Low) or 512×128 (Safe), instead of 768×240 or 768×192. This is 56% fewer capture pixels; leave the reduced tier below 180,000 pixels to avoid reallocations near the boundary. The optical frustum is unchanged, and the sharp cropped view returns at rest. The room, monitor, High/Medium and unconstrained captures are not degraded. The 19 window-cache tests include fast turns in both orientations, complete ray coverage, allocation hysteresis, return to crop, and failure recovery.

A 72-frame adaptive Low software-rendered diagnostic with 4× CPU throttling (same as Phase 22):

| Pan | Phase 22 FPS | Phase 23 FPS | p95 (ms) | Mean main buffer pixels |
| --- | ---: | ---: | ---: | ---: |
| Portrait | 20.69 | 23.86 | 118.0 → 98.3 | 116,486 → 110,740 |
| Landscape | 28.79 | 27.91 | 74.3 → 71.6 | 110,740 → 110,740 |

Portrait is faster in this run, landscape has slightly lower average FPS but improves the slowest frames. Portrait governor behavior differs slightly between runs. Paired stressed ±0.68 radian screenshots show slightly softer distant building detail with intact framing, interior and monitor. Use `PROFILE_PAN_SHOTS=/path/to/prefix` with the adaptive stress workload to capture both orientations after each measurement (not included in the measured interval). This is a deliberate lower-tier fidelity trade-off, not a demonstrated physical phone FPS gain.

## Phase 22: seated opaque PC chassis

The exact conservative seated subset now includes the opaque PC chassis. The same source attributes, glass, fans, interaction surfaces, original walking geometry and secondary camera geometry are retained. In five seated views the combined opaque geometry fixture submits 34,290 instead of 77,376 triangles (56% fewer); nearest intersections remain identical across 14 sampled poses. A 96-triangle angular block balances CPU range checks and fine-grained trimming.

Repeat 72-frame adaptive Low diagnostics, same 4× CPU throttle and software rendering as Phase 21:

| Pan | Phase 20 FPS | Phase 22 FPS | p95 (ms) | Mean triangles |
| --- | ---: | ---: | ---: | ---: |
| Portrait | 22.60 | 24.04 | 131.9 → 89.5 | 47,384 → 42,723 |
| Landscape | 28.02 | 28.53 | 87.1 → 74.8 | 33,106 → 33,609 |

Portrait mean frame CPU time fell from 8.18 to 7.27 ms; landscape was essentially unchanged (5.48 to 5.59 ms). Adaptive portrait buffers averaged 117,635 versus 115,337 pixels; landscape buffers stayed at 110,740. The earlier 18-triangle block candidate had mixed results and was not retained. Rendering timings vary by run, scene animation, and governor behavior; no device-specific FPS improvement is established.

## Phase 21: adaptive workload measurement

The deterministic rapid-pan stress runner can now feed the previous real wall-clock callback interval into the governor rather than injecting a fixed 55 ms sample. It signals active panning, retains the same three-sweep camera route, reports the mean/minimum/maximum render-buffer pixels, tier, pressure-relief frames and mean resolution scale. The fixed mode remains unchanged. A browser-free regression verifies the preceding wall interval reaches the governor and that panning stays marked active throughout the sample.

The following isolated run compares Phase 12 (`952d43c`) and Phase 20 (`127b4bf`) with 4× Chromium CPU throttling, SwiftShader, 48 measured + 12 warm-up frames per pose, Low pinned, fixed forecast, a local portfolio replay and adaptive resolution enabled:

| View | Phase 12 FPS | Phase 20 FPS | Phase 12 p95 (ms) | Phase 20 p95 (ms) | Mean pixels (12 → 20) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Portrait desk | 21.48 | 24.64 | 66.2 | 61.4 | 212,442 → 220,821 |
| Portrait deskPan | 23.44 | 22.33 | 93.1 | 95.0 | 122,806 → 124,530 |
| Portrait bay | 9.08 | 12.96 | 141.2 | 96.9 | 110,740 → 82,290 |
| Portrait bayPan | 19.50 | 24.25 | 109.1 | 90.5 | 110,740 → 82,290 |
| Portrait sidePan | 7.10 | 9.57 | 217.6 | 174.3 | 110,740 → 82,290 |
| Landscape desk | 22.93 | 20.75 | 69.3 | 74.0 | 110,740 → 110,740 |
| Landscape deskPan | 27.31 | 28.07 | 75.0 | 66.1 | 110,740 → 110,740 |
| Landscape bay | 11.26 | 13.92 | 110.5 | 81.2 | 110,740 → 82,290 |
| Landscape bayPan | 10.50 | 13.38 | 117.2 | 89.0 | 110,740 → 82,290 |
| Landscape sidePan | 5.53 | 8.06 | 238.3 | 157.8 | 110,740 → 82,290 |

B1 reaches 50% pixel scale in the candidate, compared with 58% before (82,290 vs 110,740 mean pixels, about 26% less pixel area). The portrait bay pan improves 24% and the landscape bay pan improves 27%; the landscape close-side pan improves 46%. These single-sample software-rendered diagnostics demonstrate reduced workload but do not establish mobile hardware FPS. Seated desk results remain mixed. The earlier fixed-pixel comparison omits the adaptive reduction entirely. More aggressive work on the seated view follows.

Repeat with the same Chrome executable and fixture in both checkouts:

```sh
PROFILE_STRESS=1 PROFILE_ADAPTIVE=1 PROFILE_QUALITY=low PROFILE_CPU=4 \
  PROFILE_FRAMES=48 PROFILE_SITE=/path/to/portfolio-fixture node scripts/profile.mjs /path/to/checkout
```

## Phases 13-20: skyline, garage and slower mobile devices

- **13:** Lower tiers share the original packed vertex attributes and keep a render-only simplified element buffer for eligible rigid vehicle surfaces. Preserve exact picking, paint boundaries and open-panel detail. Pressure also bounds the seated panorama and simplifies distant facade shading.
- **14:** A spatial tree rejects missed parked-car picker runs instead of scanning each run. Camera drags defer speculative prompts; taps and keyboard interactions still query the exact surfaces. A synthetic 6,000-ray / 1,024-run workload returned the same 2,232 hits in 3.37 ms versus 72.28 ms for linear iteration. This measures the picker algorithm, not end-to-end FPS.
- **15:** Low uses the same late opaque waterfront reprojection as Safe. The room's depth buffer rejects concealed background pixels before glass is composited.
- **16:** On mobile Low/Safe, the first B1 visit begins at no more than 82% preset scale. Separate learned room scales persist within a visit. In Safe or Low B1, eight consecutive >75 ms active frames may lower the floor to 50% unless the available GPU timing indicates CPU-bound work.
- **17:** Static vehicle crop ranges remain active with panels open; moving panel details and the exact picker are not cropped by the closed body.
- **18:** Low/Safe refresh at most one dirty vehicle mirror per frame. The renderer's original target and mesh visibility are restored even if a capture fails.
- **19:** Resting Safe and pressured Low phone views use a 20 Hz idle budget. The controls dialog uses 15 Hz and is not a governor workload. Input wakes the renderer immediately.
- **20:** Add portrait and landscape 36-frame B1 pan limits, tighter low-tier geometry ceilings and repeated apartment/garage memory checks. Context recovery registers inactive render LOD geometry for disposal along with its shared vertex attributes, preventing stale GL listeners from surviving a context restore.

The first-visit setup runs before WebGL allocation. It offers Auto and Safe, remembers the selected graphics preference, and skips the setup for explicit quality/debug/deep-link visits. Phase 25 adds a fallback for browsers without native dialog support. The hallway update adds a woven runner and framed original landscape using a small shared matte atlas, with no plant or added collision obstacle.

### Phase 13 fixed-workload comparison

Same 4× Chromium/SwiftShader CPU throttle, Low tier, deterministic weather, local portfolio replay, fixed 390 × 844 and 844 × 390 buffers, 12 warm-up and 24 measured frames per view. The profiler injects a sustained 55 ms pressure signal and repeats three ±0.85-radian pan cycles. Numbers below compare Phase 12 against Phase 13 using the same harness. FPS and frame intervals describe the host software-rendered workload, not a specific Android or iOS GPU.

| View | Phase 12 FPS | Phase 13 FPS | Phase 12 triangles | Phase 13 triangles |
| --- | ---: | ---: | ---: | ---: |
| Portrait desk pan | 14.63 | 15.85 | 44,878 | 44,878 |
| Portrait bay | 5.68 | 6.49 | 470,421 | 287,210 |
| Portrait bay pan | 10.17 | 10.72 | 135,309 | 89,506 |
| Portrait close side pan | 3.60 | 4.30 | 279,631 | 166,302 |
| Landscape desk pan | 17.57 | 17.05 | 38,143 | 38,143 |
| Landscape bay | 6.61 | 7.02 | 493,139 | 309,928 |
| Landscape bay pan | 6.43 | 7.42 | 487,294 | 304,158 |
| Landscape close side pan | 3.24 | 3.13 | 445,967 | 257,109 |

The car's average submitted triangles fall about 34-42% across these poses, but frame-rate results are mixed, particularly at the close side view. Targets differ by view and this is a single sample per revision. No 10 FPS gain on actual older phones is established.

### Phase 20 deterministic guards

All three quality presets pass the expanded rendering checks. Low measured 287,210 triangles in the initial bay and Safe 256,974. Across the identical 36-frame pan route, peak triangles were 215,817 portrait and 306,975 landscape in both lower presets. Three consecutive B1 returns retained a stable object/texture count after warm-up without re-downloading the level module. Medium retains the full higher-detail vehicle. The guard controls geometry and resource ceilings; it is not a mobile GPU timing test.

### Phase 20 fixed-buffer follow-up

Same Phase 13 diagnostic harness, after the subsequent optimization and recovery work:

| View | Phase 12 FPS | Phase 13 FPS | Phase 20 FPS | Phase 20 p95 (ms) | Phase 20 triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Portrait desk | 20.45 | 18.49 | 17.38 | 87.4 | 19,798 |
| Portrait deskPan | 14.63 | 15.85 | 14.83 | 136.9 | 44,878 |
| Portrait bay | 5.68 | 6.49 | 6.00 | 202.2 | 287,210 |
| Portrait bayPan | 10.17 | 10.72 | 10.76 | 163.2 | 89,506 |
| Portrait sidePan | 3.60 | 4.30 | 3.80 | 398.5 | 166,302 |
| Landscape desk | 13.71 | 15.72 | 13.93 | 111.5 | 44,189 |
| Landscape deskPan | 17.57 | 17.05 | 16.87 | 112.1 | 38,143 |
| Landscape bay | 6.61 | 7.02 | 6.46 | 184.8 | 309,928 |
| Landscape bayPan | 6.43 | 7.42 | 6.26 | 181.4 | 304,158 |
| Landscape sidePan | 3.24 | 3.13 | 3.71 | 332.2 | 257,109 |

The fixed-buffer results are mixed. The geometry savings are preserved, but several short timing samples are slower than Phase 13; the landscape close side pan is faster. This trace intentionally fixes the resolution, uses a synthetic pressure signal, holds the low quality preset, and wakes every frame. It therefore excludes the Phase 16 adaptive garage pixel reduction and Phase 19 resting cadence. The panel-open culling change is likewise not exercised by these closed-car views. Do not infer a real-device FPS gain from these samples alone. An adaptive trace and longer repeated desk samples are the next measurement priorities.

Verification: 452 unit tests, production build, 33 Chromium browser regressions (including forced WebGL loss/recovery on both floors and the touch rapid-pan workload), and deterministic Medium / Low / Safe rendering guards all passed locally.

## Phase 12: older phone budgets and browser recovery

Phase 11 established that the seated lens exposes more geometry and outdoor redraws than standing at the same desk. Phase 12 extends the exact seated furniture and garment ranges to mobile Low (the full geometry remains for picking, reflections, shadows and walking). Under sustained pressure Low uses the existing compact screen mask, lighter hammock detail during swipes and slower panoramic refreshes; Safe Mode also holds distant captures longer. Room/monitor inputs remain live. Eight consecutive frames above 45 ms trigger temporary relief instead of waiting for a full percentile window. A steady 30 Hz cadence and isolated dropped frames do not trigger it. Manual Low/Safe presets remain pinned; Auto can still change tier. Idle preparation yields while constrained.

B1 receives the same governor signal. Opaque closed-car clipping is exact in Low/Safe and available to constrained Auto Medium; open panels, shared wheels, transparent batches and the full-resolution picker retain their existing behavior. Low uses depth-first opaque shell ordering and, only under pressure, reduces distant tiny fitting detail sooner and drops discretionary exhaust vapor. Close panel inspection, paint, lighting and mirrors remain intact. Mobile drawing-buffer scale is learned independently for B1 and Floor 38, so returning from B1 restores the previously learned apartment scale rather than inheriting the garage's pixel budget.

Optional compressed material loading has a shared 12-second deadline; a missing browser API, blocked decoder or late result falls back to locally generated maps without interrupting startup. On cancellation, close the decoder and dispose partial or late textures. Resize falls back to the window event if ResizeObserver is unavailable. Broken GPU timer queries disable telemetry for that context, not rendering. Context loss still preserves room and controls; repeated loss within 60 seconds selects Safe Mode and caps the Auto mobile buffer at 68% of its preset (or the already smaller scale), without overwriting the saved preference. A context that has not restored after 12 seconds offers a reload/portfolio message; later restoration can still succeed. WebGL 2 is still required.

### Fixed workload comparison

Compared with Phase 11 commit `41a1358`: Chromium/SwiftShader, 4× CPU throttling, fixed 390 × 844 and 844 × 390 Low buffers, local replay of the portfolio site, fixed weather. Each view ran 12 warmup and 24 measured frames. The profiler advances the simulation at 30 Hz, injects the same sustained 55 ms sample into the governor on both revisions and holds the pixel scale to isolate geometry/pressure relief. Rapid pan uses three ±0.85 rad cycles. FPS is wall-clock elapsed, triangles include all passes. One run per revision; this is a diagnostic sample, not a hardware benchmark.

| View | Phase 11 FPS | Phase 12 FPS | Phase 11 triangles | Phase 12 triangles |
| --- | ---: | ---: | ---: | ---: |
| Portrait desk | 18.38 | 20.67 | 35,870 | 19,798 |
| Portrait desk pan | 13.23 | 14.17 | 67,258 | 44,878 |
| Portrait bay | 5.42 | 5.64 | 479,117 | 470,421 |
| Portrait bay pan | 8.69 | 9.65 | 137,483 | 135,309 |
| Portrait close side pan | 3.43 | 3.52 | 312,253 | 279,631 |
| Landscape desk | 12.24 | 14.50 | 77,067 | 44,189 |
| Landscape desk pan | 15.29 | 17.99 | 67,981 | 38,143 |
| Landscape bay | 6.13 | 6.40 | 501,835 | 493,139 |
| Landscape bay pan | 6.16 | 6.27 | 496,076 | 487,294 |
| Landscape close side pan | 2.96 | 3.12 | 472,161 | 445,967 |

Desk pans submit 33–44% fewer triangles. The slower portrait tail is not eliminated: p95 in the short portrait pan sample was 121.3 → 132.6 ms, versus 107.4 → 94.4 ms in landscape. The close RAV4 view remains the most expensive, and small garage timing changes are within likely run-to-run variance. No physical K51, iPhone or guaranteed 10 FPS gain is inferred. The fixed buffer comparison excludes additional dynamic pixel reductions. The temporarily softer or lower-rate distant view and missing fine fittings/exhaust under pressure are deliberate, limited tradeoffs.

A second diagnostic used 48 measured frames per desk view, with the same replay, throttle, fixed buffers and pan amplitude (`PROFILE_DESK_ONLY=1 PROFILE_FRAMES=48`). It ran during separate UI regression work, so shared host/scheduling variability is possible:

| Rapid pan | Phase 11 FPS | Phase 12 FPS | Phase 11 p95 (ms) | Phase 12 p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Low portrait | 9.26 | 12.01 | 212.0 | 151.2 |
| Low landscape | 10.45 | 15.22 | 185.2 | 108.1 |
| Safe portrait | 13.34 | 13.91 | 135.4 | 133.3 |
| Safe landscape | 16.67 | 14.45 | 81.5 | 118.9 |

The Low geometry reduction repeats (72,324 → 46,923 triangles in portrait and 70,626 → 37,910 in landscape). Safe Mode already had the seated subsets in Phase 11; the new paths focus on reliability and relief. Because the Safe timings were mixed, repeat the Safe comparison after the other browser workloads finish. With the same 48-frame trace, portrait pan improved 18.18 → 20.49 FPS (p95 93.5 → 86.5 ms), landscape 21.95 → 24.66 FPS (p95 72.5 → 78.4 ms). Stationary improved 27.19 → 28.55 FPS portrait and 22.97 → 23.67 landscape at identical triangle counts. The isolated run supports a modest Safe Mode average-FPS gain, but the tail and cross-run variance do not justify a universal frame-time improvement claim.

To repeat against a separate checkout (with dependencies installed), use:

```sh
PROFILE_STRESS=1 PROFILE_PHASE12=1 PROFILE_QUALITY=low PROFILE_CPU=4 \
  PROFILE_FRAMES=24 PROFILE_SITE=/path/to/portfolio-fixture node scripts/profile.mjs /path/to/checkout
```

The normal unit suite verifies the governor, room scale isolation, 30 Hz behavior, optional asset deadline and late-result release, GPU timer failure, recovery timeout, closed/open car ranges and desk visibility across orientation and reflection passes. Browser regressions inject missing optional graphics APIs, a stalled texture worker and actual WebGL context loss. The render guard now runs Low as well as Medium and Safe Mode in CI, including the measured Low landscape peak budget (110,000 triangles) and a 14-capture limit per 48-frame Low sweep. Locally, Safe Mode passed five B1 round trips (155 retained geometries, 58 textures and 66 programs on each return); Low and Medium each passed three round trips with stable retained counts. Every 48-frame Safe Mode/Low swipe kept 48 live room draws, with no additional textures on the repeated portrait path. Chromium passed all 30 browser regressions, including missing APIs, stalled decoding, single and repeated context loss, phone/desktop input, garage navigation and HUD layout. All 440 unit tests and the production build passed. Linux WebKitGTK completed the desk, garage and return with zero GL errors in both ordinary Auto and simulated touch/2 GB/4-core Auto (ResizeObserver disabled). This is an engine smoke check, not a physical iOS or Android test.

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


## Phase 52: avoid redundant narrow skyline culling in seated panorama mode

The Low/Safe touch panorama already evaluates its own expanded camera before a refresh. The apartment frame now defers the narrow shoreline visibility traversal until an actual crop or direct render needs it. Walking, reflection, shadow bake and other apartment visibility retain their existing behavior. No geometry, cache coverage, camera movement or quality preset changed.

ABBA comparison on Chromium/SwiftShader, 8x CPU throttle, Low fixed buffer, 96 pan frames per orientation, blank embedded portfolio: mean narrow/all-visibility stage time fell from 0.745 to 0.530 ms (portrait) and 0.750 to 0.470 ms (landscape). Safe fell from 0.650 to 0.520 and 0.680 to 0.485 ms respectively. Submitted draws and triangles were identical. Four fixed-buffer RGB screenshots at +/-0.68 rad in both orientations had zero differing pixels. At 4x with the actual adaptive governor, Low visibility averaged 0.325 to 0.220 and 0.385 to 0.295 ms, but FPS was mixed (45.65 to 45.12 portrait, 54.48 to 52.96 landscape). These are host diagnostics; the reduced CPU task is reproducible, not an established sustained FPS gain. The tests exercise panorama reuse/refresh, crop fallback, direct rendering, and shadow bake.


## Phase 53: share the fixed-seat and swivel geometry pass

Generate the same two seated index buffers in one vertex/triangle traversal. Keep separate occlusion and facing tests, share the triangle normal and tolerance, and skip the zero-radius projected-normal calculation. No geometry detail, picker, shared attributes, angle ranges or standing/High rendering path changes. A paired Node workload compared the complete SHA-256 signatures of all six desk, hammock and PC chassis index arrays over 24 fresh seat constructions; all matched. The new reference-pass unit test also covers independent 16- and 32-bit index buffers.

Production Chromium/SwiftShader ABBA-BAAB, 390 x 844 touch Low, four fresh contexts per revision and throttle: the median synchronous first-seat construction across all three batches (including angle range setup) was 46.4 to 30.35 ms at 4x CPU, and 93.6 to 73.6 ms at 8x. All 16 loads completed without page errors or GL errors. The improvement is one-time CPU work, not sustained FPS. Run `node scripts/seatIndexProfile.mjs /path/to/baseline` from the candidate checkout to repeat.


### Overnight cumulative check: Phase 12 vs Phase 53

One ABBA pass using the same current instrumentation against the Phase 12 checkout (`952d43c`) and Phase 53 candidate. Chromium/SwiftShader, 4x CPU throttle, Low fixed preset with the real adaptive governor, blank embedded portfolio, 48 measured + 12 warm-up frames per pose and orientation, same deterministic weather and pan routes. Arithmetic means of two runs per revision, not a physical-phone FPS prediction.

| Workload | FPS before | FPS after | p95 ms before | p95 ms after |
| --- | ---: | ---: | ---: | ---: |
| Portrait seated pan | 44.52 | 42.42 | 34.4 | 37.1 |
| Landscape seated pan | 51.26 | 55.23 | 24.25 | 26.0 |
| Portrait B1 bay | 20.31 | 28.08 | 58.85 | 40.0 |
| Landscape B1 bay | 24.10 | 31.99 | 43.6 | 34.15 |
| Portrait B1 pan | 41.20 | 49.82 | 50.1 | 33.5 |
| Landscape B1 pan | 23.13 | 33.45 | 48.75 | 34.45 |
| Portrait close vehicle side pan | 16.43 | 28.44 | 88.25 | 51.3 |
| Landscape close vehicle side pan | 13.83 | 24.47 | 88.35 | 50.8 |

The landscape B1 comparison retained 110,740 mean drawing-buffer pixels while side-pan triangles decreased from 445,289 to 256,447. Portrait B1 pan and side pan rendered more pixels after optimization, not fewer. Portrait desk pan was slightly slower at 4x despite mean triangles dropping from 46,575 to 41,378; landscape improved but the p95 increased slightly. A separate 96-frame 8x desk-only diagnostic measured 32.00 to 33.50 FPS in portrait (mean pixels 197,137 to 209,532) and 38.16 to 40.67 in landscape (187,603 to 185,469), with the candidate CPU split instrumented. Because instrumentation differs, treat that second result as exploratory only. Remaining weakness: browser/room draw submission and embedded monitor composition on constrained phones. No claim of universal +10 FPS or physical K51/iOS process-crash resolution is made.


A further exact player-part frustum experiment replaced per-mesh normalized clip-plane calculations with transformed world-space plane support tests. All visible part masks matched over 240 real seated poses. Median Node timing was approximately 10.42 to 3.33 ms over 8,400 complete passes (well below 0.01 ms per frame saved even before considering browser overhead). Not adopted: the additional custom mathematics did not offer a meaningful end-to-end benefit.


### Auto graphics capability and recommendation audit

The former `initialTier` started touch devices at Medium, penalized a reported four CPU cores, penalized high DPR with an 8192 texture limit, applied an old iOS-version regex, and then fixed Auto's ceiling to the starting tier plus one. A masked iPhone-class profile reporting four cores and 16384 texture size therefore started Low and could never reach High; four cores and 8192 texture size started Safe. The app never queried unmasked GPU identifiers, so "Apple GPU" itself was not the direct condition. The real device's browser telemetry is not available.

`deviceQuality.js` replaces model-name tests with capabilities from the existing WebGL2 context (texture/renderbuffer limits and float color targets), coarse touch/Apple platform and screen hints, and positive/negative CPU and memory hints. The existing `frameBudget` and resolution governors continue to measure the actual scene instead of relying on external synthetic benchmark scores. High-confidence large Apple phone profiles can seed High when the required targets are supported; uncertain Apple hardware seeds Medium and can earn High. Explicitly limited hardware retains Safe protection. DPR no longer subtracts a tier independently; the existing drawing-buffer budget already limits pixel cost. No extra WebGL context, fingerprinting, shader, download, library dependency, or per-frame classifier work was added.

PMNDRS detect-gpu is an alternative for generic 3D apps. Its upstream implementation uses renderer matching and screen pixel counts against benchmark data, including an Apple Silicon desktop fallback, but the upstream project says its benchmark data source stopped updating in December 2025. Its unknown/fetch-failure mobile fallback can still return tier 1. See https://github.com/pmndrs/detect-gpu and https://github.com/pmndrs/detect-gpu/blob/master/src/index.ts. Measuring this application's own scene avoids relying on that external data.

Preference resolution is shared between startup and the graphics menu: a valid explicit URL wins, then onboarding choice or stored manual preference; an invalid URL no longer discards a valid stored preference. Auto's initial tier and ceiling are independently exposed in `#qualityHint` data attributes for local diagnostics, never uploaded. Capability constraints still disable unsupported High/Medium options; interrupted startup and repeated context-loss recovery remain unchanged.

Verification: 498 unit tests, 42 end-to-end tests, 24 compatibility tests passed (9 configured skips). The masked 440 x 956 CSS-pixel, DPR 3, four-core Apple profile with 8192 texture/renderbuffer limits and float color targets reported High in both Chromium and WebKit. Removing float targets correctly reported Low. Saved manual Low and explicit Safe remained pinned. These are browser-emulated capability tests, not physical iPhone performance measurements.
