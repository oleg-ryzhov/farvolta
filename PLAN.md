# Farvolta: plan

*Far + volta (βόλτα), Greek for an evening stroll.*

**Goal:** you and someone far away open a link and walk around a real city together, in first person, as video-game characters.

**First demo:** a 300 × 300 m piece of Paphos old town, around the municipal market and the Ottoman baths. It must be recognisable to someone who knows it, solid to walk in, and smooth on a 2015 laptop.

Status: first walkable version built. Steps 0 to 2 are partly done and façades are still guessed. See the table in section 6. Data checked on 30 December 2026.

## 1. Decisions

| Question | Decision | Why |
|---|---|---|
| Where first? | Paphos old town, centred on 34.77826, 32.41999 | Best mix of building data and open photos found in Paphos |
| How is the world made? | Automatically, from public data | Nobody should have to travel somewhere to film it |
| What is it made of? | Simple 3D buildings with real shapes, roofs and façade details | Light enough for old laptops, and collisions come free |
| Where does it run? | In the browser | A relative clicks a link and is in. No install |
| Google? | Not used in the demo | Needs an account, and its terms ban tracing buildings from Street View |
| AI? | Free, open-weight models run by us, plus Claude reading photos during development | No paid account, and no AI running on the player's laptop |

## 2. What we have for the demo area

| Need | Source | What was found | Licence |
|---|---|---|---|
| Building shapes | Overture Maps (mostly OpenStreetMap) | 184 buildings | ODbL |
| Building heights | Same | 157 have a floor count, 55 have a height | ODbL |
| Roofs, ground, parking, trees from above | Cyprus Lands and Surveys aerial photo, 2014, 10 cm | Works. Roof tiles and parked cars are visible | **Reuse terms not stated. Must be settled before going public** |
| Façades | Panoramax street photos, November 2025 | 93 photos in the square. By position and direction they should show walls of about 23 buildings | CC BY-SA 4.0 |
| Trees | Meta/WRI canopy height map | About 16 likely trees | CC BY 4.0 |
| Ground slope | Copernicus 30 m elevation | Available, but coarse and includes rooftops | Free with credit |

Not solved yet:

- **The street photos have not been viewed.** The list of photos loads, but the image server drops the connection from the build machine. The "23 buildings" figure is calculated, not seen.
- **Those photos cover about 6% of all wall length**, counting back walls and courtyards. Most façades need another source.
- **The aerial photo is from 2014.** The old town may have changed since. Newer building data wins when the two disagree.

## 3. What "visually accurate" means

Every building gets the best level its data allows. The game keeps a record of which level each one has, so we never pretend a guess is real.

| Level | What is real | How | Demo target |
|---|---|---|---|
| 1. Shape | Footprint, height within one floor | Map data | All 184 |
| 2. Roof | Flat or tiled, real colour | Aerial photo | All 184 |
| 3. Façade | Number of windows, doors, balconies, shutters, arches, shopfronts, wall colour | Façade recipe (below) checked against a photo or by a local | At least 40, starting with the main walking route |
| 4. Photo | The actual wall | Photo flattened onto the building | 5 to 10 landmarks, if the photos are good enough |

Buildings without evidence for level 3 get a façade in the local style. They are marked as **guessed**.

### The façade recipe

A façade is stored as a short description, not a picture:

```json
{
  "building": "example",
  "evidence": "photo | local | guessed",
  "wall": { "material": "limestone", "color": "#d9c7a3" },
  "floors": [
    { "type": "shop", "bays": 3, "awning": "#7a2e2e" },
    { "type": "windows", "bays": 3, "shape": "arched", "shutters": "#3f6b5c", "balcony": true }
  ]
}
```

The game turns the recipe into real 3D windows and balconies. This stays sharp up close, takes almost no space, and removes the parked cars, people and number plates that photos contain.

### Filling in the missing façades, in order

1. **Panoramax** photos, already found.
2. **Mapillary**, likely the largest open source. Needs a free access token. Paphos coverage is not checked yet.
3. **Wikimedia Commons** for landmarks such as the market and the baths. Not checked yet.
4. **Local knowledge.** A "fix this building" panel: click a building, choose floors, colour, windows and balcony. No filming needed. Someone who knows the street can correct a building from memory.

Number 4 is also how other cities improve: whoever knows a place can fix it.

## 4. How the world gets built

```
public data -> 1 collect -> 2 align -> 3 shape -> 4 roofs -> 5 façades -> 6 pack -> small city file
```

1. **Collect.** Download everything for one square. Save the source, date and licence with each item.
2. **Align.** Phone and camera GPS is several metres off. Match building corners in the photos to the map outlines before using any photo.
3. **Shape.** Outline × height. Use the recorded height first, then floors × 3.2 m, then height measured from a photo, then the neighbours' average.
4. **Roofs and ground.** Cut each roof from the aerial photo, classify it as tiled or flat, and build the matching roof. Clean parked cars off the road texture.
5. **Façades.** Write a recipe per building, then generate the 3D detail.
6. **Pack.** Bake sunlight and shadows into the model, merge by 100 m tile, and compress.

