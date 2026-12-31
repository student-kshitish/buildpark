import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
export const centers = [
  [12.9352, 77.6245],
  [12.912, 77.6449],
  [12.9698, 77.75],
  [12.9762, 77.5931],
];
export const merc = ([lat, lon]) => [
  ((lon + 180) / 360) * 16384,
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 8192,
];
export const key = ([x, y]) => Math.floor(x) + "/" + Math.floor(y);
export function decode(bytes, id) {
  let v = new VectorTile(new Pbf(bytes)),
    o = { id, b: [], r: [], n: [], p: [], a: [] };
  for (let k of [
    "building",
    "transportation",
    "transportation_name",
    "poi",
    "water",
    "park",
    "landcover",
  ]) {
    let layer = v.layers[k];
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      let f = layer.feature(i),
        t = f.properties,
        c = t.class,
        name = t.name_en || t["name:en"] || t.name || t.name_int;
      if (
        k === "poi" &&
        (!name ||
          ![
            "shop",
            "restaurant",
            "clothing_store",
            "fast_food",
            "cafe",
            "art_gallery",
            "lodging",
            "garden",
            "park",
            "grocery",
            "bakery",
            "library",
            "museum",
            "monument",
            "ice_cream",
            "bar",
            "beer",
            "books",
            "theatre",
            "cinema",
            "attraction",
            "marketplace",
            "stadium",
            "college",
            "mall",
            "sports_centre",
            "place_of_worship",
            "railway",
            "university",
          ].includes(c))
      )
        continue;
      let paths = f
        .loadGeometry()
        .map((line) =>
          line.map(({ x, y }) => [
            (x * 4096) / layer.extent,
            (y * 4096) / layer.extent,
          ]),
        );
      if (k === "poi") {
        let [x, z] = paths[0][0];
        if (x >= 0 && x < 4096 && z >= 0 && z < 4096)
          o.p.push([x, z, String(name).slice(0, 90), t.subclass || c]);
        continue;
      }
      if (k === "transportation" || k === "transportation_name") {
        if (
          f.type !== 2 ||
          t.brunnel === "tunnel" ||
          t.layer < 0 ||
          !c ||
          c.includes("construction")
        )
          continue;
        for (let line of paths)
          if (line.length > 1) {
            if (k === "transportation") o.r.push([c, line]);
            else if (name) o.n.push([name, line]);
          }
        continue;
      }
      if (f.type !== 3) continue;
      let entry;
      for (let line of paths) {
        let area = 0;
        for (let j = 1; j < line.length; j++)
          area += line[j - 1][0] * line[j][1] - line[j][0] * line[j - 1][1];
        if (!area) continue;
        if (area > 0) {
          entry = [
            k === "building"
              ? Number(t.render_height) || 0
              : k === "water"
                ? "water"
                : "green",
            [line],
          ];
          o[k === "building" ? "b" : "a"].push(entry);
        } else if (entry) entry[1].push(line);
      }
    }
  }
  return o;
}
