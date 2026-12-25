# Simulation

Explore my Jersey City apartment in first person. Browse my live portfolio on the curved monitor, meet four tabbies, or watch the Manhattan skyline change with local time and weather.

[Step inside](https://wyu6609.github.io/simulation/) · [Visit my portfolio](https://www.yuwilliam.com/)

Built with Three.js. Characters from [Pearl Garage](https://github.com/wyu6609/pearl-garage) · Weather adapted from [Open-Meteo](https://open-meteo.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).

## Checking performance

Run `npm ci` and `npx playwright install chromium`, then `npm run profile`. The profiler uses fixed weather, a local portfolio stub, a repeatable cat route and seven camera positions. It reports submitted draw calls and triangles per frame, including reflections, for a 390 × 844 touch viewport and a 1440 × 900 desktop viewport. Compare runs using the same browser and drawing buffer sizes. The touch viewport emulates screen dimensions and input. Measuring mobile frame time and battery impact requires a physical phone.

Set `PROFILE_DETAIL=1` to identify the largest meshes or `PROFILE_SHOTS=/tmp/apartment` to save comparison screenshots. On a computer with Chrome and WebGL timer queries, `PROFILE_GPU=1` also samples GPU time. This excludes browser compositing and input latency. To compare against another checkout with its dependencies installed, run `npm run profile -- ../other-checkout`.

## Updating the sunset icon

Edit `public/sunset.svg` and run `npm run bake:icons` with Node 22 or newer and Playwright Chromium installed. Commit the generated icons with the source. Tab icons and the web app manifest use relative paths for local and GitHub Pages previews. The social image in `index.html` uses the public Pages URL so a crawler can download it without executing JavaScript.