One command builds one square: `build --lat 34.77826 --lon 32.41999 --size 300`. **Nothing about Paphos may be hard-coded**, because the same command has to work on other cities.

### Collisions

Collision shapes come from the map data, not from photos.

| Object | Shape |
|---|---|
| Building | Its outline as solid walls |
| Tree, lamp post | Thin box around the trunk |
| Wall, fence | Long thin box |
| Stairs, slope | Ramp |
| Parked car | Box |

The covered market streets need care: they are roofs people walk under, so they must not become solid blocks.

### AI jobs

| Job | Candidate | Licence |
|---|---|---|
| Depth from a photo | Depth Anything V2 **Small** | Apache 2.0. The larger versions are non-commercial, so avoid them |
| Camera positions from photos | COLMAP | To confirm |
| Finding windows, cars and people | Open segmentation model | To choose and confirm |
| Removing cars and people | Open inpainting model such as LaMa | To confirm |
| Writing façade recipes | Claude looking at the photo, checked by a person | Development only |

AI proposes and evidence decides. A model may not invent a detail and mark it as real.

## 5. The game

- **View:** first person, with a third-person toggle to see your character.
- **Controls:** keyboard and mouse, controller, and touch later.
- **Together:** see each other move, name tags, wave, and jump to your friend. Voice comes after the basics work. Until then, use a normal call.
- **Joining:** one link, no account. A room is private unless the owner opens it.
- **Network:** each player sends position and direction about 15 times a second through a small relay server. Movement in between is smoothed.

**Tools:** Python for building cities. Plain JavaScript modules and Three.js for the game, with no build step, so a copy of the folder and any web server is enough to run it. A small WebSocket relay for multiplayer.

### Laptop budget

Minimum machine: i5-6300U, Intel HD 520 graphics, 16 GB RAM. These are design limits, not measurements.

| Item | Limit |
|---|---|
| Speed | 30 fps or better at 720p, aiming for 60 |
| Triangles on screen | 150,000 |
| Draw calls | 100 |
| Texture memory | 150 MB |
| First download | 15 MB |

The plain building shapes come to only about 5,000 triangles, so nearly the whole budget is free for façade detail. Shadows are baked in, distant buildings are simplified, and resolution drops automatically if the game slows down.

## 6. Build order

Each step ends with something to try. The next one starts only if the test passes.

| Step | You get | Passes when |
|---|---|---|
| 0. Data | All sources saved for the square, photos actually viewed | Every item has a source and licence. We know the real number of usable façades |
| 1. Grey town | Plain buildings you can walk around | 30 fps or better on the target laptop. No walking through walls. The market streets are open |
| 2. Real from above | Real roofs, roads, squares and trees | A person who knows the area can tell where they are |
| 3. Real façades | Level 3 on the main route, landmarks at level 4 where possible | Shown 10 unlabelled screenshots, a local names at least 7 places |
| 4. Together | A friend joins through a link | Two people on different networks walk together for 15 minutes without a disconnect |
| 5. Second city | The same command run on St. Petersburg | A walkable result with no hand fixes to the code |
| 6. Fun | Hide and seek, or a scavenger hunt | People ask to play again |

**The basic demo is steps 0 to 3.** Where it stands:

| Step | Done | Still open |
|---|---|---|
| 0. Data | Buildings, roads, trees, heights, roof colours, shop names | Street photos cannot be downloaded from the build machine yet |
| 1. Grey town | Walking, collisions, open market lanes. 400 random runs never entered a building | Speed on the target laptop is not measured |
| 2. Real from above | Roof type and colour measured per building, roads, squares, hillside, trees, the baths' domes | A local has not checked it. The ground is painted from map data, not from the aerial photo |
| 3. Real façades | Façade recipes, local style guesses, the "fix this building" panel | No façade is checked against a photo or by a local yet |

Step 5 decides whether this is a world or just one nice town. A first check is promising: central St. Petersburg has 3,846 buildings in about 10 km², 59% with a height or floor count, and at least 2,600 open street photos.

## 7. Risks

| Risk | Plan |
|---|---|
| Too few usable façade photos | Façade recipes and local fixes still give a recognisable town |
| Aerial photo cannot be republished | Use it privately to pick roof type and colour, and ship generated textures. Check the land registry's free download service and its terms |
| Share-alike licences | Keep city data separate from game code, and publish the data under the licence it requires |
| Privacy | Façade recipes contain no people or plates. Any photo we do use is blurred. No real person becomes a character |
| Looks fine but is boring alone | Test step 4 with a real friend before adding cities |
| Scope creep | No shooter, quests or NPCs before step 6 |

## 8. Needed from people

1. **A free Mapillary access token**, to look for more façade photos. Enter it through a secure form, never in chat or in this repository.
2. **Local knowledge at step 3:** correct façades you know, and take the 10-screenshot test.
3. **The target laptop at step 1:** open the grey town and read out the fps.

## 9. Credits to show in the game

© OpenStreetMap contributors · Overture Maps Foundation · Microsoft building footprints · Panoramax contributors (CC BY-SA 4.0) · Meta and World Resources Institute canopy height · Copernicus elevation data · Department of Lands and Surveys, Cyprus (if permitted)
