# Simulation

Explore my Jersey City apartment in first person. Browse my live portfolio on the curved monitor, meet four tabbies, or watch the Manhattan skyline change with local time and weather.

[Step inside](https://wyu6609.github.io/simulation/) · [Visit my portfolio](https://www.yuwilliam.com/)

Built with Three.js. Characters from [Pearl Garage](https://github.com/wyu6609/pearl-garage) · Weather adapted from [Open-Meteo](https://open-meteo.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).

## Basement garage

Stand up with **F**, walk to the apartment's front door, then face it and press **F** or tap **Enter B1 garage**. You can also [start in B1](https://wyu6609.github.io/simulation/?view=garage). Walk with WASD or the joystick. Look down to see the same animated arms, hands and feet as upstairs. Drag to look, then click or tap any of the RAV4's four doors, the hood or the liftgate. Press **E** or tap **Return to Apartment Desk** from anywhere in the garage.

B1 loads on demand. Every arrival starts the hybrid in Park, including the running lights and instrument cluster. Sound requires browser audio permission after a user gesture. The parked RAV4 uses the Original Pearl preset with a generic New Jersey plate, an upright second row and an empty cargo area. The garage does not read saved builds from Pearl Garage. To regenerate the vehicle module, run `node scripts/import-pearl.mjs ../pearl-garage` against [the pinned Pearl Garage revision](https://github.com/wyu6609/pearl-garage/tree/afc98a1ac2d6388fe8bbbede7240026dcc99cf29). Make the parked-car adaptations in the import script so they survive regeneration.

The apartment adapts the four models from Pearl Garage’s liftgate view. The upper pair are Ninja and Shadow, and the lower pair are Loki and Snowball. Their coat profiles, ear shapes, whiskers, iris textures and expressions follow the apartment skeleton for walking, carrying and sleeping.

## Checking performance

Open **?** and choose **Graphics** to adjust crowd density, shadow resolution and post-processing. The browser remembers the choice. Low skips post-processing, Medium keeps the lighter effects and High adds ambient occlusion and SMAA. Devices without floating-point color buffers use Low.

Use `PROFILE_GARAGE=1` for four basement views or `PROFILE_NEWPORT=1` for six waterfront views. Set `PROFILE_MEMORY=1` for storage estimates and `PROFILE_QUALITY=low`, `medium` or `high` to pin a preset. To regenerate the checked-in mipmapped surface maps, install Playwright Chromium and the Basis Universal encoder, then run `npm run bake:surfaces` with `BASISU` set to the encoder path.


Open [the live performance panel](https://wyu6609.github.io/simulation/?debug=performance) or append `?debug=performance` to a local preview. The optional panel shows frame time, GPU time when available, resolution, draw counts, enabled and hidden scene objects, and estimated mesh and texture memory. Object counts precede GPU clipping. Memory estimates exclude driver overhead and internal render buffers. The panel module only loads when requested.

See [the phase 3 benchmarks](PERFORMANCE.md) for the before and after measurements and the six-view mirror profile.

Run `npm ci` and `npx playwright install chromium`, then `npm run profile`. The profiler uses fixed weather, a local portfolio stub, a repeatable cat route and seven camera positions. It reports submitted draw calls and triangles per frame, including reflections, for a 390 × 844 touch viewport and a 1440 × 900 desktop viewport. Compare runs using the same browser and drawing buffer sizes. The touch viewport emulates screen dimensions and input. Measuring mobile frame time and battery impact requires a physical phone.

Set `PROFILE_DETAIL=1` to identify the largest meshes or `PROFILE_SHOTS=/tmp/apartment` to save comparison screenshots. On a computer with Chrome and WebGL timer queries, `PROFILE_GPU=1` also samples GPU time. This excludes browser compositing and input latency. To compare against another checkout with its dependencies installed, run `npm run profile -- ../other-checkout`.

## Hudson view

The skyline and river follow the same Jersey City forecast, local sunrise and sunset as the apartment. Landmark heights use metres. The neighborhoods and distances between landmarks are composed for the view from the apartment. The original painted bands remain available as source artwork and are no longer downloaded by the app.

For a repeatable weather comparison, set `PROFILE_TIME` to an ISO timestamp and `PROFILE_WEATHER` to an Open-Meteo weather code when running `npm run profile`. Try `2026-04-01T23:20:00Z` for twilight, `45` for fog, `65` for heavy rain or `75` for heavy snow. Only the profiler uses these overrides. The production app keeps its live weather feed.

## Updating the sunset icon

Edit `public/sunset.svg` and run `npm run bake:icons` with Node 22 or newer and Playwright Chromium installed. Commit the generated icons with the source. Tab icons and the web app manifest use relative paths for local and GitHub Pages previews. The social image in `index.html` uses the public Pages URL so a crawler can download it without executing JavaScript.
