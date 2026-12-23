from pathlib import Path
import json
import math
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data" / "brocante-boulevard-martin.kml"
OUTPUT = ROOT / "places.js"
NAMESPACE = {"k": "http://www.opengis.net/kml/2.2"}


def average(values):
    return sum(values) / len(values)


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


def edge_measurements(place):
    points = place["xy"]
    edges = []
    for index, (x1, y1) in enumerate(points):
        x2, y2 = points[(index + 1) % len(points)]
        delta_x = x2 - x1
        delta_y = y2 - y1
        edges.append((math.hypot(delta_x, delta_y), math.atan2(delta_y, delta_x)))
    longest = max(edges, key=lambda edge: edge[0])
    shortest = min(edges, key=lambda edge: edge[0])
    return longest, shortest


def project_places(places):
    mean_latitude = average(
        [latitude for place in places for _, latitude in place["geoPoints"]]
    )
    mean_longitude = average(
        [longitude for place in places for longitude, _ in place["geoPoints"]]
    )
    meters_per_degree_latitude = 111320
    meters_per_degree_longitude = 111320 * math.cos(math.radians(mean_latitude))

    def to_meters(point):
        longitude, latitude = point
        return (
            (longitude - mean_longitude) * meters_per_degree_longitude,
            (latitude - mean_latitude) * meters_per_degree_latitude,
        )

    def to_geographic(point):
        x, y = point
        return (
            mean_longitude + x / meters_per_degree_longitude,
            mean_latitude + y / meters_per_degree_latitude,
        )

    for place in places:
        place["xy"] = [to_meters(point) for point in place["geoPoints"]]
        place["center_xy"] = (
            average([x for x, _ in place["xy"]]),
            average([y for _, y in place["xy"]]),
        )

    zones = {}
    for place in places:
        zones.setdefault(place["zone"], []).append(place)

    zone_settings = {}
    for zone, zone_places in zones.items():
        measurements = [edge_measurements(place) for place in zone_places]
        vectors = [
            (math.cos(2 * longest[1]), math.sin(2 * longest[1]))
            for longest, _ in measurements
        ]
        angle = 0.5 * math.atan2(
            average([vector[1] for vector in vectors]),
            average([vector[0] for vector in vectors]),
        )
        zone_settings[zone] = {
            "angle": angle,
            "length": average([longest[0] for longest, _ in measurements]),
            "width": average([shortest[0] for _, shortest in measurements]),
        }

    result = []
    for place in places:
        settings = zone_settings[place["zone"]]
        angle = settings["angle"]
        along = (math.cos(angle), math.sin(angle))
        across = (-math.sin(angle), math.cos(angle))
        center_x, center_y = place["center_xy"]
        half_length = settings["length"] / 2
        half_width = settings["width"] / 2
        corners = [
            (
                center_x + along[0] * half_length + across[0] * half_width,
                center_y + along[1] * half_length + across[1] * half_width,
            ),
            (
                center_x + along[0] * half_length - across[0] * half_width,
                center_y + along[1] * half_length - across[1] * half_width,
            ),
            (
                center_x - along[0] * half_length - across[0] * half_width,
                center_y - along[1] * half_length - across[1] * half_width,
            ),
            (
                center_x - along[0] * half_length + across[0] * half_width,
                center_y - along[1] * half_length + across[1] * half_width,
            ),
        ]
        coordinates = []
        for corner in corners:
            longitude, latitude = to_geographic(corner)
            coordinates.append(
                {"lat": round(latitude, 7), "lng": round(longitude, 7)}
            )
        center_longitude, center_latitude = to_geographic(place["center_xy"])
        result.append(
            {
                "id": place["id"],
                "name": place["name"],
                "description": place["description"],
                "zone": place["zone"],
                "coordinates": coordinates,
                "center": {
                    "lat": round(center_latitude, 7),
                    "lng": round(center_longitude, 7),
                },
            }
        )
    return result


def main():
    root = ET.parse(SOURCE).getroot()
    places = project_places(read_places(root))
    map_data = {
        "name": root.findtext(".//k:Document/k:name", namespaces=NAMESPACE),
        "places": places,
    }
    OUTPUT.write_text(
        "const brocanteMap = "
        + json.dumps(map_data, ensure_ascii=False, indent=2)
        + ";\n",
        encoding="utf-8",
    )
    print(f"Generated {len(places)} rectangular places in {OUTPUT}")


if __name__ == "__main__":
    main()
