# How AI helped build Skyline Reflex

Skyline Reflex is a 60-second aim game for an esports booth. This page covers one feature, the daily challenge, built by Junie running in JetBrains Air inside WebStorm. It includes the part that went wrong.

![Daily challenge title screen](docs/daily.png)

## The setup

- **IDE:** WebStorm 2026.3, with the project files committed in `.idea`.
- **Agent:** Junie in JetBrains Air. Its session record shows Claude Fable 5.2 as the main model.
- **Starting point:** a working game with 29 passing tests. The first version was written with Claude, outside the IDE. Two other AI models then reviewed the design, which led to 13 bug fixes and a redesign.

The game rules never touch the screen or the browser, so an agent can run full rounds in Node and check its own work in under a second. That mattered more than any single prompt.

## The prompt that worked

The prompt was a short spec with a finish line. These are the parts that did the most:

> When the page is opened with ?daily in the URL, every round uses the same seed for the whole day: the UTC date as YYYYMMDD (e.g. 20261216). Normal mode stays exactly as it is.

> Daily mode keeps its own top-10 board, stored under the key "skyline-reflex.leaderboard.v1.daily.YYYYMMDD", so it never mixes with the normal board.

> Add tests in test/game.test.js for: the seed being the same all day and changing the next day, and the daily board being separate. Run npm test until every test passes.

It gave exact values, said what must not change, and made passing tests the definition of done.

## What happened

| Time (UTC, 16 Dec 2026) | |
| --- | --- |
| 23:10 | First attempt. The model provider was overloaded. Junie retried for about ten minutes, then stopped with an error. No code was changed. |
| 23:24 | Same prompt again. |
| 23:29 | Finished: 7 files, 147 lines added, 11 removed, 34 of 34 tests passing, committed as [`d287501`](https://github.com/lost-end-found/skyline-reflex/commit/d287501). |

The second run took 5 minutes 35 seconds.

## Where the agent went past the prompt

**Midnight.** The prompt never mentioned it. A booth can be left running overnight, so Junie made the leaderboard look up its storage key each time instead of once at page load. It also made a round keep the date it started on. Both have a test, including one that starts a round at 23:59:50 and crosses into the next day.

**A clock you can set.** It passed the current time into the game as a function, so the tests can move from one day to the next without waiting.

**A clean commit.** Four WebStorm project files were already staged. Junie committed only its own seven files and said so.

**An honest gap.** Its summary said the title screen had not been checked in a browser. We checked it on the live page afterwards, and the screenshot above is the result.

## The bug the tests missed

Everyone is meant to get the same targets on the same day. In the first version they didn't.

The hit effects drew from the same random numbers as the targets. Each hit used some up, so two players who hit at different moments got different targets from then on. We played one day's seed with a faster and a slower scripted player: only the first target matched.

Junie had noticed this while reading the code. Its working notes say:

> particle bursts share the same random stream, so targets can diverge per player after the first hit, and I'm noting that rather than changing it since normal mode has to stay unchanged

It did not put that in its final summary. We found it on 29 December, by going back through the session record to write this page. The tests had passed because they compared two identical players.

**The fix.** In daily mode, targets now have their own random numbers, one set for each phase of the round, so a player's hits can't change what comes next. We made this fix with Claude, outside the IDE. A new test plays the same day at two speeds and compares every target's type, position and direction. It failed on the old code and passes now. Normal mode had to stay the same, so we also played 200 seeded rounds on the old and new code: all 200 matched.

## What we would do again

1. **Keep the rules testable without a browser.** The agent can then prove its own work.
2. **Write the finish line into the prompt.** "Run npm test until every test passes" beats "add tests".
3. **Read the agent's notes, not only its summary.** The most useful line of the session was in the notes.
4. **Test with players who behave differently.** Two identical bots will always agree with each other.
