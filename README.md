# Farvolta

Walk around a real city with someone who is far away.

Farvolta shows real Google Street View photos, always the newest ones, and lets you walk through them like a video game. Buildings are solid because an invisible collision map lies underneath.

The name is *far* + *volta* (βόλτα), Greek for an evening stroll.

**Status:** you can walk around Paphos and central St. Petersburg, alone or together. See [PLAN.md](PLAN.md).

## How it works

- **The view follows every step.** Each photo is laid onto the ground and the invisible walls, then seen from where you really stand. Exactly at the photo's own position you see the original, unchanged.
- **One photo is in charge.** The next one only fills places the first could not see, and takes over with a quick fade halfway.
- **Always the newest.** The game asks Google live, so new photos appear without an update. Where Google has none, it uses visitors' photos and says so.
- **The solid shapes come from open map data**, never from the photos. Google's terms forbid tracing Street View.
- Without the tile service (see below) the game falls back to Google's own viewer, which jumps from photo to photo. Without a key, a second hidden viewer loads the next photo ahead of time.
- **Light on old laptops.** It draws 30 pictures a second at 640 lines, only when something changes, and gets coarser by itself if the computer cannot keep up. Strong computers can choose **Sharp** in the menu.

## Run it

You need Python 3 and a current browser.

```
python -m http.server 8000 --directory web
```

Then open http://localhost:8000. The online version is at https://farvolta.netlify.app and updates itself with every change to `main`.

The game works without a key, but Google then shows photos in negative colours and movement jumps from photo to photo.

## Get a Google key

1. Open the [Google Cloud console](https://console.cloud.google.com/), create a project and turn on billing. Google asks for a payment card.
2. Turn on **Maps JavaScript API** and **Map Tiles API**. The first finds photos, the second delivers them for smooth movement.
3. Create an API key. Restrict it to those two APIs and to the web addresses you use, such as `https://farvolta.netlify.app/*` and `http://localhost:8000/*`.
4. Under Quotas, limit Street View tiles to 3,200 a day. That keeps a whole month inside the free amount.
5. In the game, open **Google key**, paste the key and save.

Google's price list gives 100,000 free tiles a month, then $2 per 1,000 (checked December 2026). One photo takes about 18 tiles, so that is roughly 50 km of walking. Each browser stops by itself at 45,000 tiles a month and switches to the simpler viewer.

Google says these tiles are for "specific imagery visualization use cases", so it could refuse a key. The game then says so and uses the simpler viewer.

## If buildings look bent

The invisible walls come from a map and can be a few metres off. Step sideways, open the menu, and move **Wall depth** until shopfronts stand straight where they meet the ground. Parked cars, lamp posts and awnings always look a little smeared from the side, because the map does not know them.

**Never put a key in this repository.** It stays in your browser. The invite link contains it too, so send that link only to people you trust. Everyone in a room uses the same free amount.

## Walk together

1. In the menu, enter your name and press **Invite someone**. The link is copied.
2. Send it. Whoever opens it appears next to you. No account, no installation, up to 8 people.
3. They press **Follow** (F), and from then on they only need to look around.

For talking, use a normal phone or video call at the same time. Keep the page open: the room closes when the person who invited leaves.

Browsers connect directly to each other, which means they learn each other's internet address. The free [PeerJS](https://peerjs.com) service introduces them and does not get your position or key. It is run by volunteers, so it can be down at times.

## Controls

| | Keyboard and mouse | Controller | Touch |
|---|---|---|---|
| Walk | W A S D | Left stick | Left half |
| Look | Mouse or arrow keys | Right stick | Right half |
| Run | Shift | RT | Drag further |
| Follow, go to, wave | F, J, G | | Buttons |
| Show the invisible walls (simple viewer only) | B | X | |

## Add a town

```
pip install -r pipeline/requirements.txt
python pipeline/build_walls.py towns/paphos.json
```

Copy a file in `towns/`, change the box (west, south, east, north) and the starting places, run the command, and add the id to `TOWNS` in `web/js/main.js`.

## Folders

| Path | What it holds |
|---|---|
| `towns/` | One small config per town |
| `pipeline/` | Turns open map data into collision shapes |
| `web/` | The game |
| `web/towns/` | Finished collision maps |
| `data/` | Downloads, not stored in git |

## Data credits

Connections use PeerJS (MIT licence, in `web/vendor/`).

Photos: Google Street View and its contributors, shown live and never saved. Collision maps contain data from © OpenStreetMap contributors and are available under the [Open Database License](https://opendatacommons.org/licenses/odbl/), with buildings from Overture Maps Foundation and its sources.
