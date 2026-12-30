"""Build one walkable city square from public data.

    python pipeline/build_city.py cities/paphos-old-town.json

Downloads are cached in data/<id>/ (not committed). The result is a small JSON
file in web/cities/. Nothing here may be specific to one city: anything a place
needs goes in its config file.
"""
import io
import json
import math
import os
import statistics
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import shapely
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import Delaunay
from shapely import wkb
from shapely.affinity import affine_transform
from shapely.geometry import Point, Polygon, box
from shapely.geometry.polygon import orient

ROOT = Path(__file__).resolve().parent.parent
OVERTURE = "overturemaps-us-west-2/release/2026-12-16.0"
FLOOR_M = 3.3
ROAD_WIDTH = {"motorway": 12, "trunk": 11, "primary": 9, "secondary": 7, "tertiary": 6.5, "residential": 5.5,
              "living_street": 5.5, "unclassified": 5.5, "service": 4, "pedestrian": 5, "footway": 2.2,
              "path": 1.6, "steps": 2.6, "cycleway": 2}
WALK = {"pedestrian", "footway", "path", "steps"}


class Frame:
    """Local metres: x east, y north, origin at the centre of the square."""

    def __init__(self, lat, lon):
        self.lat, self.lon = lat, lon
        self.kx, self.ky = 111320 * math.cos(math.radians(lat)), 110940
        self.matrix = [self.kx, 0, 0, self.ky, -lon * self.kx, -lat * self.ky]

    def bbox(self, half):
        return (self.lon - half / self.kx, self.lat - half / self.ky, self.lon + half / self.kx, self.lat + half / self.ky)

    def local(self, geometry):
        return affine_transform(shapely.force_2d(wkb.loads(geometry)), self.matrix)


# ---------- 1. collect ----------

def overture(theme, kind, bbox, cache):
    import pyarrow.compute as pc
    import pyarrow.dataset as ds
    import pyarrow.fs as fs
    import pyarrow.parquet as pq
    path = cache / f"{kind}.parquet"
    if not path.exists():
        data = ds.dataset(f"{OVERTURE}/theme={theme}/type={kind}/", format="parquet",
                          filesystem=fs.S3FileSystem(anonymous=True, region="us-west-2"))
        f = pc.field
        keep = ((f("bbox", "xmin") < bbox[2]) & (f("bbox", "xmax") > bbox[0])
                & (f("bbox", "ymin") < bbox[3]) & (f("bbox", "ymax") > bbox[1]))
        pq.write_table(data.to_table(filter=keep), path)
    return pq.read_table(path).to_pylist()


def aerial(config, bbox, half, cache):
    """RGB array, north up, 5 pixels per metre. None if the city has no aerial source."""
    if not config:
        return None
    path = cache / "aerial.png"
    if not path.exists():
        px = int(half * 2 * 5)
        query = dict(service="WMS", version="1.1.1", request="GetMap", layers=config["layer"], styles="",
                     srs="EPSG:4326", bbox=",".join(f"{v:.7f}" for v in bbox), width=px, height=px, format="image/png")
        raw = urllib.request.urlopen(config["wms"] + "?" + urllib.parse.urlencode(query), timeout=90).read()
        Image.open(io.BytesIO(raw)).convert("RGB").save(path)
    return np.asarray(Image.open(path)).astype(float)


def raster(url, window_of, cache, name):
    import rasterio
    path = cache / f"{name}.npy"
    if not path.exists():
        os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
        if os.environ.get("SSL_CERT_FILE"):
            os.environ.setdefault("CURL_CA_BUNDLE", os.environ["SSL_CERT_FILE"])
        with rasterio.open("/vsicurl/" + url) as src:
            np.save(path, src.read(1, window=window_of(src)))
    return np.load(path).astype(float)


