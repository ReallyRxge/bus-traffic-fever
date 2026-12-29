# Bus Bay Fever

A bus jam puzzle for your phone's browser. No ads, no tracking, no lives, nothing to buy.

Buses are gridlocked in the car park. Tap one and it drives the way its arrow points, as long as nothing is in the way. It pulls into a bay, and passengers of the same colour board from the front of the queue. If every bay is full and nobody can board, you're stuck.

## Levels

There is no last level. Each one is generated from its number, so level 37 is the same on every device. Every 5th level is hard and every 10th is very hard. The generator plays out a full solution as it builds a level, so each one can be won without boosters.

Coins come only from winning, and pay for Undo, Airlift and Extra bay. Progress is saved in the browser on your device.

## Play it from GitHub Pages

1. In the repository, open **Settings > Pages**.
2. Under **Source** choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
3. After a minute or so, open <https://reallyrxge.github.io/bus-traffic-fever/>.

To install it, use **Share > Add to Home Screen** on iPhone, or **Install app** in Chrome's menu on Android. It works offline after the first visit.

## Run it locally

There is no build step. Open `index.html`, or run `python3 -m http.server` and visit `http://localhost:8000`.

Run the tests with `node --test`.

## Files

| File | What it does |
| --- | --- |
| `engine.js` | Rules and level generator. Change `settings()` to adjust difficulty. |
| `game.js` | Drawing, animation, sound, menus and saving. |
| `style.css`, `index.html` | The page around the game. |
| `sw.js`, `manifest.webmanifest` | Offline play and home screen install. |

## Licence

Code is MIT (see `LICENSE`). The font is Barlow Condensed, under the SIL Open Font License (see `fonts/OFL.txt`).
