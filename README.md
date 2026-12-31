# Farvolta

Walk around a real city with someone who is far away.

Farvolta shows real Google Street View photos, always the newest ones, and lets you walk through them like a video game. Buildings are solid because an invisible collision map lies underneath.

The name is *far* + *volta* (βόλτα), Greek for an evening stroll.

**Status:** walking works for one person in Paphos and central St. Petersburg. Walking together comes next. See [PLAN.md](PLAN.md).

## How it works

- **The photos are never changed.** Google's own viewer draws them, with Google's logo and credits. Farvolta only moves the camera and picks the nearest photo.
- **Always the newest.** The game asks Google live, so new photos appear without an update. Where Google has none, it uses visitors' photos and says so.
- **The solid shapes come from open map data**, never from the photos. Google's terms forbid tracing Street View.
- Between two photos, about 10 m apart, Google's zoom leans in to make each step visible.

## Run it

You need Python 3 and a current browser.

```
python -m http.server 8000 --directory web
```

Then open http://localhost:8000. It works without a key, but Google then shows photos in negative colours.

## Get a Google key

1. Open the [Google Cloud console](https://console.cloud.google.com/), create a project and turn on billing. Google asks for a payment card.
2. Turn on **Maps JavaScript API**.
3. Create an API key. Restrict it to that API and to the web addresses you use, such as `http://localhost:8000/*`.
4. Set a low daily limit under Quotas, so a mistake can never cost much.
5. In the game, open **Google key and family link**, paste the key and save.

Google's price list gives 5,000 free Street View viewers a month, then $14 per 1,000 (checked December 2026). The game opens one viewer per visit, however far you walk.

**Never put a key in this repository.** It stays in your browser. "Copy a link for family" puts it in the link, so send that link only to people you trust.

## Controls

| | Keyboard and mouse | Controller | Touch |
|---|---|---|---|
| Walk | W A S D | Left stick | Left half |
| Look | Mouse or arrow keys | Right stick | Right half |
| Run | Shift | RT | Drag further |
| Show the invisible walls | B | X | |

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

Photos: Google Street View and its contributors, shown live and not stored. Collision maps contain data from © OpenStreetMap contributors and are available under the [Open Database License](https://opendatacommons.org/licenses/odbl/), with buildings from Overture Maps Foundation and its sources.