def elevation(frame, half, cache):
    """Ground height on a regular grid, smoothed because the source includes rooftops."""
    from rasterio.windows import from_bounds
    la, lo = math.floor(frame.lat), math.floor(frame.lon)
    name = (f"Copernicus_DSM_COG_10_{'N' if la >= 0 else 'S'}{abs(la):02d}_00_"
            f"{'E' if lo >= 0 else 'W'}{abs(lo):03d}_00_DEM")
    wide = half + 150
    z = raster(f"https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif",
               lambda s: from_bounds(*frame.bbox(wide), s.transform), cache, "elevation")
    z = ndimage.gaussian_filter(ndimage.percentile_filter(z, 30, size=3), 1.3)
    step, n = 10, int(half * 2 // 10) + 1
    c = np.linspace(-half, half, n)
    row = (wide - c) / (2 * wide) * z.shape[0] - .5
    col = (c + wide) / (2 * wide) * z.shape[1] - .5
    rr, cc = np.meshgrid(row, col, indexing="ij")
    grid = ndimage.map_coordinates(z, [rr, cc], order=1, mode="nearest")
    grid -= grid.min()
    return {"n": n, "step": round(2 * half / (n - 1), 4), "z": [round(float(v), 2) for v in grid.ravel()]}  # rows south to north


def canopy(frame, half, cache):
    """Tree tops from the Meta/WRI canopy height map: [x, y, height]."""
    from rasterio.windows import from_bounds
    tiles = 2 ** 9
    tx = int((frame.lon + 180) / 360 * tiles)
    ty = int((1 - math.asinh(math.tan(math.radians(frame.lat))) / math.pi) / 2 * tiles)
    key = "".join(str(((tx >> i) & 1) + 2 * ((ty >> i) & 1)) for i in range(8, -1, -1))
    r = 6378137
    mx, my = math.radians(frame.lon) * r, math.asinh(math.tan(math.radians(frame.lat))) * r
    h = half / math.cos(math.radians(frame.lat))
    a = raster(f"https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/{key}.tif",
               lambda s: from_bounds(mx - h, my - h, mx + h, my + h, s.transform), cache, "canopy")
    s = ndimage.gaussian_filter(a, 1.2)
    top = (s == ndimage.maximum_filter(s, 7)) & (s >= 2)
    k = 2 * half / a.shape[1]
    return [(c * k - half + k / 2, half - rw * k - k / 2, float(a[rw, c])) for rw, c in zip(*np.nonzero(top))]


# ---------- 2. shape ----------

def polygons(g):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon"]


def tidy(p):
    p = orient(p.simplify(.15), 1)
    return p if p.is_valid and p.area > 6 else None


def heights(items):
    """Recorded height, else floors, else the median of the nearest buildings with evidence."""
    for b in items:
        if b["height"]:
            b["h"], b["hs"] = b["height"], "recorded"
            b["f"] = b["floors"] or max(1, round((b["height"] - .6) / FLOOR_M))
        elif b["floors"]:
            b["f"], b["h"], b["hs"] = b["floors"], b["floors"] * FLOOR_M + .7, "floors"
    known = [b for b in items if "h" in b]
    for b in items:
        if "h" not in b:
            near = sorted(known, key=lambda o: o["poly"].centroid.distance(b["poly"].centroid))[:5]
            b["f"] = round(statistics.median([o["f"] for o in near])) if near else 2
            if b["poly"].area < 40:
                b["f"] = 1
            b["h"], b["hs"] = b["f"] * FLOOR_M + .7, "guessed"


def hip_roof(p, slope=.42, cap=3.2):
    """Triangles of a hipped roof over any outline. A point's height is its distance to the edge."""
    p = p.buffer(.35, join_style="mitre")
    edge = shapely.segmentize(p.exterior, 1.6)
    ring = np.array(edge.coords)[:-1]
    cells = shapely.voronoi_polygons(shapely.MultiPoint(ring), only_edges=False)
    mid = {(round(x, 1), round(y, 1)) for c in cells.geoms for x, y in c.exterior.coords}
    mid = [m for m in mid if p.contains(Point(m)) and p.exterior.distance(Point(m)) > .7]
    pts = np.vstack([ring, np.array(mid).reshape(-1, 2)])
    z = [0.0] * len(ring) + [min(cap, p.exterior.distance(Point(m)) * slope) for m in mid]
    tris = []
    for t in Delaunay(pts).simplices:
        a, b, c = pts[t]
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) > .02 and p.contains(Point((a + b + c) / 3)):
            tris += [int(i) for i in (t if area > 0 else t[::-1])]
    return {"v": [int(round(v * 100)) for q, h in zip(pts, z) for v in (q[0], q[1], h)], "t": tris}


