<p align="center">
  <a href="https://www.amazingmaxime.app"><img src="docs/cover.png" alt="The Amazing Maxime: Dribble to the Final!" width="100%"></a>
</p>

<h3 align="center">A tap-to-jump soccer runner for phone and computer, with a live leaderboard.</h3>

<p align="center">
  <a href="https://www.amazingmaxime.app"><b>▶&nbsp; Play now at amazingmaxime.app</b></a>
  &nbsp;·&nbsp; <a href="#how-to-play">How to play</a>
  &nbsp;·&nbsp; <a href="#run-it-locally">Run it locally</a>
</p>

---

Maxime loves soccer. Help him dribble from the **sunny park**, through **town**, all the way to the **floodlit stadium**. Jump cones, hurdles and slide tackles, flip over defensive walls, grab stars, and score a goal every 250 metres. The further he runs, the faster it gets. How far can *you* take him?

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/title.jpg" alt="Title screen with the big MAXIME logo"></td>
    <td width="50%"><img src="docs/screenshots/park.jpg" alt="Maxime jumping over a cone in the park, collecting stars"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Kick off</b>: tap or press Space</sub></td>
    <td align="center"><sub><b>Sunny Park</b>: jump cones and grab stars</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/goal.jpg" alt="GOOOAL! banner with confetti"></td>
    <td><img src="docs/screenshots/town.jpg" alt="Maxime jumping a hurdle in the town at sunset"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>GOOOAL!</b>: Maxime shoots every 250 m</sub></td>
    <td align="center"><sub><b>Town Streets</b>: sunset, hurdles and benches</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/stadium.jpg" alt="Night stadium with a cheering crowd and floodlights"></td>
    <td><img src="docs/screenshots/leaderboard.jpg" alt="Weekly leaderboard with the top 10 runs"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Big Stadium</b>: the crowd does the wave</sub></td>
    <td align="center"><sub><b>Leaderboard</b>: this week, all time and your runs</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/portrait.jpg" alt="The game held upright on a phone" width="260"><br>
  <sub><b>Plays upright too</b>: one-handed on a phone, or sideways for a wider view</sub>
</p>

## How to play

| Action | Keyboard | Touch |
| --- | --- | --- |
| Jump | `Space`, `↑` or `W` | tap anywhere |
| Flip (double jump) | press again in the air | tap again in the air |
| Pause | `P` or `Esc` | ⏸ button |
| Sound on/off | `M` | 🔊 button |
| Leaderboard | `L` (title / game over) | 🏆 button |

- **3 hearts.** Bumping an obstacle costs one; Maxime blinks for a moment so you can recover.
- **Stars** are +10 each. **Goals** are +100: Maxime shoots by himself every 250 m.
- **Golden Boot**: 6 seconds of super-kicks. Obstacles go flying (+25 each) and stars fly to you.
- **Heart**: gives back a lost heart.
- **Pigeons** are the one thing you *don't* jump for. Stay low and let them fly over.

## Features

- **Three worlds** that blend into each other: Sunny Park → Town Streets → Big Stadium (night), every 600 m.
- **Gets harder all the way.** Speed climbs from 340 to 1,150 px/s over about 5½ minutes. Gaps shrink until there's barely more than one jump between obstacles. Rhythm runs, walls, slide tackles and pigeons take over, and hearts and boots get rare. It's always possible, though: a perfect computer player clears every stage.
- **Portrait and landscape.** It fills any screen, switches layout when you turn your phone, and pauses so you don't lose a heart.
- **All art is drawn in code**: characters, crowd, obstacles and scenery, no image files. **All sound is synthesized** with Web Audio: music, whistles, crowd roar.
- **Online leaderboard** with weekly and all-time boards, plus *My runs* (your last 25 games, saved on your device).
- **Add to Home Screen** for a full-screen app icon. On iPhone, sound plays even with the silent switch on (iOS 17+).

## Leaderboard & fair play

After your first game you pick a nickname once. Every run after that is saved automatically, and the game-over card shows your rank this week and all time.

- **No accounts.** Each run is its own entry, keyed by a one-time ticket the server issues when the game starts, so nobody can edit someone else's entry.
- **Fair-play checks.** A run can't be saved faster than Maxime can physically run that far. The score must add up from distance, stars and goals. Each connection is rate-limited.
- **Friendly names.** 2–16 letters, numbers and spaces, with a profanity filter. Names are only ever shown as plain text.
- It's a browser game, so a determined cheater could still fake a score. Runs made with the dev/test URL options are never submitted.

## Tech

- Plain **HTML, CSS and JavaScript** on a `<canvas>`, with no framework and no build step.
- **Vercel** serverless functions in `api/` for the leaderboard, backed by a free **Neon Postgres** database from Vercel Storage.
- Strict security headers and a Content Security Policy in `vercel.json`.

## Run it locally

```bash
npm install        # once: installs the database driver
./serve.sh         # or: npm run dev
```

Open http://127.0.0.1:3000. It's served to this computer only, and the leaderboard keeps scores in memory. You can also just double-click `index.html`: everything works except the online leaderboard.

Dev/test URL options: `?autoplay` (the computer plays), `?start=240` (start at 240 m), `?timescale=3` (speed up time), `?debug` (show hitboxes). Runs using these are never submitted.

## Deploying

The Vercel project is connected to this repo:

- **Push to `main`** → deploys to production at https://www.amazingmaxime.app
- **Push another branch / open a PR** → Vercel builds a private preview

The leaderboard database (Neon Postgres, free plan) is connected to Production and Preview. Vercel provides its connection string as the `DATABASE_URL` environment variable, so it never appears in the code. Tables are created automatically on first use. Each environment keeps its own board, so previews and local testing never touch the real leaderboard. The free database sleeps when idle, so the first request after a quiet period takes about a second longer.

## Tests

```bash
npm test
```

Runs the leaderboard API tests against the in-memory store. They cover saving and ranking, single-use tickets, impossible speeds, scores that don't add up, rude names and markup, oversized requests, rate limits, separate preview/production boards, and that the server's speed check matches the game's speed curve.

## Project structure

```
index.html, style.css     page, HUD and menus (landscape + portrait layouts)
js/art.js                 all artwork, drawn in code
js/game.js                game loop, physics, difficulty, spawning, input, UI
js/audio.js               synthesized sound effects and music
js/online.js              leaderboard client and local run history
api/                      Vercel functions: run, score, leaderboard
api/_lib/rules.js         validation and fair-play checks
api/_lib/db.js            storage: Postgres on Neon, in-memory store for local use
og-image.jpg, icons/      link-preview card and app icons
manifest.webmanifest      Add-to-Home-Screen settings
docs/                     README cover and screenshots
tools/og-card.html        renders the cover, link-preview card and icons from the game's art
dev-server.mjs, serve.sh  local server (127.0.0.1 only)
tests/                    API tests
fonts/                    Lilita One and Bungee (SIL Open Font License)
```

To refresh the link-preview card, cover or icons, open `tools/og-card.html?card=og` (or `card=cover`, or `card=icon&size=512`) through the local server and save the canvas.

## Credits

Fonts: [Lilita One](https://fonts.google.com/specimen/Lilita+One) and [Bungee](https://fonts.google.com/specimen/Bungee), both under the SIL Open Font License.
