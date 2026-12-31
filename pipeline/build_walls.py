"""Build the invisible collision map of a town from open map data.

    python pipeline/build_walls.py towns/paphos.json

Only Overture Maps data (OpenStreetMap and open footprints) goes in. Never trace
anything from Street View: Google's terms forbid it. Downloads are cached in
data/<id>/ and the result is written to web/towns/<id>.json.
"""
import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq
import shapely
from shapely import wkb
from shapely.affinity import affine_transform

ROOT = Path(__file__).resolve().parent.parent
OVERTURE = "overturemaps-us-west-2/release/2026-12-16.0"
BARRIERS = {"wall", "fence", "hedge", "retaining_wall", "city_wall", "guard_rail"}


def overture(theme, kind, bbox, cache):
    path = cache / f"{kind}.parquet"
    if not path.exists():
        data = ds.dataset(f"{OVERTURE}/theme={theme}/type={kind}/", format="parquet",
                          filesystem=fs.S3FileSystem(anonymous=True, region="us-west-2"))
        f = pc.field
        keep = ((f("bbox", "xmin") < bbox[2]) & (f("bbox", "xmax") > bbox[0])
                & (f("bbox", "ymin") < bbox[3]) & (f("bbox", "ymax") > bbox[1]))
        columns = {"building": ["geometry", "class", "level", "min_height", "is_underground"],
                   "land": ["geometry", "class"], "infrastructure": ["geometry", "class", "level"]}[kind]
        pq.write_table(data.to_table(filter=keep, columns=columns), path)
    return pq.read_table(path).to_pylist()


def main(config_path):
    town = json.loads(Path(config_path).read_text(encoding="utf-8"))
    bbox = town["bbox"]
    lon, lat = (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2
    kx, ky = 111320 * math.cos(math.radians(lat)), 110940
    cache = ROOT / "data" / town["id"]
    cache.mkdir(parents=True, exist_ok=True)
    want = [("buildings", "building"), ("base", "land"), ("base", "infrastructure")]
    with ThreadPoolExecutor(3) as pool:
        buildings, land, infra = pool.map(lambda w: overture(*w, bbox, cache), want)

    area = shapely.box(*bbox)

    def local(row):
        g = shapely.force_2d(wkb.loads(row["geometry"]))
        return affine_transform(g, [kx, 0, 0, ky, -lon * kx, -lat * ky]) if g.intersects(area) else None

    def flat(coords):  # decimetres, first point absolute, the rest as steps
        out, px, py = [], 0, 0
        for x, y in coords:
            x, y = round(x * 10), round(y * 10)
            if out and (x, y) == (px, py):
                continue
            out += [x - px, y - py]
            px, py = x, y
        return out

    solid = []
    for b in buildings:
        # Things you can walk under are not walls.
        if b["is_underground"] or b["class"] in ("roof", "carport") or (b["level"] or 0) > 0 or (b["min_height"] or 0) > 2.2:
            continue
        g = local(b)
        for p in getattr(g, "geoms", [g]) if g is not None else []:
            if p.geom_type == "Polygon" and p.area > 3:
                ring = flat(p.simplify(.15).exterior.coords[:-1])
                if len(ring) >= 6:
                    solid.append(ring)
    lines = []
    for r in infra:
        if r["class"] in BARRIERS and not (r["level"] or 0) and (g := local(r)) is not None:
            for p in getattr(g, "geoms", [g]):
                p = p.exterior if p.geom_type == "Polygon" else p
                if p.geom_type in ("LineString", "LinearRing"):
                    lines.append(flat(p.simplify(.15).coords))
    trees = [[round(g.x * 10), round(g.y * 10)] for r in land if r["class"] == "tree"
             and (g := local(r)) is not None and g.geom_type == "Point"]

    out = {"id": town["id"], "name": town["name"], "lat": lat, "lng": lon, "kx": round(kx, 3), "ky": ky,
           "places": town["places"], "buildings": solid, "lines": lines, "trees": trees}
    path = ROOT / "web" / "towns" / f"{town['id']}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    path.with_suffix(".places.json").write_text(json.dumps({"name": town["name"], "places": town["places"]}, ensure_ascii=False), encoding="utf-8")
    print(f"{path.name}: {path.stat().st_size / 1e6:.2f} MB, {len(solid)} buildings, {len(lines)} walls and fences, {len(trees)} trees")


if __name__ == "__main__":
    main(sys.argv[1])
