# Simulation

[Explore the apartment](https://wyu6609.github.io/simulation/) · [Visit William Yu's portfolio](https://yuwilliam.com/)

A first-person, retro Three.js tour of a one-bedroom apartment in Newport, Jersey City. Start at the desk on the eighth floor, overlooking a stylized Hudson River and Lower Manhattan at sunset. A ferry crosses the water while four cats nap, stretch and roam the living room.

The curved 38-inch display opens William's portfolio. The portrait monitor shows Eastern time. The yellow link at the top works from anywhere in the apartment, including when WebGL is unavailable.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Stand up or return to the desk | E or the bottom button | Tap the bottom button |
| Look | Drag or use arrow keys | Swipe |
| Walk | WASD | Left joystick |
| Pet a cat | Click | Tap |
| Visit the portfolio | Click the curved display or the yellow link | Tap either |
| Settings | ? | Tap ? |
| Recenter | R | Return to the desk |

Settings include look sensitivity, reduced camera motion and fullscreen where the browser supports it.

## Development

Use Node.js 22 or 24 and a WebGL 2 browser.

```sh
npm ci
npm run dev
```

The app is static. Vite builds relative asset paths for hosting under `/simulation/`. Textures, geometry, lighting, cat animation and hit testing run in the browser. The portfolio portrait is a local copy of the pixel avatar from [yuwilliam.com](https://yuwilliam.com/).

## Verification

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The navigation tests exercise the collision bounds of the rendered apartment. Playwright tests the production build on desktop and a simulated touch phone. Local builds intercept the outgoing portfolio tab to verify its destination. Set `SIMULATION_URL` to the published URL, including its trailing slash, to test Pages and verify that the real portfolio homepage opens.

## Deployment

The Pages workflow tests pull requests and pushes to `main`. After a successful build on `main`, it publishes `dist/` to GitHub Pages using GitHub Actions.

Three.js, IBM Plex Mono and Silkscreen license notices are included in [third-party-notices.txt](public/third-party-notices.txt).
