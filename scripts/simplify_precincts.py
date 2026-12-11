"""
Simplify the NYC Open Data Police Precincts GeoJSON for fast web rendering.

Reads data/nyc_precincts_raw.geojson and writes a compact, rounded
data/processed/nyc_precincts.geojson keeping only the `precinct` property.
"""

import json
import math
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
INPUT_PATH = BASE_DIR / "data" / "nyc_precincts_raw.geojson"
OUTPUT_PATH = BASE_DIR / "data" / "processed" / "nyc_precincts.geojson"


def _point_line_distance(point, start, end):
    """Perpendicular distance from point to segment start-end."""
    if start == end:
        return math.hypot(point[0] - start[0], point[1] - start[1])
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    t = ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    proj_x = start[0] + t * dx
    proj_y = start[1] + t * dy
    return math.hypot(point[0] - proj_x, point[1] - proj_y)


def douglas_peucker(coords, tolerance):
    """Simplify a coordinate sequence using the Douglas-Peucker algorithm."""
    if len(coords) <= 3:
        return coords

    max_dist = 0.0
    index = 0
    end = len(coords) - 1
    for i in range(1, end):
        dist = _point_line_distance(coords[i], coords[0], coords[end])
        if dist > max_dist:
            max_dist = dist
            index = i

    if max_dist > tolerance:
        left = douglas_peucker(coords[: index + 1], tolerance)
        right = douglas_peucker(coords[index:], tolerance)
        return left[:-1] + right

    return [coords[0], coords[end]]


def simplify_ring(ring, tolerance=0.0004, precision=4):
    """Simplify and round a polygon ring while keeping it closed."""
    simplified = douglas_peucker(ring, tolerance)
    if len(simplified) < 4:
        simplified = ring[:4] if len(ring) >= 4 else ring
    rounded = [[round(pt[0], precision), round(pt[1], precision)] for pt in simplified]
    if rounded and rounded[0] != rounded[-1]:
        rounded.append(rounded[0])
    return rounded


def simplify_geometry(geom, tolerance=0.0004, precision=4):
    """Simplify Polygon or MultiPolygon GeoJSON geometry."""
    gtype = geom["type"]
    coords = geom["coordinates"]
    if gtype == "Polygon":
        return {
            "type": "Polygon",
            "coordinates": [simplify_ring(ring, tolerance, precision) for ring in coords],
        }
    if gtype == "MultiPolygon":
        return {
            "type": "MultiPolygon",
            "coordinates": [
                [simplify_ring(ring, tolerance, precision) for ring in poly]
                for poly in coords
            ],
        }
    return geom


def main():
    if not INPUT_PATH.exists():
        raise SystemExit(f"Missing raw GeoJSON: {INPUT_PATH}")

    with open(INPUT_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    features = []
    for feat in data.get("features", []):
        props = feat.get("properties", {})
        precinct = str(props.get("precinct", "")).strip()
        if not precinct:
            continue
        features.append(
            {
                "type": "Feature",
                "properties": {"precinct": int(precinct)},
                "geometry": simplify_geometry(feat["geometry"]),
            }
        )

    out = {"type": "FeatureCollection", "features": features}
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))

    size_kb = OUTPUT_PATH.stat().st_size / 1024
    print(f"Saved {len(features)} precincts to {OUTPUT_PATH} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
