# Farvolta: plan

*Far + volta (βόλτα), Greek for an evening stroll.*

**Goal:** show someone far away around a real city, together, in first person. They must see the real place.

Status: step 1 works. Updated 31 December 2026.

## 1. Rules

1. **Show actual Street View photos.** No drawn lookalikes.
2. **Never change a photo** where Street View exists, and always use the newest one.
3. **Collisions are invisible** and come from open map data.
4. **Nobody travels anywhere to film.**
5. **It runs on a 2015 laptop** (i5-6300U, Intel HD 520).

An earlier version drew Paphos as 3D buildings. It broke rule 1 and was removed. It is still in the git history.

## 2. How it works

| Part | Choice | Why |
|---|---|---|
| Photos | Google's viewer in the Maps JavaScript API | Official, newest photos, untouched, covers most of the world |
| Movement | Free walking on an invisible map, showing the nearest photo | Feels like a game instead of clicking arrows |
| Between photos | Google's own zoom | Photos are about 10 m apart |
| Solid shapes | Overture Maps and OpenStreetMap | Google's terms forbid tracing Street View |
| Passages | A building with a Google photo inside it is not solid | Arcades and imprecise outlines must not trap anyone |
| No photo ahead | You stop, and the game says why | Better than showing something invented |

## 3. What was checked

| Check | Result |
|---|---|
| Old town coverage | 47 of 57 sampled street spots have a photo within 15 m, 39 of them from Google |
| Age | Every Google photo sampled there is from November 2024 |
| Collisions | 91 random sprints, never inside a building |
| Wall alignment | Follows the real fronts, but up to about 3 m too close to the street |
| St. Petersburg | Works with the same command. Newest photos range from 2016 to 2021 |

## 4. Known limits

- **Movement goes photo by photo.** The zoom softens it, but it is not smooth like a drawn game.
- **Pedestrian lanes have fewer photos**, and the harbour front has only visitors' photos.
- **Only mapped trees are solid.** Paphos has 141. Parked cars, bollards and people are not solid.
- **A Google key is needed** for normal colours.
- Speed on the target laptop is not measured yet.

## 5. Build order

| Step | You get | Passes when |
|---|---|---|
| 1. Walk | Real photos, free walking, invisible walls | Done, except for the test on the target laptop |
| 2. Together | A friend joins through a link. You see each other as characters standing in the photo, and can jump to each other | Two people on different networks walk together for 15 minutes |
| 3. Easy for family | "Follow me" mode: the guide walks, the guest only looks around | Someone who never plays games manages without help |
| 4. Better walls | More trees, corrected outlines, local fixes | A local walks their own streets without odd bumps |
| 5. Fun | Hide and seek, scavenger hunt | People ask to play again |

## 6. Needed from people

1. A Google Maps key, entered in the game and never in chat or in this repository.
2. The target laptop's fps, shown at the top of the screen.
3. A list of places where the walls feel wrong. Press B to see them.
