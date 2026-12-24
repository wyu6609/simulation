# Simulation

[Explore the apartment](https://wyu6609.github.io/simulation/) · [Visit William Yu's portfolio](https://yuwilliam.com/)

A first-person, retro Three.js tour of a one-bedroom apartment in Newport, Jersey City. Start at the desk on the eighth floor, overlooking a stylized Hudson River and Lower Manhattan. A ferry crosses the water while four cats nap, stretch and roam the living room.

The sky, city lights, apartment lighting and Hudson reflections follow Jersey City sunrise and sunset. Cloud cover, wind, fog, rain and snow use [Open-Meteo](https://open-meteo.com/) model data, adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Open **?** for the local time and current conditions. The app requests fixed Newport coordinates without asking for visitor location. It refreshes every 15 minutes while active and uses cached reports for up to three hours. If weather data is unavailable, daylight still follows the sun using a local approximation.

Sit at the desk and watch a pixel cursor launch William's live portfolio on the curved 38-inch display. Browse the actual site without leaving the room. Both displays sit on articulated arms. Clouds drift over a waving meadow on the portrait screen. Look right to find two cats in hammocks clamped to the desk. The yellow link at the top opens the portfolio in a new tab from anywhere in the apartment, including when WebGL is unavailable.

The layout adapts the [Southampton one-bedroom plan in Newport](https://openlab.citytech.cuny.edu/urban-design-reference/files/2014/08/NEWPORT-JERSEY-CITY-CINDY-AND-CYNTHIA-ALONZO-.pdf#page=27). The living room and bedroom share the river frontage. Walk past the white kitchen island into the foyer to find the bathroom behind the bedroom.

Four grey tabbies and the companion are based on the cats and passenger from [Pearl Garage](https://github.com/wyu6609/pearl-garage). At the kitchen island, Miso sits beside the MacBook watching her type. Look for Bean racing through the rooms or jumping up to either cat tree.

Look down to see the first-person player in the original Pearl Garage fleece, dark jeans and Air Max sneakers. Hands rest on the keyboard and mouse at the desk, move back to the lap when you turn away and swing with your stride when you walk.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Stand up or return to the desk | E or the bottom button | Tap the bottom button |
| Look | Drag outside the screen or use arrow keys | Swipe outside the screen |
| Walk | WASD | Left joystick |
| Pet a cat | Click | Tap |
| Browse on the monitor | Click or scroll on screen | Tap or swipe on screen |
| Enlarge the monitor | Z or Zoom in | Tap Zoom in |
| Fullscreen | Corner button or settings | Tap the corner button for landscape fullscreen |
| Open the full website | Click the yellow link | Tap the yellow link |
| Settings | ? | Tap ? |
| Recenter | R | Return to the desk |

After browsing, click outside the monitor to give keyboard focus back to the game. The bottom buttons work in both modes. Settings include look sensitivity, reduced camera motion and separate fullscreen and landscape options. If your browser can't lock orientation, turn the device sideways.

## Development

Use Node.js 22 or 24 and a WebGL 2 browser.

```sh
npm ci
npm run dev
```

Vite builds relative asset paths for hosting under `/simulation/`. The curved monitor projects a single live 1440 × 600 desktop iframe. On phones, the seated camera fits the entire monitor in portrait and includes both displays in landscape. The frame stays mounted during rotation and while walking so the next visit resumes where you left off. Zoom switches the same frame to a larger reading view. The launch screen uses the pixel avatar from [yuwilliam.com](https://yuwilliam.com/). The live site requires a network connection.

## Verification

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The navigation tests exercise the collision bounds of the rendered apartment. Playwright covers desktop and emulated touch devices, including high-density displays, rotation and two-finger controls. Local runs use an isolated page in the monitor. Set `SIMULATION_URL` to the published URL, including its trailing slash, to verify the live portfolio, its Projects page and the external link.

## Deployment

The Pages workflow tests pull requests and pushes to `main`. After a successful build on `main`, it publishes `dist/` to GitHub Pages using GitHub Actions.

Three.js, IBM Plex Mono and Silkscreen license notices are included in [third-party-notices.txt](public/third-party-notices.txt).
