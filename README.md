# Maxime — Dribble to the Final! ⚽

An auto-scrolling soccer runner. Maxime dribbles his ball from the park, through town, into the big stadium. Jump over cones, hurdles, benches and defenders, grab stars, and score a goal every 250 m.

## Play

- **Online:** the Vercel URL (see *Hosting* below). Includes the leaderboard.
- **Locally with the leaderboard:** `./serve.sh` (or `npm run dev`), then open http://127.0.0.1:3000. It serves to this computer only and keeps scores in memory.
- **Offline:** double-click `index.html`. Everything works except the online leaderboard.

## On a phone or tablet

- Play upright (portrait, one-handed) or sideways (landscape). Turning the phone mid-game pauses it.
- Portrait zooms out, so you see a little less of what's coming than in landscape.
- Tap anywhere to jump, and tap again in the air to flip.
- The game fills the screen, and on Android it switches to full screen after the first tap.
- Sound plays even with the iPhone silent switch on (iOS 17+). Tip: *Share → Add to Home Screen* gives a full-screen app icon.

## Controls

| Action | Keys |
| --- | --- |
| Jump | `Space`, `↑`, `W`, click, or tap |
| Flip (double jump) | press again while in the air |
| Pause | `P` or `Esc` |
| Sound on/off | `M` |

## What's in the game

- 3 hearts. Bumping an obstacle costs one heart, and Maxime blinks for a moment so you can recover.
- **Stars**: +10 each. **Goals**: Maxime shoots automatically every 250 m for +100.
- **Golden Boot**: 6 seconds of super-kicks. Obstacles go flying (+25 each) and stars get pulled toward you.
- **Heart**: gives back a lost heart.
- Obstacles: cones, double cones, hurdles, benches, defenders, sliding tackles, a defensive wall, and pigeons. Don't jump into a pigeon; stay low and let it fly over you.
- It never stops getting harder. Speed climbs from 340 to 760 px/s by 2,100 m, then on to 1,150 px/s at 6,000 m (about 5½ minutes). Gaps between obstacles shrink until there's barely more than one jump between them. From 700 m there are rhythm runs of 3–4 obstacles back to back, walls, slide tackles and pigeons take over, and hearts and boots get rare. It's always physically possible: a perfect computer player clears every stage.
- The **LV** badge goes up with every goal. The scene changes every 600 m: Sunny Park → Town Streets → Big Stadium (night).
- Your best score is saved in the browser.

## Leaderboard

- After each game you're asked for a nickname once. Every run after that is saved automatically, and the game-over card shows your rank this week and all time.
- 🏆 opens the board, with *This week* (resets every Monday, UTC), *All time*, and *My runs* (the last 25 games, saved on this device).
- There are no accounts: each run is its own entry, keyed by a one-time ticket the server issues when the game starts. Nobody can edit someone else's entry.
- Fair play: a run can't be saved faster than Maxime can physically run that far, the score must match distance, stars and goals, and each IP address is rate-limited. Names are limited to 2–16 letters, numbers and spaces, with a basic profanity filter. It's a browser game, so a determined cheater could still fake a score.
- Runs made with the dev/test URL options are never submitted.

## Hosting on Vercel

The Vercel project `maxime-soccer` is connected to this repo:

- **Push to `main`** → deploys to production (https://www.amazingmaxime.app).
- **Push any other branch / open a PR** → Vercel builds a preview URL.

Leaderboard database (one-time, free): Vercel dashboard → `maxime-soccer` → **Storage** → **Create Database** → **Upstash for Redis** → connect it to the project. This adds the `KV_REST_API_URL` / `KV_REST_API_TOKEN` environment variables. Never put them in the code. Then redeploy (push to `main`, or click **Redeploy**). Until then, the game works and the leaderboard shows "not set up yet".

## Tests

`npm test` runs the leaderboard API tests (in-memory store).

## Files

- `index.html`, `style.css`: page, HUD and menus
- `js/art.js`: all artwork, drawn in code (characters, ball, obstacles, backgrounds)
- `js/game.js`: game loop, physics, spawning, input
- `js/audio.js`: sound effects and music, synthesized with Web Audio
- `js/online.js`: leaderboard client and local run history
- `api/`: Vercel serverless functions (`run`, `score`, `leaderboard`); `api/_lib/` holds shared validation and the Redis client
- `vercel.json`: security headers. `dev-server.mjs`: local server
- `fonts/`: Lilita One and Bungee (SIL Open Font License), bundled so it works offline

## Dev/test URL options

`index.html?autoplay` (the computer plays), `?start=240` (start at 240 m), `?timescale=3` (speed up time), `?debug` (show hitboxes).