# ---------- 3. roofs and greenery from the aerial photo ----------

def look_at_roof(photo, half, p):
    """(kind, colour) measured inside the outline, ignoring the shadowed part."""
    inner = p.buffer(-.8)
    if inner.is_empty:
        inner = p
    mask = Image.new("L", photo.shape[1::-1], 0)
    d = ImageDraw.Draw(mask)
    for q in polygons(inner):
        d.polygon([((x + half) * 5, (half - y) * 5) for x, y in q.exterior.coords], fill=1)
    px = photo[np.asarray(mask) > 0]
    if len(px) < 40:
        return "flat", "#cfc9bf"
    light = px.sum(1)
    lit = px[light >= np.percentile(light, 45)]
    r, g, b = np.median(lit, 0)
    warm = ((px[:, 0] > px[:, 2] * 1.45) & (px[:, 0] > px[:, 1] * 1.15) & (px[:, 0] > 90)).mean()
    return ("tiled" if warm > .42 else "flat"), "#%02x%02x%02x" % (int(r), int(g), int(b))


def green_blobs(photo, half, blocked):
    r, g, b = (ndimage.gaussian_filter(photo[..., i], 4) for i in range(3))
    green = ((2 * g - r - b) / (r + g + b + 1) > .05) & (r + g + b < 330)
    depth = ndimage.gaussian_filter(ndimage.distance_transform_edt(green), 2)
    top = (depth == ndimage.maximum_filter(depth, 21)) & (depth > 6)
    out = []
    for rw, c in zip(*np.nonzero(top)):
        x, y = c / 5 - half, half - rw / 5
        if not blocked.contains(Point(x, y)):
            out.append((x, y, min(9.0, 3 + depth[rw, c] / 5 * 1.3)))
    return out


# ---------- 4. pack ----------

def dm(points):
    """Flat list of whole centimetres."""
    return [int(round(v * 100)) for q in points for v in q[:2]]


def name_of(r):
    return (r.get("names") or {}).get("primary")


