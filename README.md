# Simulation

Explore my Jersey City apartment in first person. Browse my live portfolio on the curved monitor, meet four tabbies, or watch the Manhattan skyline change with local time and weather.

[Step inside](https://wyu6609.github.io/simulation/) · [Visit my portfolio](https://www.yuwilliam.com/)

Built with Three.js. Characters from [Pearl Garage](https://github.com/wyu6609/pearl-garage) · Weather adapted from [Open-Meteo](https://open-meteo.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).

On mobile, stand up and drag in the bottom left to walk. Drag with your right thumb to look around while moving. Tap **?** to adjust look sensitivity or invert the vertical look direction. Your browser saves these settings.

## Phone and desk

The desk starts on a static screensaver. Click or tap the monitor, or press **Enter** while looking around, to wake it. The camera moves to a closer, fixed view so the next click or swipe goes straight to the portfolio. Click or tap outside the monitor, or press **Esc**, to return to the lock screen and look around while seated. Wake the monitor to resume the same page and scroll position. Use **Stand up** or **F** to leave the chair.

Use **E** or **Phone View** to raise the phone. Browse the portfolio directly on its screen, or choose **Enlarge** for a larger reader. Tap outside the phone or choose **Put away** to return to your previous view. On desktop, **Esc** also puts the phone away. The desk and phone share the same page throughout your session. Press **Z** at the desk or while walking to read the portfolio. Press **Z** again to return to the same view. In Phone View, **Z** toggles **Enlarge** without putting the phone away. While walking, **G** returns you to the desk.

Walk up to the swivel chair or face it from the aisle. **Sit at desk** replaces **Desk View** and **Phone View** while the chair is in reach. Press **F** or tap the prompt to sit down at the sleeping monitor. Walk away to restore both shortcuts.

## Basement garage

Stand up with **F**, walk to the apartment's front door, then face it and press **F** or tap **Enter B1 garage**. You can also [start in B1](https://wyu6609.github.io/simulation/?view=garage). Walk with WASD or the joystick. Look down to see the same fleece and jeans on both floors. The player wears socks in the apartment and the original Nike Air Max from Pearl Garage in B1. Drag to look, then click or tap any of the RAV4's four doors, the hood or the liftgate. Press **G** or tap **Return to Apartment Desk** from anywhere in the garage.

B1 loads on demand. Every arrival starts the hybrid in Park, including the running lights and instrument cluster. Sound requires browser audio permission after a user gesture. The parked RAV4 uses the Original Pearl preset with a generic New Jersey plate, an upright second row and an empty cargo area. The garage does not read saved builds from Pearl Garage. To regenerate the vehicle module, run `node scripts/import-pearl.mjs ../pearl-garage` against [the pinned Pearl Garage revision](https://github.com/wyu6609/pearl-garage/tree/afc98a1ac2d6388fe8bbbede7240026dcc99cf29). Make the parked-car adaptations in the import script so they survive regeneration.

The apartment adapts the four models from Pearl Garage’s liftgate view. The upper pair are Ninja and Shadow, and the lower pair are Loki and Snowball. Their coat profiles, ear shapes, whiskers, iris textures and expressions follow the apartment skeleton for walking, carrying and sleeping.

## Checking performance

At the Jersey City landing, the commuter ferry spends 22 seconds unloading and boarding, sounds its departure horn, then takes 108 seconds across the Hudson. It repeats the stop at the Manhattan terminal and returns. The complete loop takes 4 minutes and 20 seconds of simulation time. Enable sound and interact with the page to hear the horn.

The apartment and garage show separate loading progress. The normal entry loads the apartment only. The B1 module, car and sound clips stay deferred until garage entry. Production builds package the same KTX2 mip chains for direct upload on supported ASTC phones and BC7 desktops, with the regular Basis path available as a fallback.

On a slower phone, open **?** and check **Low-Spec Safe Mode**, or [start in Safe Mode](https://wyu6609.github.io/simulation/?quality=ultra-low). This pins Ultra-low. Uncheck it to restore your prior graphics choice. Auto can temporarily reach the same tier under sustained load. The hint shows when that happens and the checkbox stays available to pin it.

On the first normal visit, a graphics setup offers Auto or Safe Mode before creating the WebGL context. The selection is remembered; explicit quality and diagnostic links skip the introduction. Open **?** and choose **Graphics** to change it later. Auto uses the existing WebGL context and coarse browser hints to select a tier. It never requests an unmasked GPU identifier. A manual selection pins the tier across reloads, with adaptive resolution within that tier. Use `?quality=ultra-low`, `low`, `medium`, `high` or `auto` to override the saved setting for a visit.

| Tier | Phone pixel ratio cap | Sun shadows | Effects | Harbor refresh during slow pans |
| --- | --- | --- | --- | --- |
| 0 · Ultra-low | 0.87 | Baked light and contact masks | ACES | 8 Hz |
| 1 · Low | 1.00 | 512, cached | ACES | 12 Hz |
| 2 · Medium | 1.15 | 1024, cached | ACES and bloom | 20 Hz at native resolution |
| 3 · High | 1.25 | 1024 on phones, 2048 on desktop | ACES, bloom, AO and SMAA | Every frame |

Pinned Safe Mode stays on tier 0. Under sustained pressure it switches distant resting cats and the seated typist from 24 to 12 pose updates per second. It also reduces pedestrian density from 15% to 10%, rain or snow capacity from 220 to 141 on phones, and moving vanity refresh from 20 to 10 Hz. When a cached reflection takes an entire refresh interval, the mirrors can skip the next frame. Interactions, newly exposed glass and the walking camera keep their usual priority. Four seconds of relief prevent rapid toggling. Portrait swipes can use spare space in the same 200,000-pixel waterfront budget to capture more of the approaching skyline.

The HUD stays at CSS resolution. Medium and the lower tiers reproject the waterfront on camera movement and redraw it on fast turns. This image cache covers only the outdoor layer. Interior geometry, window frames and player controls continue to use the current camera. Fewer particles, pedestrians and wake segments reduce work on distant objects. Room lighting stays baked. A change in furniture can invalidate the sun map. On phones, Medium gathers bloom at a quarter of each screen dimension and samples it once per pixel. Medium keeps its reflection probe, High refreshes it on light or weather changes and the lower tiers skip it.

The apartment clips the visible window span through open doorways before drawing the waterfront. In B1, concrete columns mask fully covered objects. Pearl's opaque body panels also mask enclosed parts when all panels are closed. A moving door, hood or hatch restores those parts immediately. Mirrors and picking use their own view of the full car. Low and Safe reuse the outdoor image behind the opaque room depth buffer to avoid shading hidden glass pixels and spread due B1 mirror captures across successive frames. Static car-part crops remain active for closed surfaces when other panels open.

On phones with GPU timing support, Auto and Safe Mode sample the whole frame asynchronously about seven times a second during active use. This protects resolution during moderate CPU slowdowns and reacts earlier to sustained GPU load. Severe slowdowns still trigger the safety limit. The performance panel separates CPU submission time from GPU time when available.

Auto and Safe Mode check the last 90 active frame times twice a second. After sustained pressure (2.5 seconds over 21 ms mean or 32 ms p95) Auto drops a single tier. A steady capped 30 Hz cadence is exempt. Recovery requires 12 seconds of headroom at full resolution, plus a 22-second recovery hold after a downgrade. Auto can rise one tier above its hardware estimate, subject to floating-point framebuffer support. Loading, idle, hidden tabs, reading and resume warm-up are excluded. Manually selected Low and Safe on touch devices cap active draws at about 60 Hz only after eight consecutive fast display callbacks; eight ordinary callbacks remove the ceiling. Auto, Medium and High remain uncapped during input. The phone renderer rests at 30 FPS when idle, or 20 FPS on Safe and temporarily pressured Low. The portfolio loads only when requested from the monitor, phone or reader. The locked desk, controls dialog and uncovered reader share a 15 Hz 3D rendering budget across all tiers. The embedded site scrolls independently. Actual rates depend on the GPU and browser. The 3D experience requires WebGL 2.

B1 keeps the stock Pearl paint, wheels, body and six opening panels. The parked version uses visible brake surfaces and builds the under-hood cover, hybrid lid and filler caps only on first opening. The import omits workshop wiring, fasteners and suspension internals. Lower tiers simplify distant trim and mirror targets. Entering B1 on either low tier also uses fewer segments for small bevels for that session. Lower tiers render locally simplified index buffers for eligible opaque vehicle meshes; full-resolution positions, normals and picking remain available, and opening a panel restores its detailed surface. On phones a first lower-tier B1 visit starts at no more than 82% of the preset pixel scale; repeated severe frame stalls can reduce it to 50% in B1 or Safe Mode, except when available GPU timing indicates a CPU bottleneck. High and Medium retain their original limits. On touch devices, the seated desk, walking view and B1 learn independent scales. A first standing visit inherits the proven desk scale; repeated transitions restore each view's own learned budget. Explicit graphics changes clear all three budgets.

On repeat visits the production build can restore the four cats' meshes, eye textures, picking bounds and animation endpoints from IndexedDB. A second entry stores the kitchen companion and the player's reflected head so a warm apartment visit can skip their worker. The two entries hold about 2.6 MiB and 2.0 MiB of typed arrays plus metadata. Animation, travel and interactions start fresh. Missing or invalid models regenerate independently. See [Phase 10 measurements](PERFORMANCE.md#phase-10-cpu-work-and-repeat-visits).

The 48 m indoor camera and the distant skyline camera use independent depth ranges. Returning to the desk releases the B1 mesh, material, texture and mirror allocations. The JavaScript module stays cached, so a repeat visit rebuilds the parked car without another module download. The apartment keeps its geometry and drops its private reflection and postprocessing targets while downstairs.

Auto can reduce crowds, weather particles and mirror refreshes after one second of sustained slow frames. At full speed the crowd budgets for the four tiers are 15%, 35%, 70% and 100% with family groups kept together. This leaves the selected preset, mirror resolution and close-up models intact. Manual presets stay pinned. Desktop and mobile pixel budgets, mirror timing and the four presets live in `src/renderTiers.js`.

If the browser restores a lost WebGL context, the simulation rebuilds reflections, shadow maps and other GPU resources in the current room. It keeps the player position, graphics settings and door states. The loading overlay remains visible until the browser restores the context.

Run `PROFILE_STRESS=1 PROFILE_SITE=live PROFILE_CPU=4 PROFILE_FRAMES=48 npm run profile` to compare the locked portfolio with and without the iframe visible, a pan across the sleeping desk, the parking bay and a close pass beside Pearl in portrait and landscape. Omit `PROFILE_SITE` for an offline placeholder. See the [Phase 11 measurements](PERFORMANCE.md#phase-11-desk-and-garage-stress-test) for the replay setup and limitations.

Run `PROFILE_GUARD=1 npm run profile` for a scripted Medium walk and three garage visits. Run `PROFILE_GUARD=1 PROFILE_QUALITY=ultra-low PROFILE_TRIP_COUNT=30 npm run profile` for the extended Safe Mode test. The performance workflow checks draw and triangle budgets and compares warmed resource counts after repeated returns. Timings are diagnostic because CI uses a software GPU.

Run `PROFILE_TRIPS=1 npm run profile` to check the first load, repeated B1 entries, E returns, hidden scene draws and WebGL resource counts. The profile harness runs three visits on phone and desktop layouts. Keep the default view when checking round trips. Optionally add `PROFILE_TRIP_TIME=1` to time synchronized draw submissions on entry and return. Add `PROFILE_ENTRY_TIME=1 PROFILE_CPU=4 PROFILE_DEVICE=phone` to the round-trip profile for garage entry handler and vehicle-body preparation timings, excluding the first draw. CPU throttling is diagnostic, not a physical phone benchmark. Add `PROFILE_LOD_CACHE=1` with entry timing to exercise the revisioned garage index cache in the dev profiler and report its preparation time and actual hit status. Production Low/Safe entries cache only render indices and crop offsets; unavailable storage regenerates them normally.

Add `PROFILE_PICKING=1` to `PROFILE_TRIPS=1` to time five exact panel-picking sweeps in the first B1 visit. The result reports action count and a stable action hash; it is picker CPU time, not display FPS.

Use `PROFILE_GARAGE=1` for six basement views (add `PROFILE_B1_MIRRORS=1` to invalidate and count mirror passes, including two close wing views), `PROFILE_COMPANION=1` for five island and typing views, or `PROFILE_NEWPORT=1` for six waterfront views. Set `PROFILE_MEMORY=1` for storage estimates and `PROFILE_QUALITY=ultra-low`, `low`, `medium` or `high` to pin a preset. To regenerate the checked-in mipmapped surface maps, install Playwright Chromium and the Basis Universal encoder, then run `npm run bake:surfaces` with `BASISU` set to the encoder path.


Toggle **Performance overlay** in the controls menu, open [the live performance panel](https://wyu6609.github.io/simulation/?debug=performance) or append `?debug=performance` to a local preview. The optional panel shows tier, effective pixel ratio, FPS, active p95 frame time, GPU time when available, resolution, draw counts, enabled and hidden scene objects, and estimated mesh and texture memory. Object counts precede GPU clipping. Memory estimates exclude driver overhead and internal render buffers. The panel module only loads when requested.

### Safe Mode and cleanup details

| Area | Work saved | Visible trade-off |
| --- | --- | --- |
| Apartment effects | Tier 0 skips the HDR scene target, half-size AO/bloom gather, composite, SMAA edge/weight/blend passes, environment probe and sun shadow passes. Direct ACES shading and baked light remain. | Less reflection, edge smoothing and moving shade. |
| Apartment geometry | Five closed ceiling slabs become five undersides, 60 to 10 triangles. The fixed contact and spill decals use one pass, saving up to 950 triangles per visible pass. Five solid material instances share one finish. Desk and chair share one 64 × 64 contact mask and material. | Overlapping translucent decals can blend slightly differently. Moving glass keeps both sides. |
| Desk textures | On tier 0 the mat goes from 1024 × 432 to 512 × 216 and the R8 keyboard mask from 1600 × 560 to 800 × 280. The monitor and screen input coordinates retain their resolution. | Softer key labels and mat lines. |
| B1 textures and lighting | Tier 0 halves the floor from 1024² to 512² and the signs from 1024 × 512 to 512 × 256. This saves about 6 MiB including mipmaps, with 1.5 MiB of smaller canvas copies in CPU memory. The environment source is 128 instead of 512 wide. Mirror targets use one eighth of their full dimensions. No shadow map or live cube pass is needed in B1. | Softer lane paint, signs and mirrors. B1 releases its resources on exit and rebuilds on re-entry. |
| Pearl | Wheel geometry falls from 156,104 to 116,856 triangles. The showroom engine is built only on opening the hood, about 7,483 triangles instead of 45,000. Distance trim and closed-panel occlusion vary by view. | Less small mechanical detail. Doors, hood and liftgate keep the detailed picking surfaces. Opening any panel suspends the closed-pose occlusion shortcut. |
| Manhattan and the river | Instanced blocks use six triangles instead of twelve. The mobile landmark mesh retains 1,106 of 2,438 triangles facing possible views. Tier 0 uses a 512 × 85 reflection instead of 1024 × 171 on phones and omits the second specular sample. It skips one sky detail sample, reduces facade shading and limits cached harbor frames to 200,000 pixels before rounding. | Softer far windows and reflections. Fast turns refresh immediately. Weather and ferry timing stay live. |
| Street and marine activity | Tier 0 retains all main tree crowns, with 263 of 524 mobile leaf cards before view culling. Pedestrian budget is 15% with family groups kept together. Mobile rain capacity falls from 880 to 220. A typical commuter ferry uses 354, 310 or 214 triangles by distance and tier. The closest shuttle keeps its hull and passengers. | Sparser foliage, people, precipitation and wakes. |

The nine packed KTX2 textures already fit within 1024 pixels and include mip chains. Compatible devices load native ASTC or BC7 blocks. The original KTX2 path remains for other supported formats. Static image changes retain texture identities and UVs. Downgrading does not reset room, camera, appliance or vehicle state. The desktop monitor, hidden objects used for hit tests, collision boxes, hinge transforms and audio state stay independent of render visibility.

See [the phase 3 benchmarks](PERFORMANCE.md) for the before and after measurements and the six-view mirror profile.

Run `npm ci` and `npx playwright install chromium`, then `npm run profile`. The profiler uses fixed weather, a local portfolio stub, a repeatable cat route and seven camera positions. It reports submitted draw calls and triangles per frame, including reflections, for a 390 × 844 touch viewport and a 1440 × 900 desktop viewport. Compare runs using the same browser and drawing buffer sizes. The touch viewport emulates screen dimensions and input. Measuring mobile frame time and battery impact requires a physical phone.

For a real-time walk run `PROFILE_REALTIME=1 PROFILE_CPU=12 PROFILE_GPU=1 PROFILE_QUALITY=ultra-low npm run profile` with Chrome installed. The profiler sets CPU throttling before navigation. It fixes time of day, weather and roaming without replacing browser timers or the animation loop. It drives the phone joystick and look controls for two laps from the desk past the fridge and waterfront to the bathroom and verifies the fridge opens and closes. Each JSON line reports the lap and individual legs. FPS measures completed animation callbacks per second, including stalls. The p95 values are in milliseconds. `long` counts intervals of at least 50 ms and `relief` counts frames with reduced background work. GPU samples are asynchronous and may be absent or delayed. Compare against the same profiler, hardware and throttle. A throttled desktop still uses its own GPU and display.

For walking hitches run `PROFILE_WALK=1 PROFILE_GPU=1 PROFILE_CPU=4 PROFILE_DEVICE=phone PROFILE_QUALITY=ultra-low npm run profile`. This compares first and repeat visits to the kitchen, refrigerator, glass and bathroom. It waits 1.1 seconds at the desk before standing. Times measure CPU submission in milliseconds under Chrome throttling, including any driver stalls. The fixed camera traces do not measure display FPS. `over` counts steps above 16.67 ms and `programs` reports the net change in linked programs.

While materials decode, the app builds the skyline and river. On a cache miss a worker builds the seated character’s face, hair and clothing in parallel and transfers packed buffers to the room. An early turn or unavailable worker uses the local builder. After the first desk frame, idle tasks prepare the kitchen, character, reflected player head, shaders and vertex buffers. A camera turn finishes any visible actor in time for the first pose. Movement can interrupt preparation, so an immediate turn may still cost more than a repeat visit. Ultra-low uses a 256² vanity at up to 20 Hz in motion and a 96 × 192 cabinet mirror. Low uses 320² and 128 × 256. Distant mirrors refresh less frequently and simplify facial detail when the reflection is small. Exposing new glass overrides the refresh limit. The refrigerator light is local to the appliance.

For an adaptive desk/garage workload run `PROFILE_STRESS=1 PROFILE_ADAPTIVE=1 PROFILE_QUALITY=low PROFILE_CPU=4 PROFILE_FRAMES=48 npm run profile`. Unlike the fixed pressure probe, this feeds real callback intervals into the governor and reports mean/min/max drawing-buffer pixels, pressure and tier frames. Add `PROFILE_DESK_ONLY=1` to isolate the desk or `PROFILE_GARAGE_ONLY=1` to isolate B1. Compare the same browser, fixture, throttle and device dimensions; the result is not a physical phone measurement.

For a desk-return resolution replay, run `PROFILE_STRESS=1 PROFILE_ADAPTIVE=1 PROFILE_ZONES=1 PROFILE_QUALITY=low PROFILE_CPU=4 npm run profile`. It trains the desk with deterministic slow callback intervals, simulates a fast standing interval and records the first seated buffer, then times a 48-frame pan. It is not a physical-device workload.

Add `PROFILE_CPU_SPLIT=1` to the desk stress workload for mean CPU submission time by scene stage. Room, outdoor and transform timings overlap their enclosing stages; do not sum those nested values. This opt-in instrumentation is dev-only and does not measure GPU execution or iframe compositing.

Set `PROFILE_DETAIL=1` to identify the largest meshes or `PROFILE_SHOTS=/tmp/apartment` to save comparison screenshots. On a computer with Chrome and WebGL timer queries, `PROFILE_GPU=1` also samples GPU time. This excludes browser compositing and input latency. To compare against another checkout with its dependencies installed, run `npm run profile -- ../other-checkout`.

## Cross-browser regression

After `npm ci`, install the three browser engines with `npx playwright install chromium webkit firefox`. Run `npm run build` followed by `npm run test:compat`. The suite checks first-visit Safe Mode, seated camera input, orientation changes, B1 travel and WebGL2 startup failure on all three engines. Interactive cases explicitly skip if their test host cannot allocate WebGL2; the fallback checks still run. Firefox uses a narrow viewport rather than unsupported mobile emulation. These engine tests do not certify physical iOS or Android devices, GPU drivers, memory limits or thermal performance.

## Hudson view

The skyline and river follow the same Jersey City forecast, local sunrise and sunset as the apartment. Landmark heights use metres. The neighborhoods and distances between landmarks are composed for the view from the apartment. The original painted bands remain available as source artwork and are no longer downloaded by the app.

For a repeatable weather comparison, set `PROFILE_TIME` to an ISO timestamp and `PROFILE_WEATHER` to an Open-Meteo weather code when running `npm run profile`. Try `2026-04-01T23:20:00Z` for twilight, `45` for fog, `65` for heavy rain or `75` for heavy snow. Only the profiler uses these overrides. The production app keeps its live weather feed.

## Updating the sunset icon

Edit `public/sunset.svg` and run `npm run bake:icons` with Node 22 or newer and Playwright Chromium installed. Commit the generated icons with the source. Tab icons and the web app manifest use relative paths for local and GitHub Pages previews. The social image in `index.html` uses the public Pages URL so a crawler can download it without executing JavaScript.
