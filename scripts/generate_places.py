from pathlib import Path
import json
import math
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data" / "brocante-boulevard-martin.kml"
OUTPUT = ROOT / "places.js"
NAMESPACE = {"k": "http://www.opengis.net/kml/2.2"}
WIDTH = 700
HEIGHT = 1000
PADDING = 60


def read_places(root):
    places = []
    for folder in root.findall(".//k:Folder", NAMESPACE):
        zone = folder.findtext("k:name", namespaces=NAMESPACE)
        for placemark in folder.findall("k:Placemark", NAMESPACE):
            name = placemark.findtext("k:name", namespaces=NAMESPACE)
            description = placemark.findtext("k:description", namespaces=NAMESPACE) or ""
            coordinates = placemark.findtext(".//k:coordinates", namespaces=NAMESPACE)
            points = []
            for value in coordinates.split():
                longitude, latitude, *_ = (float(part) for part in value.split(","))
                points.append((longitude, latitude))
            if len(points) > 1 and points[0] == points[-1]:
                points.pop()
            places.append(
                {
                    "id": name,
                    "name": name,
                    "description": description,
                    "zone": zone,
                    "geoPoints": points,
                }
            )
    return places


def project_places(places):
    point_count = sum(len(place["geoPoints"]) for place in places)
    mean_latitude = sum(
        latitude for place in places for _, latitude in place["geoPoints"]
    ) / point_count
    longitude_scale = math.cos(math.radians(mean_latitude))
    projected = []
    for place in places:
        points = [
            (longitude * longitude_scale, latitude)
            for longitude, latitude in place["geoPoints"]
        ]
        projected.append((place, points))

    all_points = [point for _, points in projected for point in points]
    min_x = min(point[0] for point in all_points)
    max_x = max(point[0] for point in all_points)
    min_y = min(point[1] for point in all_points)
    max_y = max(point[1] for point in all_points)
    scale = min(
        (WIDTH - 2 * PADDING) / (max_x - min_x),
        (HEIGHT - 2 * PADDING) / (max_y - min_y),
    )
    offset_x = (WIDTH - (max_x - min_x) * scale) / 2
    offset_y = (HEIGHT - (max_y - min_y) * scale) / 2

    result = []
    for place, points in projected:
        svg_points = [
            (
                offset_x + (x - min_x) * scale,
                offset_y + (max_y - y) * scale,
            )
            for x, y in points
        ]
        label_x = sum(point[0] for point in svg_points) / len(svg_points)
        label_y = sum(point[1] for point in svg_points) / len(svg_points)
        coordinates = [
            {"lat": round(latitude, 7), "lng": round(longitude, 7)}
            for longitude, latitude in place["geoPoints"]
        ]
        center = {
            "lat": round(
                sum(latitude for _, latitude in place["geoPoints"])
                / len(place["geoPoints"]),
                7,
            ),
            "lng": round(
                sum(longitude for longitude, _ in place["geoPoints"])
                / len(place["geoPoints"]),
                7,
            ),
        }
        result.append(
            {
                "id": place["id"],
                "name": place["name"],
                "description": place["description"],
                "zone": place["zone"],
                "coordinates": coordinates,
                "center": center,
                "points": [[round(x, 2), round(y, 2)] for x, y in svg_points],
                "label": [round(label_x, 2), round(label_y, 2)],
            }
        )
    return result


def main():
    root = ET.parse(SOURCE).getroot()
    places = project_places(read_places(root))
    map_data = {
        "name": root.findtext(".//k:Document/k:name", namespaces=NAMESPACE),
        "width": WIDTH,
        "height": HEIGHT,
        "places": places,
    }
    OUTPUT.write_text(
        "const brocanteMap = "
        + json.dumps(map_data, ensure_ascii=False, indent=2)
        + ";\n",
        encoding="utf-8",
    )
    print(f"Generated {len(places)} places in {OUTPUT}")


if __name__ == "__main__":
    main()
