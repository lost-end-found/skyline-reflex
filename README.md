# Skyline Reflex

A 60-second aim and reaction drill built for esports event booths. Click the clouds, dodge the storms, grab the sun, and get your initials on the board.

![Title screen](docs/title.png)

## Play it

Play it now: https://lost-end-found.github.io/skyline-reflex/

Or run it locally through any static server:

```sh
node scripts/serve.mjs        # then open http://localhost:8080
```

No install, no build step, no network. Press **F** for full screen.

## How a round works

| | |
| --- | --- |
| **Controls** | Mouse or touch only. Keyboard is optional for initials. |
| **Length** | 3 s countdown, 60 s round, about 90 s door to door with the score screen. |
| **Targets** | Clouds score 100 plus up to 150 for a fast click. Suns are worth 500. Storms cost 250. |
| **Streaks** | Every 8 hits in a row adds x0.5, up to x2.5. A miss, a storm or a cloud you let vanish resets it. |
| **Phases** | Drift (0-20 s, still targets), Gust (20-40 s, moving, storms appear), Storm (40-60 s, smaller, faster, more storms). |
| **Score screen** | Score, rank title, accuracy, average reaction time, best streak, storms hit. |

![In play](docs/play.png)

The skills it trains are the ones a shooter player warms up with: reaction time, flick accuracy, and target discipline (not shooting what you shouldn't).

**Daily challenge.** Open the page with `?daily` in the URL to play the daily challenge. Every round uses the same seed for the whole day, taken from the UTC date (`YYYYMMDD`), so everyone gets the same targets in the same order (a faster player sees a few more of them). The title screen shows the date under the logo, and the daily scores have their own top-10 board, separate from the normal one. Normal mode is unchanged.

## Built for a booth

- **Works offline.** No external fonts, images or sounds. Sound effects are synthesized in the browser.
- **Local leaderboard.** Top 10 with initials, accuracy and reaction time, saved in the browser and kept across restarts.
- **Hands-free reset.** Idle screens move on by themselves: score screen after 7 s, initials auto-save 14 s after the last key, back to the title after 6 s. A player who walks away is cleared in 90 s. Nothing from one player carries over to the next.
- **No accidental skips.** Clicks in the first 1.5 s of the score screen are ignored, so a late click doesn't hide your score.
- **Attract mode.** Once the board has a score, the title screen and the leaderboard alternate every 6 s. On an empty board the title stays up.
- **Fair targets.** Clouds, suns and storms differ in shape, not just colour, so they read in grayscale. A press on a cloud or sun beats an overlapping storm, and a storm only counts inside its drawn edge.
- **Staff controls.** `Shift+Alt+L` then `Y` clears the leaderboard for a new event day. `M` mutes (except while typing initials). `Esc` returns to the title.
- **Sharp at any size.** Draws at 1280x720 and scales to any screen, crisp on high-DPI displays.

![Score screen](docs/results.png)

## Code

| File | What it does |
| --- | --- |
| `src/config.js` | Every tuning value: round length, phases, points, idle timers |
| `src/game.js` | Rules and state machine, no DOM, so it runs in tests |
| `src/render.js` | Canvas drawing |
| `src/leaderboard.js` | Offline top-10 board |
| `src/audio.js` | Synthesized sound effects |
| `src/main.js` | Input, canvas sizing and the frame loop |

```sh
npm test
```

The tests play full rounds with a seeded bot, check the booth flow (results, initials, auto-save, reset), and run a 100-round soak test to make sure nothing leaks between players.

## Methodology

1. Started from the booth brief: under 3 minutes, no tutorial, mouse only, clean resets, offline leaderboard.
2. Kept game rules separate from drawing, so every rule is tested without a browser.
3. Tuned scoring with simulated players of different reaction speeds and accuracy, so ranks spread from casual to pro.
4. Played it in a real browser with scripted mouse clicks and checked every screen.

## Tools used

- JetBrains: the daily challenge feature was planned, built and tested with Junie, the AI agent, in JetBrains Air inside WebStorm. [How that went](AI_SHOWCASE.md), including a bug we found later.
- AI: built with Claude (Anthropic) as the coding agent.

## Licence

MIT. See [LICENSE](LICENSE).

All names, art and sounds are original. Not affiliated with or endorsed by Riot Games.
