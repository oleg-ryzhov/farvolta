# Farvolta: plan

*Far + volta (βόλτα), Greek for an evening stroll.*

**Goal:** show someone far away around a real city, together, in first person. They must see the real place.

Status: steps 1 to 3 are built. Smooth movement is only tested with artificial photos, and walking together only between browsers on one computer. Updated 31 December 2026.

## 1. Rules

1. **Show actual Street View photos.** No drawn lookalikes.
2. **Always use the newest photo**, and never paint into it. Characters stand in front of it. The angle may be corrected for where the walker stands. At the photo's own position it is unchanged.
3. **Collisions are invisible** and come from open map data.
4. **Nobody travels anywhere to film.**
5. **It runs on a 2015 laptop** (i5-6300U, Intel HD 520).

An earlier version drew Paphos as 3D buildings. It broke rule 1 and was removed. It is still in the git history.

## 2. How it works

| Part | Choice | Why |
|---|---|---|
| Photos | Google's Street View Tiles, found through the Maps JavaScript API | Official, newest photos, made for custom renderers |
| Fallback | Google's own viewer | Works without the tile service, but jumps from photo to photo |
| Movement | Free walking on an invisible map, showing the nearest photo | Feels like a game instead of clicking arrows |
| Between photos | Each photo is projected onto the ground and walls, then drawn from the walker's position | Sideways steps and small steps look right |
| Street slope | The tilt of Google's car | Keeps two photos lined up on a hill |
| Solid shapes | Overture Maps and OpenStreetMap | Google's terms forbid tracing Street View |
| Passages | A building with a Google photo inside it is not solid | Arcades and imprecise outlines must not trap anyone |
| Together | Direct browser connections through PeerJS, the inviter is the hub | Free, no server to run, positions stay between the walkers |
| Where the picture is drawn | On each player's own computer | Netlify only hands out files and has no graphics hardware. A rented graphics server costs money per player and hour, and Google's terms do not allow passing its photos on |
| Characters | Small box figures drawn over the photo | The photo itself is untouched |
| No photo ahead | You stop, and the game says why | Better than showing something invented |

## 3. What was checked

| Check | Result |
|---|---|
| Old town coverage | 47 of 57 sampled street spots have a photo within 15 m, 39 of them from Google |
| Age | Every Google photo sampled there is from November 2024 |
| Collisions | 143 random sprints, never inside a building |
| Load | Nothing is drawn while standing still. Moving needs about 4.5 times fewer pixels a second than the first version |
| Next photo | Already loaded when walking, instead of about 0.8 seconds late |
| Changed angle, exact walls | Compared with the correct view of an artificial street: 1.5 m sideways, the error falls from 32 to 13 |
| Changed angle, walls 3 m wrong | Error 27 instead of 32. Sharp, but shopfronts bend at the foot until wall depth is set |
| At the photo's own position | Practically identical to the original |
| Wall alignment | Follows the real fronts, but up to about 3 m too close to the street |
| Together | Three browsers, following, waving, jumping to another city, reload, someone leaving, and the introduction service failing all work |
| St. Petersburg | Works with the same command. Newest photos range from 2016 to 2021 |

## 4. Known limits

- **The new angle is only as good as the walls.** Cars, posts and awnings smear a little from the side.
- **Not yet seen with real Google tiles.** The direction of the tilt correction needs checking first.
- Wall positions are never worked out from the photos, because Google forbids tracing them.
- **Pedestrian lanes have fewer photos**, and the harbour front has only visitors' photos.
- **Only mapped trees are solid.** Paphos has 141. Parked cars, bollards and people are not solid.
- **Some networks block direct connections.** PeerJS has a relay for that, but it is not tested here.
- **A Google key is needed** for normal colours.
- The first version used 90 to 100% of the target laptop's processor and 80% of its graphics. The lighter version is not measured there yet.

## 5. Build order

| Step | You get | Passes when |
|---|---|---|
| 1. Walk | Real photos, free walking, invisible walls | Done, except for the test on the target laptop |
| 2. Together | A friend joins through a link. You see each other as characters standing in the photo, and can jump to each other | Built. Still to do: two people on different networks walk together for 15 minutes |
| 3. Easy for family | "Follow me" mode: the guide walks, the guest only looks around | Built. Still to do: someone who never plays games manages without help |
| 4. Better walls | More trees, corrected outlines, local fixes | A local walks their own streets without odd bumps |
| 5. Fun | Hide and seek, scavenger hunt | People ask to play again |

## 6. Needed from people

1. A Google Maps key, entered in the game and never in chat or in this repository.
2. The target laptop's processor and graphics load while walking, and the fps at the top of the screen.
3. A list of places where the walls feel wrong. Press B to see them.
