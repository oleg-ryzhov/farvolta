# Farvolta

Walk around a real city with someone who is far away.

Farvolta turns public map data, aerial photos and open street photos into a light 3D city that runs in a browser, even on an old laptop. The aim: you open a link, your friend opens the same link, and you go for a stroll together.

The name is *far* + *volta* (βόλτα), Greek for an evening stroll.

**Status:** first walkable version of Paphos old town, for one person. Playing together comes later. See [PLAN.md](PLAN.md).

**What is real and what is not:** building outlines, streets and roof colours come from data. Heights come from records for most buildings and from neighbours for the rest. Building fronts are guesses in the local style until someone corrects them. Shop signs use real names, but their exact position is approximate. Parked cars and lamps are decoration.

## Run it

You need Python 3 and a current browser.

```
python -m http.server 8000 --directory web
```

Then open http://localhost:8000.

## Controls

| | Keyboard and mouse | Controller |
|---|---|---|
| Walk, look | WASD or arrows, mouse | Sticks |
| Run, jump | Shift, Space | RT, A |
| Fix a building | Aim and press E | Aim and press X |

**Fix a building** lets anyone who knows the place correct floors, colours, windows and balconies. Fixes are saved in your browser. Use "Copy all my fixes" to share them.

## Build a city

```
pip install -r pipeline/requirements.txt
python pipeline/build_city.py cities/paphos-old-town.json
```

To try another place, copy the config file and change the id, name, `lat` and `lon`. Remove `aerial`, `canopies`, `fixes` and `spawn`, which belong to Paphos.

## Folders

| Path | What it holds |
|---|---|
| `pipeline/` | Turns public data into a city file |
| `cities/` | One small config per city |
| `web/` | The game |
| `web/cities/` | Finished city files |
| `data/` | Downloads, not stored in git |

## Data credits

City files contain data from © OpenStreetMap contributors and are available under the [Open Database License](https://opendatacommons.org/licenses/odbl/). Other sources: Overture Maps Foundation, Microsoft building footprints, tree heights by Meta and World Resources Institute (CC BY 4.0), ground height from Copernicus DEM. Roof colours were measured from a 2014 aerial photo by the Department of Lands and Surveys, Cyprus. The photo itself is not included.

Three.js is included under the MIT licence.