def main(config_path):
    cfg = json.loads(Path(config_path).read_text())
    frame, play = Frame(cfg["lat"], cfg["lon"]), cfg["size"] / 2
    half = play + cfg.get("margin", 70)
    cache = ROOT / "data" / cfg["id"]
    cache.mkdir(parents=True, exist_ok=True)
    bbox, area = frame.bbox(half), box(-half, -half, half, half)

    want = [("buildings", "building"), ("transportation", "segment"), ("base", "land_use"),
            ("base", "infrastructure"), ("base", "land"), ("places", "place")]
    with ThreadPoolExecutor(6) as pool:
        got = dict(zip([k for _, k in want], pool.map(lambda w: overture(*w, bbox, cache), want)))
    photo = aerial(cfg.get("aerial"), bbox, half, cache)

    items = []
    for r in got["building"]:
        if r.get("is_underground"):
            continue
        for p in polygons(frame.local(r["geometry"])):
            p = tidy(p)
            if p and p.centroid.within(area):
                items.append({"id": r["id"][:13], "poly": p, "height": r["height"], "floors": r["num_floors"],
                              "use": r["class"] or r["subtype"] or "", "name": name_of(r)})
    heights(items)
    buildings = []
    for b in items:
        kind, color = look_at_roof(photo, half, b["poly"]) if photo is not None else ("flat", "#cfc9bf")
        o = {"id": b["id"], "p": dm(list(b["poly"].exterior.coords)[:-1]), "h": round(b["h"], 1), "f": b["f"],
             "hs": b["hs"], "use": b["use"], "roof": kind, "rc": color}
        if b["name"]:
            o["name"] = b["name"]
        if kind == "tiled":
            o["hip"] = hip_roof(b["poly"])
        buildings.append(o)
    solid = shapely.union_all([b["poly"] for b in items])

    roads = []
    for r in got["segment"]:
        if r["subtype"] != "road" or r["class"] not in ROAD_WIDTH:
            continue
        g = frame.local(r["geometry"]).intersection(area)
        paved = any(s["value"] == "paving_stones" for s in r.get("road_surface") or [])
        for line in getattr(g, "geoms", [g]):
            if line.geom_type == "LineString" and line.length > 1:
                roads.append({"id": r["id"][:13], "p": dm(line.coords), "w": ROAD_WIDTH[r["class"]], "k": r["class"],
                              "walk": r["class"] in WALK, "paved": paved or r["class"] in WALK, "name": name_of(r)})

    kinds = {"park": "grass", "grass": "grass", "garden": "grass", "playground": "grass", "plaza": "plaza",
             "pedestrian": "plaza", "parking": "parking"}
    areas = [{"k": kinds[r["class"]], "p": dm(p.exterior.coords)} for t in ("land_use", "infrastructure") for r in got[t]
             if r["class"] in kinds for p in polygons(frame.local(r["geometry"]).intersection(area))]

    lanes = shapely.union_all([shapely.LineString(np.array(r["p"]).reshape(-1, 2) / 100).buffer(r["w"] / 2 - .4)
                               for r in roads]) if roads else Polygon()
    blocked = shapely.union_all([solid.buffer(.8), lanes])
    found = canopy(frame, half, cache)
    found += [(p.x, p.y, 6.0) for r in got["land"] if r["class"] == "tree" for p in [frame.local(r["geometry"])] if p.geom_type == "Point"]
    if photo is not None:
        found += green_blobs(photo, half, blocked)
    trees = []
    for x, y, h in found:
        if area.contains(Point(x, y)) and not blocked.contains(Point(x, y)) and all(math.hypot(x - t[0], y - t[1]) > 2.6 for t in trees):
            trees.append([round(x, 1), round(y, 1), round(min(h, 14), 1)])

    places = []
    for r in got["place"]:
        p = frame.local(r["geometry"])
        if name_of(r) and p.within(area) and (r.get("confidence") or 0) >= .6 and r.get("operating_status") in (None, "open"):
            places.append({"n": name_of(r)[:34], "x": round(p.x, 1), "y": round(p.y, 1)})

    credits = ["© OpenStreetMap contributors (ODbL)", "Overture Maps Foundation", "Microsoft building footprints",
               "Tree heights: Meta and World Resources Institute (CC BY 4.0)", "Ground height: Copernicus DEM"]
    if photo is not None:
        credits.append(cfg["aerial"]["credit"])
    out = {"id": cfg["id"], "name": cfg["name"], "lat": cfg["lat"], "lon": cfg["lon"], "half": half, "play": play,
           "style": cfg["style"], "spawn": cfg.get("spawn"), "canopies": cfg.get("canopies", []), "fixes": cfg.get("fixes", {}), "credits": credits,
           "terrain": elevation(frame, half, cache), "buildings": buildings, "roads": roads, "areas": areas,
           "trees": trees, "places": places}
    path = ROOT / "web" / "cities" / f"{cfg['id']}.json"
    path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    count = lambda k, v: sum(b[k] == v for b in buildings)
    print(f"{path.name}: {path.stat().st_size / 1024:.0f} KB, {len(buildings)} buildings "
          f"(height recorded {count('hs', 'recorded')}, from floors {count('hs', 'floors')}, guessed {count('hs', 'guessed')}; "
          f"tiled {count('roof', 'tiled')}), {len(roads)} roads, {len(areas)} areas, {len(trees)} trees, {len(places)} places, "
          f"hill {max(out['terrain']['z']):.1f} m")


if __name__ == "__main__":
    main(sys.argv[1])
