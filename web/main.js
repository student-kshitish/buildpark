import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as V from "./voice.js";
import * as N from "./npc.js";
import CAST from "./cast.js";
import { web as webPreview } from "./preview.js";
const web = window.BUILDPARK_PREVIEW ? webPreview : null;
const $ = (s) => document.querySelector(s),
  world = $("#world"),
  tags = $("#tags"),
  ui = $("#ui"),
  veil = $("#veil"),
  aside = $("aside");
const cities = ["Koramangala", "HSR Layout", "Whitefield", "Cubbon Park"],
  zones = cities.map(() => "Asia/Kolkata"),
  names = [
    "Mahayogi Vemana Road",
    "17th Cross Road",
    "Immadihalli Road",
    "Park paths",
  ];
const people = [
  [
    "Mira",
    "Hardware founder",
    "Health sensors • Looking for an industrial designer",
    "#ff957a",
    -5,
    2,
  ],
  [
    "Ken",
    "Design engineer",
    "Prototyping • Available for a hackathon",
    "#73bee9",
    -2,
    8,
  ],
  [
    "Zoya",
    "ML engineer",
    "Voice AI • Needs a frontend partner",
    "#ffce56",
    9,
    -4,
  ],
  [
    "Pip",
    "Club curator",
    "Project tours and public updates",
    "#c0a1fc",
    -1,
    -4,
  ],
  ["Bo", "City guide", "Travel and local time", "#7adaca", -10, 5],
];
const seeds = [
  {
    title: "PulsePatch",
    desc: "A reusable sensor for home rehabilitation.",
    ask: "Would you wear this during a workout?",
    owner: 0,
  },
  {
    title: "LoopKit",
    desc: "A tactile interface kit for rapid prototypes.",
    ask: "Which control should I prototype first?",
    owner: 1,
  },
  {
    title: "Boli",
    desc: "Voice notes for multilingual teams.",
    ask: "How should we handle mixed languages?",
    owner: 2,
  },
];
let d = {
  city: 0,
  name: "Guest",
  color: "#bbf568",
  projects: [],
  feedback: {},
  requests: [],
  connections: [],
  blocked: [],
  events: [],
  saved: [],
  memory: "",
  profile: false,
  day: true,
};
const onServer = !!window.BUILDPARK_SERVER;
// ?guest keeps this tab separate, so one person can test with two players in one browser.
const oneTab = onServer && new URLSearchParams(location.search).has("guest");
const deviceKey =
  "buildpark_founders_5";
const deviceStore = () => (oneTab ? sessionStorage : localStorage);
try {
  Object.assign(d, JSON.parse(deviceStore().getItem(deviceKey) || "{}"));
} catch {}
let near = "",
  scene,
  camera,
  renderer,
  group,
  hero,
  buddy,
  light,
  sky,
  angle = 0,
  zoom = 1,
  goal = null,
  keys = {},
  tick = 0,
  dirty = true,
  points = [],
  blocked = [],
  timer,
  mode = "Explore",
  seed = 9;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  box = new T.BoxGeometry(),
  sphere = new T.IcosahedronGeometry(1, 0),
  round = new T.CylinderGeometry(0.5, 0.5, 1, 32),
  mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    flatShading: true,
  });
function shape(x, y, z, w, h, l, c, g = box, rot = 0, parent = group) {
  let m = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }),
  );
  m.position.set(x, y, z);
  m.scale.set(w, h, l);
  m.rotation.y = rot;
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
function batch() {
  let parts = [];
  for (let m of [...group.children]) {
    if (!m.isMesh || m.material.map) continue;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    m.updateMatrix();
    g.applyMatrix4(m.matrix);
    let a = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < a.length; i += 3) m.material.color.toArray(a, i);
    g.setAttribute("color", new T.BufferAttribute(a, 3));
    parts.push(g);
    group.remove(m);
    m.material.dispose();
  }
  let m = new T.Mesh(mergeGeometries(parts), mat);
  m.castShadow = m.receiveShadow = true;
  group.add(m);
}
function sign(x, y, z, w, h, label, bg, fg) {
  let c = document.createElement("canvas");
  c.width = 1024;
  c.height = Math.round((1024 * h) / w);
  let a = c.getContext("2d");
  a.fillStyle = bg;
  a.fillRect(0, 0, c.width, c.height);
  a.fillStyle = fg;
  a.font = "900 " + c.height * 0.66 + "px Arial";
  a.textAlign = "center";
  a.textBaseline = "middle";
  a.fillText(label, 512, c.height * 0.54, 955);
  let tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 2;
  let m = shape(x, y, z, w, h, 0.1, bg);
  m.material = new T.MeshBasicMaterial({ map: tex });
  return m;
}
const geoBall = new T.IcosahedronGeometry(0.5, 1),
  gem = new T.IcosahedronGeometry(0.5, 0),
  tube = new T.CylinderGeometry(0.5, 0.5, 1, 10),
  cone = new T.CylinderGeometry(0.34, 0.5, 1, 9),
  pointed = new T.ConeGeometry(0.5, 1, 7);
const chalk = "#fff7e4",
  rubber = "#202739",
  glass = "#2d5166",
  brass = "#f7b635",
  sage = "#1f6448",
  coffee = "#39231e";
let actors = [],
  moving = !matchMedia("(prefers-reduced-motion: reduce)").matches,
  sim = 0,
  trip = 0,
  roles = [],
  lane,
  focusAngle = 0,
  cast = [];
const actorMat = new T.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
  }),
  shadowMat = new T.MeshBasicMaterial({
    color: "#25313b",
    opacity: 0.29,
    transparent: true,
    depthWrite: false,
  }),
  shadowG = new T.CircleGeometry(1, 16);
function rig(parent) {
  let g = new T.Group();
  parent.add(g);
  return g;
}
function part(g, c, x, y, z, w, h, l, geo = geoBall, rx = 0, rz = 0, ry = 0) {
  let m = new T.Mesh(geo, actorMat);
  m.userData.tint = c;
  m.position.set(x, y, z);
  m.scale.set(w, h, l);
  m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}
function bar(g, c, a, b, w, h = w, geo = tube) {
  let u = new T.Vector3(...a),
    v = new T.Vector3(...b),
    center = u.clone().lerp(v, 0.5),
    m = part(g, c, ...center.toArray(), w, u.distanceTo(v), h, geo);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.sub(u).normalize());
  return m;
}
function bake(o) {
  let list = [];
  for (let m of [...o.children]) {
    if (m.isGroup) {
      bake(m);
      continue;
    }
    if (!m.userData.tint) continue;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    m.updateMatrix();
    g.applyMatrix4(m.matrix);
    g.deleteAttribute("uv");
    g.computeVertexNormals();
    let col = new T.Color(m.userData.tint),
      a = new Float32Array(g.attributes.position.count * 3);
    for (let j = 0; j < a.length; j += 3) col.toArray(a, j);
    g.setAttribute("color", new T.BufferAttribute(a, 3));
    list.push(g);
    o.remove(m);
  }
  if (list.length) {
    let m = new T.Mesh(mergeGeometries(list), actorMat);
    m.receiveShadow = true;
    o.add(m);
  }
}
function shade(g, w, l) {
  let m = new T.Mesh(shadowG, shadowMat);
  m.rotation.x = -Math.PI / 2;
  m.scale.set(w, l, 1);
  m.position.y = 0.034;
  g.add(m);
}
function human(c, role = "walk") {
  let p = rig(group),
    skin = ["#a15d39", "#cc8254", "#995031", "#dc9962"][Math.floor(rand() * 4)],
    hair = rand() > 0.45 ? "#38261e" : "#221f2b",
    cop = role === "police",
    pants = cop ? "#99764b" : rand() > 0.5 ? "#314560" : "#303348";
  if (cop) c = "#c59b61";
  let limbs = [];
  part(p, c, 0, 1.09, 0, 0.53, 0.55, 0.346, cone, Math.PI);
  part(p, c, 0, 1.32, 0, 0.565, 0.24, 0.37);
  part(p, pants, 0, 0.815, 0, 0.431, 0.21, 0.34);
  part(p, skin, 0, 1.46, 0, 0.174, 0.21, 0.17, tube);
  part(p, skin, 0, 1.66, 0.014, 0.406, 0.482, 0.405);
  part(p, hair, 0, 1.795, -0.028, 0.468, 0.311, 0.467);
  part(p, hair, 0, 1.68, -0.126, 0.424, 0.31, 0.223);
  part(p, skin, 0, 1.636, 0.214, 0.065, 0.073, 0.05, gem);
  for (let i of [-1, 1]) {
    part(p, rubber, 0.086 * i, 1.68, 0.197, 0.036, 0.049, 0.024);
    part(p, skin, 0.198 * i, 1.64, 0.012, 0.063, 0.1, 0.077);
    let leg = rig(p);
    leg.position.set(i * 0.112, 0.85, 0);
    bar(leg, pants, [0, 0, 0], [0, -0.39, 0.013], 0.204, 0.223, cone);
    let knee = rig(leg);
    knee.position.set(0, -0.385, 0.014);
    leg.userData.knee = knee;
    bar(knee, pants, [0, 0, 0], [0, -0.355, -0.04], 0.16, 0.171, cone);
    part(knee, chalk, 0, -0.37, 0.02, 0.194, 0.159, 0.342);
    part(knee, rubber, 0, -0.421, 0.03, 0.18, 0.049, 0.305, tube);
    let arm = rig(p);
    arm.position.set(0.237 * i, 1.32, 0);
    bar(arm, c, [0, 0.026, 0], [i * 0.064, -0.268, -0.018], 0.162, 0.16, cone);
    bar(
      arm,
      skin,
      [i * 0.061, -0.236, -0.015],
      [i * 0.06, -0.516, 0.075],
      0.108,
      0.119,
      cone,
    );
    part(arm, skin, i * 0.06, -0.531, 0.079, 0.118, 0.154, 0.113);
    if (cop) {
      part(p, coffee, 0.204 * i, 1.405, 0, 0.112, 0.038, 0.181, box);
      part(p, brass, 0.2 * i, 1.43, 0, 0.055, 0.022, 0.047, box);
    }
    limbs.push(leg, arm);
  }
  if (cop) {
    part(p, coffee, 0, 0.912, 0, 0.423, 0.08, 0.35, tube);
    part(p, brass, 0.124, 1.27, 0.183, 0.08, 0.097, 0.026, gem);
    part(p, "#a78250", 0, 1.902, 0, 0.487, 0.14, 0.48, cone, Math.PI);
    part(p, coffee, 0, 1.846, 0.134, 0.422, 0.05, 0.376, tube);
    part(p, brass, 0, 1.906, 0.221, 0.062, 0.078, 0.037, gem);
  } else if (role === "player" || role === "builder") {
    part(p, c, 0, 1.851, 0, 0.48, 0.24, 0.49);
    part(p, c, 0, 1.827, 0.188, 0.448, 0.056, 0.403, tube);
    part(p, "#a6542d", 0, 1.133, -0.211, 0.419, 0.55, 0.234);
    part(p, "#df975e", 0, 1.087, -0.3, 0.35, 0.288, 0.122);
    for (let i of [-1, 1])
      bar(
        p,
        coffee,
        [0.155 * i, 1.407, -0.06],
        [0.164 * i, 1.066, 0.158],
        0.059,
      );
  } else if (rand() < 0.42) {
    part(p, hair, 0, 1.565, -0.198, 0.38, 0.497, 0.24);
    part(p, c, 0, 0.821, 0, 0.558, 0.366, 0.453, cone);
  }
  p.userData.limbs = limbs;
  bake(p);
  shade(p, 0.39, 0.28);
  return p;
}
function gait(p, t, amp) {
  let l = p.userData.limbs;
  if (!l) return;
  let k = Math.sin(t) * amp;
  l[0].rotation.x = k;
  l[1].rotation.x = -k * 0.85;
  l[2].rotation.x = -k;
  l[3].rotation.x = k * 0.85;
  if (!l[0].userData.knee) return;
  l[0].userData.knee.rotation.x = Math.max(0, -Math.cos(t)) * amp * 0.95;
  l[2].userData.knee.rotation.x = Math.max(0, Math.cos(t)) * amp * 0.95;
}
function person(x, z, c, bot = false, me = false) {
  let p;
  if (bot) {
    p = rig(group);
    part(p, c, 0, 0.91, 0, 0.53, 0.73, 0.53);
    part(p, c, 0, 1.475, 0, 0.84, 0.73, 0.74);
    part(p, rubber, 0, 1.49, 0.22, 0.731, 0.445, 0.365);
    for (let i of [-1, 1]) {
      part(p, "#88ffe7", i * 0.126, 1.51, 0.391, 0.079, 0.138, 0.045);
      part(p, chalk, i * 0.384, 0.967, 0, 0.188, 0.38, 0.247);
    }
    part(p, chalk, 0, 1.902, 0, 0.044, 0.24, 0.044, tube);
    part(p, c, 0, 2.034, 0, 0.166, 0.166, 0.166);
    bake(p);
    shade(p, 0.43, 0.32);
  } else p = human(c, me ? "player" : "builder");
  p.position.set(x, 0, z);
  return p;
}
function dog() {
  let p = rig(group),
    c = rand() < 0.5 ? "#bb6f34" : "#dfab63";
  part(p, c, 0, 0.48, 0, 0.326, 0.4, 0.826);
  part(p, chalk, 0, 0.48, 0.23, 0.31, 0.395, 0.36);
  part(p, c, 0, 0.725, 0.332, 0.346, 0.367, 0.334);
  part(p, chalk, 0, 0.671, 0.475, 0.21, 0.17, 0.24);
  part(p, coffee, 0, 0.704, 0.584, 0.093, 0.072, 0.079);
  part(p, "#e84c39", 0, 0.593, 0.294, 0.302, 0.072, 0.304, tube);
  let limbs = [];
  for (let i of [-1, 1]) {
    part(
      p,
      c,
      i * 0.117,
      0.909,
      0.299,
      0.142,
      0.224,
      0.135,
      pointed,
      0,
      -i * 0.23,
    );
    part(p, coffee, i * 0.077, 0.756, 0.482, 0.039, 0.048, 0.043);
    for (let j of [-1, 1]) {
      let l = rig(p);
      l.position.set(i * 0.098, 0.46, j * 0.235);
      bar(l, c, [0, 0, 0], [0, -0.4, j * 0.02], 0.089, 0.102, cone);
      part(l, chalk, 0, -0.414, 0.039, 0.114, 0.091, 0.163);
      limbs.push(l);
    }
  }
  let tail = rig(p);
  tail.position.set(0, 0.49, -0.289);
  bar(tail, c, [0, 0, 0], [0, 0.273, -0.23], 0.079);
  bar(tail, chalk, [0, 0.27, -0.23], [0, 0.386, -0.206], 0.066);
  p.userData = { limbs, tail };
  bake(p);
  shade(p, 0.3, 0.58);
  return p;
}
function vehicle(type) {
  let p = rig(group),
    auto = type === "auto",
    bike = type === "delivery",
    color = ["#d76c47", "#5093b7", "#fff2e0", "#276b70", "#f4b758"][
      Math.floor(rand() * 5)
    ];
  const B = (col, x, y, z, w, h, l, g = box, r = 0) =>
    part(p, col, x, y, z, w, h, l, g, r);
  function wheel(x, z, r) {
    part(p, rubber, x, r, z, 2 * r, 0.18, 2 * r, tube, 0, Math.PI / 2);
    part(
      p,
      "#acb4b8",
      x,
      r,
      z,
      1.13 * r,
      0.198,
      1.13 * r,
      tube,
      0,
      Math.PI / 2,
    );
  }
  if (auto) {
    B(sage, 0, 0.617, -0.13, 1.36, 0.71, 2.12);
    B(sage, 0, 0.66, 0.869, 1.32, 0.731, 0.743, tube);
    B("#f4c02c", 0, 1.695, -0.076, 1.434, 0.206, 2.235);
    B(brass, 0, 1.288, 0.903, 1.19, 0.725, 0.18, box, -0.22);
    B(glass, 0, 1.297, 0.984, 1.055, 0.533, 0.058, box, -0.22);
    B(brass, 0, 1.302, -1.157, 1.37, 0.659, 0.118);
    B(glass, 0, 1.309, -1.22, 0.96, 0.39, 0.052);
    B(coffee, 0, 1.094, -0.688, 1.11, 0.462, 0.32);
    B("#d39a6a", 0, 1.235, 0.458, 0.264, 0.33, 0.26, gem);
    wheel(0, 1.068, 0.254);
    B(brass, 0, 0.599, 1.252, 0.478, 0.135, 0.041);
    for (let i of [-1, 1]) {
      wheel(i * 0.606, -0.815, 0.264);
      B(brass, i * 0.609, 1.279, 0.018, 0.077, 0.712, 0.067);
      B(chalk, i * 0.408, 0.785, 1.173, 0.18, 0.18, 0.121, gem);
      B("#de4c36", i * 0.508, 0.669, -1.209, 0.117, 0.225, 0.079);
      B(brass, i * 0.68, 0.938, -0.119, 0.053, 0.08, 2.2);
    }
  } else if (bike) {
    wheel(0, -0.602, 0.263);
    wheel(0, 0.65, 0.263);
    B("#e95327", 0, 0.55, -0.24, 0.485, 0.435, 1.104, geoBall);
    B(rubber, 0, 0.76, -0.214, 0.454, 0.17, 0.898, geoBall);
    B("#fa5e27", 0, 0.766, 0.535, 0.467, 0.647, 0.29, geoBall, -0.25);
    B(chalk, 0, 1.008, 0.59, 0.33, 0.216, 0.158);
    B(rubber, 0, 1.03, 0.424, 0.772, 0.057, 0.069);
    B("#ee4a27", 0, 1.037, -0.669, 0.639, 0.605, 0.549);
    B("#ffba42", 0, 1.22, -0.669, 0.665, 0.086, 0.568);
    B(chalk, 0, 1.01, -0.95, 0.284, 0.176, 0.026);
    B("#ed4921", 0, 1.087, -0.047, 0.552, 0.708, 0.395, geoBall, 0.18);
    B(brass, 0, 1.578, 0.048, 0.471, 0.476, 0.487);
    B(rubber, 0, 1.567, 0.171, 0.464, 0.218, 0.35);
    for (let i of [-1, 1]) {
      bar(
        p,
        "#e9562d",
        [i * 0.19, 1.297, 0.01],
        [i * 0.34, 1.04, 0.426],
        0.134,
      );
      bar(p, rubber, [i * 0.1, 0.87, 0], [i * 0.231, 0.66, 0.226], 0.203);
      bar(p, rubber, [i * 0.231, 0.665, 0.226], [i * 0.21, 0.38, 0.108], 0.151);
      B(chalk, i * 0.21, 0.356, 0.167, 0.189, 0.117, 0.287);
    }
  } else {
    B(color, 0, 0.628, 0, 1.834, 0.672, 3.876);
    B(color, 0, 0.705, 0, 2.024, 0.797, 4.55, geoBall);
    B(glass, 0, 1.135, -0.134, 1.797, 0.92, 3.216, geoBall);
    B(color, 0, 1.489, -0.23, 1.508, 0.206, 1.926, geoBall);
    B(rubber, 0, 0.488, 1.949, 0.839, 0.197, 0.05);
    B(chalk, 0, 0.537, -1.961, 0.531, 0.16, 0.038);
    for (let i of [-1, 1]) {
      wheel(i * 0.85, 1.211, 0.324);
      wheel(i * 0.85, -1.228, 0.324);
      B(chalk, i * 0.638, 0.756, 1.931, 0.39, 0.176, 0.073);
      B("#cf392d", i * 0.642, 0.798, -1.943, 0.473, 0.19, 0.08);
      B(color, i * 0.877, 1.054, 0.741, 0.216, 0.165, 0.259, gem);
    }
  }
  bake(p);
  shade(p, bike ? 0.41 : auto ? 0.91 : 1.12, bike ? 1.1 : auto ? 1.51 : 2.313);
  return p;
}
function route(a, p) {
  let path = a.l,
    run = [0],
    best = Infinity,
    m = 0;
  for (let i = 1; i < path.length; i++) {
    let [x, z] = path[i - 1],
      [u, v] = path[i],
      l = Math.hypot(u - x, v - z);
    run.push(run[i - 1] + l);
    let t = Math.max(
        0,
        Math.min(
          1,
          ((p[0] - x) * (u - x) + (p[1] - z) * (v - z)) / (l * l || 1),
        ),
      ),
      r = dist(p, [x + (u - x) * t, z + (v - z) * t]);
    if (r < best) {
      best = r;
      m = run[i - 1] + l * t;
    }
  }
  let lo = Math.max(1, m - 76),
    hi = Math.min(run.at(-1) - 1, m + 76);
  function sample(s, off = 0) {
    let i = 1;
    while (i < path.length - 1 && run[i] < s) i++;
    let [x, z] = path[i - 1],
      [u, v] = path[i],
      ang = Math.atan2(v - z, u - x);
    return [
      x + (s - run[i - 1]) * Math.cos(ang) + off * Math.sin(ang),
      z + (s - run[i - 1]) * Math.sin(ang) - off * Math.cos(ang),
      ang,
    ];
  }
  return { a, m, best, lo, hi, len: hi - lo, sample };
}
function routes(p, park) {
  return roads
    .filter(
      (a) =>
        within(p, a.box, 91) &&
        (park
          ? a.c === "path"
          : ["primary", "secondary", "tertiary", "minor", "trunk"].includes(
              a.c,
            )),
    )
    .map((a) => route(a, p))
    .filter((a) => a.len > 26 && a.best < 87)
    .sort(
      (a, b) =>
        a.best -
        b.best +
        Math.max(0, 55 - a.len) * 0.65 -
        Math.max(0, 55 - b.len) * 0.65,
    );
}
function starting() {
  let candidates = routes([0, 0], d.city === 3);
  for (let a of candidates) {
    let s = Math.max(
        a.lo + Math.min(14, a.len * 0.3),
        Math.min(a.m, a.hi - Math.min(14, a.len * 0.3)),
      ),
      [x, z, theta] = a.sample(s);
    if (!solid([x, z], blocks)) {
      spawn = [x, z];
      focusAngle = -Math.PI / 2 - theta + (a.hi - s < s - a.lo ? Math.PI : 0);
      angle = focusAngle;
      break;
    }
  }
}
function spawnLife(p) {
  actors = [];
  let walking = routes(p, true),
    driving = routes(p, false),
    paths =
      d.city === 3 && walking.length
        ? walking
        : driving.length
          ? driving
          : walking;
  if (!paths.length) return;
  lane = paths[0];
  let palette = [
    "#ff865a",
    "#296cb1",
    "#2b917e",
    "#e4a230",
    "#97579f",
    "#f3ede4",
    "#304979",
    "#ad435c",
  ];
  function add(a, type, offset, fwd, side) {
    let car = ["auto", "delivery", "car"].includes(type),
      pet = type === "dog",
      obj = car
        ? vehicle(type)
        : pet
          ? dog()
          : human(palette[actors.length % 8], type);
    let len = a.len,
      s = a.m + offset;
    if (s < a.lo || s > a.hi) s = a.lo + ((((s - a.lo) % len) + len) % len);
    for (let j = 0; j < 9; j++) {
      let pt = a.sample(s, side);
      if (
        !actors.some(
          (b) => dist(b.a.sample(b.s, b.side), pt) < (car || b.car ? 3 : 1.3),
        ) &&
        dist(pt, p) > 2.9
      )
        break;
      if (j === 8) {
        if (type !== "police" && type !== "dog") {
          group.remove(obj);
          return;
        }
        break;
      }
      s = a.lo + ((s - a.lo + 6.24) % len);
    }
    actors.push({
      type,
      obj,
      a,
      s,
      dir: fwd,
      side,
      car,
      pet,
      speed: car
        ? type === "delivery"
          ? 5.7
          : type === "auto"
            ? 4.4
            : 4.9
        : pet
          ? 1.68
          : type === "police"
            ? 0.85
            : 1.11 + rand() * 0.26,
      step: rand() * 6,
      delay: 0,
      stop: 5 + rand() * 8,
    });
  }
  for (let [j, a] of driving.slice(0, 5).entries()) {
    if (d.city === 3 && a.best > 68) continue;
    let w = (widths[a.a.c] || 6) * 0.237,
      sgn = a.hi - a.m >= a.m - a.lo ? 1 : -1;
    for (let k = 0; k < Math.min(j ? 3 : 7, Math.floor(a.len / 11)); k++) {
      let dir = k % 2 ? -sgn : sgn;
      add(
        a,
        ["auto", "delivery", "car", "auto", "car", "delivery", "car"][
          (k + j) % 7
        ],
        [10, 22, 35, 52, -16, -30, -54][k] * sgn,
        dir,
        dir * w,
      );
    }
  }
  for (let [j, a] of paths.slice(0, 4).entries()) {
    let width = a.a.c === "path" ? 0.71 : (widths[a.a.c] || 6) * 0.5 + 0.62,
      dir = a.hi - a.m >= a.m - a.lo ? 1 : -1;
    for (let k = 0; k < (j ? 4 : 9); k++) {
      let type = k === 1 && !j ? "police" : k === 0 && j < 2 ? "dog" : null;
      if (!type) continue;
      add(
        a,
        type,
        [5, 9, 13, 18, -7, -16, 27, 34, -26][k] * dir,
        k % 2 ? dir : -dir,
        (k % 2 ? -1 : 1) * width,
      );
    }
  }
  animateLife(0);
}
function animateLife(dt) {
  sim += dt;
  for (let a of actors) {
    let { obj: o, car, pet } = a,
      drive = dt;
    if (talkingTo(a)) {
      if (hero) o.rotation.y = Math.atan2(hero.position.x - o.position.x, hero.position.z - o.position.z);
      if (!car) gait(o, 0, 0);
      continue;
    }
    if (a.type === "police" && zone === 1 && patrol) {
      let to = patrol.s + (patrol.moving ? patrol.dir * 0.82 * ((performance.now() - patrol.at) / 1000) : 0);
      a.s += (Math.max(a.a.lo, Math.min(a.a.hi, to)) - a.s) * Math.min(1, dt * 4);
      a.dir = patrol.dir;
      a.stop = 9;
      a.delay = 0;
      drive = 0;
      if (patrol.moving) a.step += dt * 4;
    }
    if (!car || a.type === "delivery") {
      a.stop -= dt;
      if (a.stop < 0) {
        a.delay = 1 + 2 * rand();
        a.stop = 8 + 9 * rand();
      }
      if (a.delay > 0) {
        a.delay -= dt;
        drive = 0;
      }
    }
    if (car) {
      let gap = a.type === "delivery" ? 2.2 : 4.6;
      if (
        actors.some(
          (b) =>
            b !== a &&
            b.car &&
            a.a === b.a &&
            b.dir === a.dir &&
            (b.s - a.s) * a.dir > 0 &&
            (b.s - a.s) * a.dir < gap,
        )
      )
        drive = 0;
      let ahead = a.a.sample(a.s + a.dir * 2.2, a.side);
      if (hero && dist(ahead, xy()) < 1.35) drive = 0;
    }
    if (zone === 1 && car && a.s < a.a.lo + 0.8) {
      a.s = a.a.hi - 1;
      a.dir = -1;
      a.side = 1.83;
      a.turn = 0;
    }
    if (a.turn) {
      a.turn += dt * 1.47;
      let t = Math.min(Math.PI, a.turn),
        [x, z, ang] = a.a.sample(a.s, a.side * Math.cos(t));
      let u = a.dir * Math.abs(a.side) * Math.sin(t);
      o.position.set(x + Math.cos(ang) * u, 0, z + Math.sin(ang) * u);
      o.rotation.y = Math.PI / 2 - ang + (a.dir < 0 ? Math.PI : 0) - t;
      if (t >= Math.PI) {
        a.turn = 0;
        a.dir *= -1;
        a.side *= -1;
      }
      continue;
    }
    if (
      car &&
      actors.some(
        (b) =>
          b !== a &&
          b.car &&
          b.a !== a.a &&
          b.obj.visible &&
          dist(a.a.sample(a.s + a.dir * 2.3, a.side), [
            b.obj.position.x,
            b.obj.position.z,
          ]) < 1.93 &&
          actors.indexOf(b) < actors.indexOf(a),
      )
    )
      drive = 0;
    a.s += a.dir * drive * a.speed;
    if (a.s > a.a.hi || a.s < a.a.lo) {
      a.s = Math.min(a.a.hi, Math.max(a.s, a.a.lo));
      if (car) a.turn = 0.001;
      else a.dir *= -1;
    }
    let [x, z, ang] = a.a.sample(
      a.s,
      a.side + (pet ? 0.16 * Math.sin(sim * 1.55) : 0),
    );
    if (solid([x, z])) {
      [x, z, ang] = a.a.sample(a.s, a.side * 0.66);
      if (solid([x, z])) {
        o.visible = false;
        continue;
      }
    }
    o.visible = true;
    o.rotation.y = Math.PI / 2 - ang + (a.dir < 0 ? Math.PI : 0);
    a.step += drive * a.speed * (pet ? 6 : 4.9);
    o.position.set(x, car ? 0 : Math.abs(Math.sin(a.step)) * 0.039, z);
    if (!car) {
      if (!pet && people.some((r) => Math.hypot(x - r[4], z - r[5]) < 1.12)) {
        let v = a.a.sample(a.s, a.side * 0.72);
        if (!solid(v)) o.position.set(v[0], o.position.y, v[1]);
      }
      gait(o, a.step, drive || (a.type === "police" && zone === 1 && patrol?.moving) ? 0.46 : 0.06);
      if (pet) {
        o.userData.tail.rotation.y = Math.sin(sim * 6) * 0.72;
        o.rotation.x = a.delay > 0 ? 0.14 : 0;
      }
    }
  }
}
let zone = 1,
  benches = [],
  sitting = null,
  hot = [],
  walls = [],
  vehicles = [],
  spot = null,
  returnPos,
  walkSpeed = 0,
  npcs = [],
  remote = new Map(),
  lastPresence = 0,
  tagTime = 0;
const venueNames = [
  "Mapped streets",
  "Founder Square",
  "Filter Coffee",
  "Builder Club",
  "Community Hall",
  "Courtside Café",
  "Founders Club",
  "Workshop Hall",
  "Talent Lab",
  "Founder Studio",
];
const venueKN = [
  "",
  "ಬೆಂಗಳೂರು",
  "ಫಿಲ್ಟರ್ ಕಾಫಿ",
  "ನಿರ್ಮಾತರ ಕ್ಲಬ್",
  "ಸಮುದಾಯ ಭವನ",
  "ಕ್ರೀಡಾ ಕೆಫೆ",
  "ಸಂಸ್ಥಾಪಕರ ಕ್ಲಬ್",
  "ಕಾರ್ಯಾಗಾರ ಭವನ",
  "ತಂತ್ರಜ್ಞಾನ ಉದ್ಯಾನ",
  "ಉದ್ಯಮ",
];
const kn = ["ಕೋರಮಂಗಲ", "ಎಚ್‌ಎಸ್‌ಆರ್ ಬಡಾವಣೆ", "ವೈಟ್‌ಫೀಲ್ಡ್", "ಕಬ್ಬನ್ ಉದ್ಯಾನ"];
const doors = [
  [-18, -16],
  [0, -16],
  [18, -16],
  [36, -16],
  [39, 12],
  [-39, 12],
];
const destinations = [
  ["Commons · BMTC stop", 0, 8, 0],
  ["Basketball", -19, 14, Math.PI],
  ["Football turf", 3, 14, Math.PI],
  ["Badminton", 22, 14, Math.PI],
  ["Startup Row", 0, -38, 0],
  ["UB City tower", -28, -43, 0],
  ["Nexus-inspired mall", -46, -36, 0],
  ["IT park & startup offices", 30, -40, 0],
  ["Metro viaduct", 3, -15, 0],
  ["Bench", -4, 6, 0],
];
const teal = "#13685d",
  ivory = "#fff0d3",
  ochre = "#f7b43b",
  slate = "#233643",
  rust = "#be4f2f";
function wall(x, z, w, l) {
  walls.push([x, z, w * 0.5 + 0.18, l * 0.5 + 0.18]);
}
function obstacle(x, z) {
  return walls.some(
    ([u, v, w, h]) => Math.abs(x - u) < w && Math.abs(z - v) < h,
  );
}
function slab(x, y, z, w, h, l, c, rot = 0) {
  return shape(x, y, z, w, h, l, c, box, rot);
}
function disc(x, y, z, w, h, c) {
  return shape(x, y, z, w, h, w, c, round);
}
function board(x, y, z, w, h, top, sub, bg = teal, r = 0) {
  let c = document.createElement("canvas");
  c.width = 1024;
  c.height = Math.max(128, Math.round((1024 * h) / w));
  let a = c.getContext("2d");
  a.fillStyle = bg;
  a.fillRect(0, 0, 1024, c.height);
  a.textAlign = "center";
  a.textBaseline = "middle";
  a.fillStyle = "#ffe5a0";
  a.font = "bold " + c.height * 0.42 + "px Kannada,Arial";
  a.fillText(top, 512, c.height * 0.32, 953);
  a.fillStyle = "white";
  a.font = "900 " + c.height * 0.33 + "px Arial";
  a.fillText(sub, 512, c.height * 0.776, 958);
  let texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  let m = new T.Mesh(
    new T.BoxGeometry(w, h, 0.075),
    new T.MeshBasicMaterial({ map: texture }),
  );
  m.position.set(x, y, z);
  m.rotation.y = r;
  group.add(m);
  return m;
}
function point(x, z, label, act, rad = 2.45) {
  hot.push({ x, z, label, act, rad });
}
function bench(x, z, r = 0) {
  let id = benches.length;
  benches.push({ x, z, r });
  function b(u, y, v, w, h, l, c) {
    slab(
      x + Math.cos(r) * u + Math.sin(r) * v,
      y,
      z - Math.sin(r) * u + Math.cos(r) * v,
      w,
      h,
      l,
      c,
      r,
    );
  }
  for (let j = -1; j <= 1; j++)
    b(0, 0.45, j * 0.19, 2.15, 0.09, 0.166, "#b16a39");
  for (let j = 0; j < 3; j++)
    b(0, 0.654 + j * 0.15, -0.286, 2.15, 0.123, 0.085, "#a95a31");
  for (let i of [-1, 1]) {
    b(i * 0.875, 0.24, 0, 0.094, 0.46, 0.51, slate);
    b(i * 0.875, 0.66, -0.295, 0.076, 0.72, 0.09, slate);
    b(i * 0.99, 0.598, 0, 0.06, 0.24, 0.073, slate);
    b(i * 0.99, 0.71, 0, 0.076, 0.06, 0.52, slate);
  }
  point(x, z, "Sit on bench", "sit" + id, 2.15);
}
function sitPose(o, on) {
  const [l, a, r, b] = o.userData.limbs;
  for (let leg of [l, r]) {
    leg.rotation.x = on ? -Math.PI / 2 : 0;
    leg.userData.knee.rotation.x = on ? Math.PI / 2 : 0;
  }
  a.rotation.x = b.rotation.x = on ? -0.54 : 0;
  o.userData.seated = !!on;
}
function stand() {
  if (!sitting || !hero) return;
  let { x, z, r } = sitting;
  hero.position.set(x + 0.79 * Math.sin(r), 0, z + 0.79 * Math.cos(r));
  sitPose(hero, false);
  sitting = null;
  dirty = true;
}
function sit(i) {
  let b = benches[i];
  if (!b) return;
  if (
    [...remote.values()].some(
      (a) =>
        a.zone === room() && a.sit && Math.hypot(a.x - b.x, a.z - b.z) < 0.55,
    )
  )
    return toast("This seat is taken.");
  sitting = b;
  goal = null;
  keys = {};
  hero.rotation.y = b.r;
  hero.position.set(b.x, -0.34, b.z);
  sitPose(hero, true);
  angle = b.r + 0.52;
  chase = streetView = true;
  dirty = true;
}
function attendant(x, z, title, role = "vendor", r = 0, id = castId(title), color = "#efa32c") {
  let o = human(role === "police" ? "#ba925f" : color, role);
  o.position.set(x, 0, z);
  o.rotation.y = r;
  if (role === "vendor") {
    let cap = part(o, rust, 0, 1.913, 0, 0.5, 0.141, 0.5, tube);
    bake(o);
  }
  npcs.push({ o, title, role, id, r });
  point(x, z, "Talk to " + (CAST[id]?.name || title) + " · " + title + " · AI", "talk-" + id, 2.7);
}
function makeBus() {
  let bus = rig(group);
  const B = (c, x, y, z, w, h, l) => part(bus, c, x, y, z, w, h, l, box);
  B("#edf6ef", 0, 1.6, 0, 10.6, 2.75, 2.58);
  B("#1461a2", 0, 0.751, 0, 10.68, 0.89, 2.62);
  B("#1c4053", 0, 2.05, 0, 10.73, 1.42, 2.64);
  B("#edf4ed", 0, 3, 0, 10.69, 0.26, 2.66);
  B("#b4c4ca", -0.6, 3.18, 0, 4, 0.28, 1.9);
  for (let h of [-1, 1]) {
    B("#15a3b0", 0, 1.28, h * 1.336, 10.61, 0.24, 0.05);
    for (let j = -4; j <= 4; j++) {
      B("#43738a", j * 1.13, 2.089, h * 1.339, 1.04, 1.09, 0.055);
      B("#85b9c1", j * 1.13, 2.49, h * 1.37, 1.02, 0.155, 0.03);
    }
    for (let j of [-3.38, 3.38]) {
      part(bus, rubber, j, 0.54, h * 1.22, 1.05, 0.31, 1.05, tube, Math.PI / 2);
      part(
        bus,
        "#9da7b3",
        j,
        0.54,
        h * 1.394,
        0.55,
        0.063,
        0.55,
        tube,
        Math.PI / 2,
      );
    }
    for (let j of [1.94, 2.54]) B(slate, j, 1.58, h * 1.375, 0.55, 2.39, 0.062);
    B(chalk, h * 5.39, 0.93, 0.87, 0.07, 0.21, 0.63);
    B(chalk, h * 5.39, 0.93, -0.87, 0.07, 0.21, 0.63);
  }
  bake(bus);
  let l = board(
    0,
    1.75,
    1.43,
    2.85,
    0.861,
    "ಬಿಎಂಟಿಸಿ",
    "BMTC  •  500D",
    "#154989",
  );
  bus.add(l);
  return bus;
}
function transit() {
  let bus = makeBus();
  bus.position.set(8, 0, -5.1);
  vehicles.push({ o: bus, bus: true });
  let train = rig(group);
  for (let j = -2; j <= 2; j++) {
    let x = j * 10.6;
    part(train, "#e1e6eb", x, 10, -29, 10.35, 2.86, 2.85, box);
    part(train, "#772f8a", x, 9.36, -29, 10.39, 0.43, 2.94, box);
    for (let q of [-1, 1]) {
      for (let t = -4; t <= 4; t++)
        part(
          train,
          Math.abs(t) === 3 ? "#637e91" : "#233e55",
          x + t * 1.06,
          Math.abs(t) === 3 ? 9.95 : 10.38,
          -29 + q * 1.46,
          0.92,
          Math.abs(t) === 3 ? 2.37 : 1,
          0.042,
          box,
        );
      part(train, "#233e55", x + q * 5.19, 10.26, -29, 0.04, 1.5, 2.65, box);
    }
  }
  bake(train);
  train.position.x = -4;
  vehicles.push({ o: train });
  for (let x = -67; x <= 70; x += 15) {
    slab(x, 3.7, -29, 1.15, 7.4, 1.55, "#b1afa5");
    slab(x, 7.23, -29, 1.62, 0.75, 4.3, "#ccc9bb");
  }
  slab(0, 7.97, -29, 180, 0.81, 4.5, "#ccc9bb");
  slab(0, 8.43, -29, 180, 0.15, 4.5, slate);
  board(4, 7.95, -26.63, 4.1, 0.82, "ನಮ್ಮ ಮೆಟ್ರೋ", "NAMMA METRO", "#6d367f");
}
function moveTransit() {
  for (let v of vehicles) {
    if (v.lane) {
      let a = v.lane,
        t = (sim * 4 + 12) % (a.len * 2),
        dir = t < a.len ? 1 : -1;
      let [x, z, r] = a.sample(
        a.lo + (dir === 1 ? t : 2 * a.len - t),
        dir * (widths[a.a.c] || 7) * 0.24,
      );
      v.o.position.set(x, 0, z);
      v.o.rotation.y = -r + (dir < 0 ? Math.PI : 0);
      continue;
    }
    if (v.bus) {
      let t = sim % 32;
      v.o.position.x =
        t < 5 ? 8 : t < 18.5 ? 8 + (t - 5) * 5 : 8 - (32 - t) * 5;
    } else v.o.position.x = 87 - ((sim * 6.4 + 91) % 174);
  }
}
function tower(x, z, h, w, title, kind) {
  let c = kind === 1 ? "#d49569" : kind === 2 ? "#677c91" : "#2c626d";
  slab(x, h / 2, z, w, h, 12, c);
  wall(x, z, w, 12);
  for (let y = 2.4; y < h - 1; y += 3.1) {
    slab(x, y, z + 0.07, w + 0.2, 2.52, 12.05, "#3f7383");
    slab(
      x,
      y + 1.24,
      z,
      w + 0.7,
      0.26,
      12.76,
      kind === 1 ? "#d29065" : "#d9e1da",
    );
  }
  for (let u = -w / 2; u <= w / 2; u += 3.1)
    slab(x + u, h * 0.5, z + 6.23, 0.24, h, 0.35, ivory);
  board(
    x,
    4.7,
    z + 6.58,
    w * 0.86,
    2.1,
    title[0],
    title[1],
    kind === 1 ? "#7d3631" : slate,
  );
  if (kind === 2) {
    for (let j = 0; j < 4; j++) {
      slab(x, h + 1.1 + j * 2.15, z, w - 2.4 * j, 2.13, 11 - j * 2, "#acbdc1");
    }
    shape(
      x,
      h + 13,
      z,
      7,
      10,
      6,
      ivory,
      new T.ConeGeometry(0.5, 1, 4),
      Math.PI / 4,
    );
    disc(x, h + 19, z, 0.24, 5, slate);
  }
}
function campus() {
  tower(-28, -51, 28, 13, ["ಯುಬಿ ಸಿಟಿ", "UB CITY"], 2);
  tower(-47, -44, 12, 19, ["ನೆಕ್ಸಸ್ ಮಾಲ್", "NEXUS • KORAMANGALA"], 1);
  tower(30, -48, 29, 18, ["ತಂತ್ರಜ್ಞಾನ ಉದ್ಯಾನ", "INTERNATIONAL TECH PARK"], 0);
  tower(48, -46, 18, 14, ["ಸ್ಟಾರ್ಟಪ್ ಕೇಂದ್ರ", "STARTUP CAMPUS"], 1);
  tower(46, -62, 35, 15, ["ಬೆಂಗಳೂರು", "BENGALURU"], 0);
  for (let [i, x, h, col, name] of [
    [0, -13, 18, "#2d56a6", "Razorpay"],
    [1, 1, 14, "#e76b31", "Swiggy"],
    [2, 14, 22, "#21635c", "Zerodha"],
  ]) {
    tower(x, -47, h, 12, ["ಸ್ಟಾರ್ಟಪ್", name], i % 2);
    sign(x, h - 2, -40.33, 10, 2.55, name, col, chalk);
    slab(x, h + 0.75, -47, 5, 1.5, 5, slate);
    for (let j of [-1, 1]) disc(x + 3 * j, 1.25, -40, 0.24, 2.5, ochre);
    point(
      x,
      -39,
      x === 1 ? "Enter Founder Studio" : "Open startup directory",
      x === 1 ? "room9" : "Office",
      4,
    );
  }
  for (let x of [-47, -28, 30, 48])
    point(
      x,
      x === -47 ? -37 : x === -28 ? -44 : x === 30 ? -40 : -39,
      x === 30 ? "Enter Talent Lab" : "Explore the hub",
      x === 30 ? "room8" : "Office",
      4,
    );
  board(1, 2, -40.5, 8, 1.6, "ಉದ್ಯಮ", "FOUNDER STUDIO", teal);
  board(30, 2, -41.48, 9, 1.6, "ತಂತ್ರಜ್ಞಾನ ಉದ್ಯಾನ", "TALENT LAB", "#41295f");
  for (let i = 0; i < 19; i++) {
    let x = i * 6.2 - 56;
    if (Math.abs(x) < 3 || Math.abs(x - 9) < 3) continue;
    slab(x, 0.032, -34, 4, 0.02, 0.12, ivory);
    if (i % 3 === 0) planted(x, -31, 0.75);
  }
  slab(0, 0.003, -34, 120, 0.024, 5.2, "#63737d");
  for (let t of [-1, 1])
    for (let i = 0; i < 6; i++)
      tower(
        t * 68,
        i * 16 - 40,
        10 + rand() * 25,
        14,
        ["ಬೆಂಗಳೂರು", "BUILD PARK"],
        i % 2,
      );
}
function terrace([x, z], i) {
  let front = z + 0.21,
    k = i + 2,
    h = i === 1 ? 10 : 6.6,
    c = ["#b44628", "#10443b", "#664caa", "#265886", "#4e4878", "#bf6143"][i],
    trim = i === 1 ? "#bafa69" : "#fff2cf";
  wall(x, z - 4, 13, 8);
  slab(
    x,
    h / 2,
    z - 4,
    13,
    h,
    8,
    i === 1 ? "#1b5148" : i % 2 ? ivory : "#dea16f",
  );
  for (let t of [-1, 1]) {
    slab(x + t * 3.88, 1.76, z, 4.64, 3.18, 0.17, "#274556");
    for (let a of [-1, 0, 1]) {
      slab(x + t * 3.88 + a * 1.52, 1.85, z + 0.132, 0.08, 3.3, 0.13, ivory);
      slab(
        x + t * 3.88 + a * 1.52 + 0.36,
        2.6,
        z + 0.108,
        0.6,
        0.48,
        0.05,
        "#ffcb70",
      );
    }
    slab(x + t * 6.27, h * 0.5, z + 0.04, 0.38, h, 0.4, c);
    slab(x + t * 5, 0.36, z + 0.78, 2.5, 0.72, 0.93, "#b57a54");
    for (let j = -2; j <= 2; j++)
      shape(
        x + t * 5 + j * 0.47,
        0.96,
        z + 0.79,
        0.46,
        0.5 + rand() * 0.32,
        0.49,
        j % 2 ? "#529360" : "#84b84f",
        sphere,
      );
  }
  slab(x, 1.55, z + 0.08, 2.8, 3.1, 0.25, slate);
  slab(x, 1.52, z + 0.24, 0.073, 3, 0.14, ochre);
  for (let s of [-1, 1])
    slab(x + 0.72 * s, 1.72, z + 0.23, 1.25, 2.45, 0.09, "#609498");
  if (i === 1) {
    for (let j = -4; j <= 4; j++) {
      slab(
        x + j * 1.34,
        8,
        z + 0.05,
        1.12,
        3,
        0.17,
        j % 3 ? "#398077" : "#69aba0",
      );
      slab(x + j * 1.34, 9.3, z + 0.23, 1.07, 0.11, 0.17, trim);
    }
    slab(x, 3.7, z + 0.9, 13.5, 0.36, 2.4, trim);
    slab(x, 6.8, z + 0.35, 13.6, 0.3, 1.4, ivory);
    sign(x, 5.34, front + 0.16, 12.2, 2.42, "BUILDER CLUB", c, trim);
    sign(x, 8.2, front + 0.14, 3, 2.35, "B / P", c, trim);
    for (let side of [-1, 1]) {
      disc(x + side * 5.96, 2, z + 1.47, 0.27, 4, c);
      disc(x + side * 5.96, 2, z + 1.47, 0.29, 0.69, trim);
    }
  } else {
    for (let j = 0; j < 16; j++)
      slab(
        x - 6 + j * 0.8,
        3.52,
        z + 0.73,
        0.8,
        0.24,
        1.48,
        j % 2 ? ivory : c,
      ).rotation.x = 0.18;
    board(
      x,
      5.2,
      z + 0.14,
      11.6,
      2.26,
      venueKN[k],
      venueNames[k].toUpperCase(),
      c,
    );
  }
  slab(x, h + 0.07, z - 4, 13.7, 0.32, 8.7, c);
  for (let j = -3; j <= 3; j++)
    shape(
      x + j * 1.63,
      h + 0.46,
      z - 1,
      0.95,
      0.72,
      0.93,
      j % 2 ? "#48814b" : "#7caa49",
      sphere,
    );
  point(x, z + 0.67, "Enter " + venueNames[k], "room" + k, 3);
}
function additions() {
  for (let j = -55; j < 56; j++)
    if (Math.abs(j) > 2 && Math.abs(j - 10) > 1)
      for (let z of [-3, -12])
        slab(j, 0.074, z, 1, 0.13, 0.26, j % 2 ? "#f9bb39" : "#34343e");
  for (let j = -5; j <= 5; j++)
    slab(0, 0.03, -7.5 + j * 0.74, 3.7, 0.012, 0.38, chalk);
  for (let x of [-11, 11]) {
    slab(x, 0.16, 4, 2.8, 0.32, 2.8, "#b47759");
    planted(x, 4, 1.28);
    wall(x, 4, 1, 1);
    for (let j = 0; j < 8; j++)
      shape(
        x + Math.sin(j * 0.785),
        0.54,
        4 + Math.cos(j * 0.785),
        0.62,
        0.54,
        0.62,
        j % 2 ? "#58824d" : "#799c47",
        sphere,
      );
  }
  for (let x of [-5.4, 5.4]) {
    disc(x, 2.82, -1.86, 0.121, 5.64, slate);
    slab(x, 5.5, -1.86, 1.12, 0.13, 0.5, slate);
    slab(x, 5.41, -1.86, 0.97, 0.08, 0.44, "#ffe98c");
    let u = x + Math.sign(x) * 0.77;
    slab(u, 4.79, -1.86, 1.61, 0.08, 0.08, slate);
    board(
      u,
      3.66,
      -1.86,
      1.34,
      2.07,
      x < 0 ? "01" : "02",
      x < 0 ? "DEMO" : "TEAM",
      x < 0 ? "#215749" : "#633d9d",
    );
  }
  for (let z of [2, 8]) {
    slab(0, 0.021, z, 5, 0.024, 0.09, ivory);
  }
  for (let k of [-1, 1]) {
    slab(k * 2.52, 0.02, 5, 0.084, 0.014, 6, ivory);
    for (let z = 0; z < 7; z++)
      slab(k * 2.27, 0.024, z + 2, 0.25, 0.024, 0.08, ivory);
  }
  let x = 25,
    z = 4;
  for (let i = 0; i < 3; i++)
    shape(
      x,
      2.1,
      z,
      1,
      1,
      1,
      ["#553e88", "#a175ff", "#c0ff80"][i],
      new T.TorusGeometry(2.2 - i * 0.22, 0.102, 8, 48),
    );
  slab(x, 0.11, z, 5, 0.2, 2.4, slate);
  board(x, 5, z, 5.6, 1.2, "ಪ್ರಯಾಣ", "DISTRICT PORTAL", "#523990");
  point(x, z, "Choose district", "Travel", 3.6);
  for (let [x, z, t, s, col] of [
    [-24, 1, "ಕೋರಮಂಗಲ", "80 FT ROAD", teal],
    [12, -12.7, "ಉದ್ಯಮ", "STARTUP ROW  ↑", slate],
    [31, -31, "ವೈಟ್‌ಫೀಲ್ಡ್", "TECH PARK", teal],
  ]) {
    disc(x, 1.54, z, 0.11, 3.08, slate);
    board(x, 3.5, z, 4.3, 1.31, t, s, col);
  }
}

function court(x, z, i) {
  let w = [16, 22, 9][i],
    l = [27, 34, 17][i],
    cv = document.createElement("canvas");
  cv.width = 640;
  cv.height = 1024;
  let g = cv.getContext("2d");
  g.fillStyle = ["#236990", "#318757", "#277d7a"][i];
  g.fillRect(0, 0, 640, 1024);
  if (i === 1)
    for (let j = 0; j < 8; j++) {
      g.fillStyle = "#3f9760";
      g.fillRect(0, j * 128, 640, 64);
    }
  g.lineWidth = 5;
  g.strokeStyle = "#fff9db";
  g.strokeRect(20, 20, 600, 984);
  g.strokeRect(20, 511, 600, 2);
  if (i !== 2) {
    g.beginPath();
    g.arc(320, 512, 92, 0, 7);
    g.stroke();
    for (let a of [20, 1004]) {
      let h = a === 20 ? 180 : -180;
      if (!i) {
        g.fillStyle = "#db7545";
        g.fillRect(225, a, 190, h);
        g.beginPath();
        g.arc(320, a + h, 73, 0, 7);
        g.stroke();
      }
      g.strokeRect(i ? 139 : 225, a, i ? 362 : 190, h);
    }
  } else {
    g.strokeRect(68, 79, 504, 866);
    g.strokeRect(20, 360, 600, 304);
    g.strokeRect(319, 20, 2, 340);
    g.strokeRect(319, 664, 2, 340);
  }
  let tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  let floor = new T.Mesh(
    new T.PlaneGeometry(w, l),
    new T.MeshLambertMaterial({ map: tex }),
  );
  floor.position.set(x, 0.027, z);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  for (let k of [-1, 1]) {
    let e = z + k * (l / 2 - 0.46);
    if (!i) {
      slab(x, 1.65, e, 0.143, 3.32, 0.15, slate);
      slab(x, 3.3, e - k * 0.52, 2.04, 1.29, 0.099, chalk);
      slab(x, 3.11, e - k * 0.59, 0.86, 0.51, 0.075, rust);
      shape(
        x,
        3.05,
        e - k * 0.95,
        1,
        1,
        1,
        rust,
        new T.TorusGeometry(0.32, 0.045, 7, 24),
      ).rotation.x = Math.PI / 2;
    }
    if (i === 1) {
      for (let t of [-1, 1]) slab(x + 3 * t, 1.18, e, 0.134, 2.36, 0.16, chalk);
      slab(x, 2.39, e, 6.12, 0.13, 0.13, chalk);
      for (let j = 0; j < 18; j++)
        slab(x - 2.9 + j * 0.34, 1.16, e + k * 0.5, 0.025, 2.33, 0.028, chalk);
      for (let j = 0; j < 9; j++)
        slab(x, j * 0.26, e + k * 0.5, 6, 0.024, 0.02, chalk);
    }
    if (i === 2) {
      slab(x + (k * w) / 2, 0.82, z, 0.07, 1.64, 0.07, slate);
      slab(x, 1.56, z, w, 0.085, 0.08, chalk);
      for (let j = 0; j < 6; j++)
        slab(x, 0.89 + j * 0.11, z, w, 0.028, 0.022, slate);
      for (let j = -30; j <= 30; j++)
        slab(x + j * 0.15, 1.2, z, 0.021, 0.63, 0.02, slate);
    }
  }
  if (i !== 2) {
    shape(x, 0.26, z, 0.244, 0.244, 0.244, i ? ivory : "#fa7b2f", geoBall);
    disc(x, 0.024, z, 0.55, 0.01, slate);
  }
  bench(x - w / 2 - 1, z, Math.PI / 2);
  for (let j of [-1, 1]) {
    let X = x + w / 2 + 0.45;
    slab(X, 3.2, z + l * 0.39 * j, 0.15, 6.4, 0.15, slate);
    slab(X, 6.4, z + l * 0.39 * j, 1.3, 0.62, 0.37, ivory);
  }
  board(
    x,
    2.9,
    z + l / 2 + 2,
    5,
    1,
    ["ಬ್ಯಾಸ್ಕೆಟ್‌ಬಾಲ್", "ಫುಟ್ಬಾಲ್", "ಬ್ಯಾಡ್ಮಿಂಟನ್"][i],
    ["BASKETBALL", "FOOTBALL", "BADMINTON"][i],
    teal,
    Math.PI,
  );
  slab(x, 1.23, z + l / 2 + 2, 0.1, 2.46, 0.1, slate);
}

function commons() {
  slab(0, -0.24, 0, 170, 0.43, 167, "#82b965");
  slab(0, -0.08, -19, 122, 0.141, 91, "#e3cba6");
  for (let j = -6; j <= 6; j++)
    slab(0, 0.006, j * 2 + 5, 106, 0.01, 0.034, "#b49b7c");
  for (let j = -26; j <= 26; j++)
    slab(j * 2, 0.007, 6, 0.036, 0.01, 19, "#c3aa87");
  slab(0, 0.003, -7.5, 156, 0.02, 9, "#5c6771");
  for (let i = -18; i <= 18; i++)
    slab(i * 4, 0.022, -7.5, 2.05, 0.012, 0.084, ivory);
  for (let i = -5; i <= 5; i++)
    slab(11, 0.03, -7.5 + i * 0.74, 3, 0.012, 0.38, chalk);
  for (let i = -9; i <= 9; i++)
    for (let j of [-1, 1]) {
      let x = i * 6,
        z = j === 1 ? -2 : -13;
      if (Math.abs(x) > 10 && Math.abs(x - 11) > 3 && i % 3 !== 0) {
        planted(x, z, 0.83 + rand() * 0.38);
        disc(x, 0.141, z, 1.53, 0.28, "#aa7752");
      } else if (i % 3 === 0 && i && j === 1) {
        disc(x, 2.06, z, 0.112, 4.12, slate);
        disc(x, 4.24, z, 0.43, 0.63, "#ffecad");
      }
    }
  for (let i of [-1, 1]) {
    bench(4 * i, 5, Math.PI);
    bench(17 * i, 0.65, 0);
    bench(31 * i, 3, 0);
  }
  doors.forEach(terrace);
  campus();
  transit();
  additions();
  court(-19, 29, 0);
  court(3, 32, 1);
  court(22, 25, 2);
  for (let i = -8; i <= 8; i++) {
    planted(i * 6, 54, 1.4);
    if (i % 2) planted(i * 6, 58, 1.67);
  }
  for (let k of [-1, 1])
    for (let j = 0; j < 7; j++) planted(k * 32, 16 + j * 5, 1 + rand() * 0.52);
  for (let i of [-1, 1]) {
    let x = i * 7,
      z = 1.3;
    slab(x, 0.62, z, 2.57, 1.1, 1.12, teal);
    slab(x, 1.24, z, 2.89, 0.14, 1.21, ivory);
    for (let j of [-1, 1]) disc(x + j, 1.9, z, 0.081, 1.42, slate);
    for (let j = -4; j <= 4; j++)
      slab(x + j * 0.35, 2.61, z, 0.35, 0.19, 1.79, j % 2 ? ivory : rust);
    board(
      x,
      0.68,
      z + 0.61,
      2.47,
      0.83,
      i === 1 ? "ಎಳನೀರು" : "ಚಹಾ",
      i === 1 ? "COCONUTS" : "CHAI",
      teal,
    );
    for (let j = -3; j <= 3; j++)
      shape(
        x + j * 0.28,
        1.46,
        z,
        0.246,
        0.3,
        0.26,
        i === 1 ? "#a9c946" : "#dd984a",
        i === 1 ? gem : tube,
      );
    attendant(x + 1.76, z + 0.36, i === 1 ? "Coconut seller" : "Chai vendor");
    wall(x, z, 2.6, 1.19);
  }
  attendant(9.6, 4.6, "City guide", "host", -0.6, "city-guide", "#7adaca");
  let a = {
    a: { c: "primary" },
    lo: -61,
    hi: 61,
    sample: (s, off) => [s, -7.5 - off, 0],
  };
  for (let k = 0; k < 5; k++) {
    let type = ["delivery", "auto", "car", "delivery", "auto"][k],
      obj = vehicle(type);
    actors.push({
      obj,
      type,
      car: true,
      dir: -1,
      a,
      s: 50 - k * 24,
      side: 1.83,
      speed: 4.75,
      step: 0,
      delay: 0,
      stop: 10,
    });
  }
  let trail = {
    a: { c: "path" },
    lo: -27,
    hi: 27,
    sample: (s, off) => [s, off, 0],
  };
  for (let k = 0; k < 2; k++)
    actors.push({
      obj: k ? dog() : human("#987456", "police"),
      type: k ? "dog" : "police",
      pet: !!k,
      dir: 1,
      a: trail,
      s: k ? 4 : -4,
      side: k ? 2.8 : -0.77,
      speed: k ? 1.4 : 0.82,
      step: 0,
      delay: 0,
      stop: 6,
    });
  batch();
}
function interior() {
  let cafe = [2, 5].includes(zone),
    club = [3, 6].includes(zone),
    c = cafe ? rust : club ? teal : "#674788";
  slab(0, -0.16, 0, 22, 0.31, 20, cafe ? "#daa879" : "#ecdcc3");
  for (let i = -10; i <= 10; i++) slab(i, 0.004, 0, 0.022, 0.01, 20, "#bc9677");
  for (let i of [-1, 1]) {
    slab(i * 10.97, 3, 0, 0.26, 6, 20, ivory);
    for (let j = -2; j <= 2; j++) {
      slab(i * 10.78, 2.85, j * 3.6, 0.21, 3.51, 2.98, "#85b8be");
      slab(i * 10.61, 2.8, j * 3.6, 0.085, 3.56, 0.085, c);
    }
    slab(i * 6, 2.8, 10, 10, 5.6, 0.26, c);
  }
  slab(0, 3, -10, 22, 6, 0.18, c);
  slab(0, 6.1, 0, 22, 0.12, 20, "#ffe7bd");
  for (let i of [-7, 0, 7])
    for (let j of [-5, 2]) {
      disc(i, 5.49, j, 0.046, 1.09, slate);
      disc(i, 4.86, j, 0.94, 0.38, ochre);
      disc(i, 4.653, j, 0.79, 0.073, ivory);
    }
  board(
    0,
    4.23,
    -9.82,
    10.5,
    2.24,
    venueKN[zone],
    venueNames[zone].toUpperCase(),
    c,
  );
  board(0, 3.25, 9.81, 2.9, 0.86, "ನಿರ್ಗಮನ", "EXIT", teal, Math.PI);
  point(0, 8.6, "Exit to Founder Square", "outside", 2.55);
  if (zone > 7) {
    let studio = zone === 9;
    for (let x of [-5, 0, 5]) {
      slab(x, 1.52, -6.3, 4.2, 3, 0.3, studio ? teal : slate);
      sign(
        x,
        2.1,
        -6.09,
        3.9,
        0.72,
        (studio
          ? ["LESSONS", "ASK", "CONNECT"]
          : ["SKILLS", "OPEN ROLES", "DEMO"])[x / 5 + 1],
        studio ? teal : slate,
        "#c2ff81",
      );
      for (let j = -2; j <= 2; j++)
        slab(
          x + j * 0.65,
          1.1 + rand() * 0.3,
          -6.1,
          0.5,
          0.51,
          0.06,
          j % 2 ? ochre : "#98e1e4",
        );
      wall(x, -6.3, 4.2, 0.4);
      point(
        x,
        -5,
        studio ? "Founder discussions" : "Team directory",
        studio ? "Studio" : "Match",
        3,
      );
    }
    point(
      0,
      4,
      studio ? "Discuss a problem" : "Find a teammate",
      studio ? "Studio" : "Match",
      3.2,
    );
  } else if (cafe) {
    slab(0, 0.64, -6.61, 12, 1.28, 1.37, "#77442c");
    wall(0, -6.61, 12, 1.37);
    slab(0, 1.31, -6.61, 12.36, 0.14, 1.67, ivory);
    for (let j = -4; j <= 4; j++)
      disc(j, 1.55, -6.43, 0.234, 0.32, j % 2 ? slate : ivory);
    attendant(0, -7.68, "Barista");
    point(0, -5.41, "Talk to " + CAST[npcs[0].id].name + " · Barista · AI", "talk-" + npcs[0].id, 2.8);
  } else if (club) {
    for (let i = -1; i <= 1; i++) {
      slab(i * 6, 1, -6, 4.4, 2, 1, teal);
      wall(i * 6, -6, 4.4, 1);
    }
    point(0, 0, "Showcase a project", "New", 2.2);
    refreshStands();
  } else {
    slab(0, 0.22, -7.33, 15, 0.44, 4.8, "#946648");
    slab(0, 1, -5.4, 1.45, 1.48, 0.65, slate);
    board(0, 1.22, -5.02, 1.41, 0.75, "ಸಭೆ", "EVENTS", teal);
    point(0, -4, "Event schedule", "Events", 3.2);
  }
  let host = { 3: ["club-curator", "#c0a1fc"], 4: ["hall-host", "#ff957a"], 6: ["founders-host", "#73bee9"], 7: ["workshop-lead", "#ffce56"], 8: ["talent-scout", "#7adaca"], 9: ["studio-mentor", "#e58fb5"] }[zone];
  if (host) attendant(2.7, -1.2, CAST[host[0]].title, "host", 0, ...host);
  for (let x of [-5, 5])
    for (let z of [-1.8, 2.8]) {
      if (cafe || club || zone > 7) {
        disc(x, 0.47, z, 0.24, 0.94, c);
        disc(x, 1, z, 2.37, 0.14, "#9e643e");
        wall(x, z, 1.98, 1.98);
        disc(x, 0.0 + 1.229, z, 0.27, 0.32, chalk);
      }
      bench(x, z + 1.66, Math.PI);
      bench(x, z - 1.66, 0);
    }
  batch();
}
const room = () => (zone ? String(zone) : "street" + d.city);
function sessionValue(key, value) {
  if (!onServer) return value;
  try {
    let old = deviceStore().getItem("buildpark_" + key);
    if (old) return old;
    deviceStore().setItem("buildpark_" + key, value);
  } catch {}
  return value;
}
const myself = sessionValue(
  "builder",
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (i) =>
    i.toString(16).padStart(2, "0"),
  ).join(""),
);
let link,
  alive = false,
  lastSent = "",
  sentAt = 0,
  wave = 0;
function positionPacket() {
  let [x, z] = hero ? xy() : [0, 8];
  return {
    profile: !!d.profile,
    role: d.profile ? d.role || "" : "",
    goal: d.profile ? d.goal || "" : "",
    link: d.profile ? d.link || "" : "",
    id: myself,
    name: d.profile ? d.name.slice(0, 24) : "Guest " + myself.slice(-4),
    color: d.color,
    zone: hero ? room() : "1",
    x,
    z,
    r: hero ? hero.rotation.y : 0,
    sit: !!sitting,
    wave: wave > Date.now(),
    walk: walkSpeed,
  };
}
function acceptPlayer(a) {
  if (
    !a ||
    a.id === myself ||
    !/^[a-f0-9]{24}$/.test(a.id) ||
    !/^#[a-fA-F0-9]{6}$/.test(a.color) ||
    ![a.x, a.z, a.r, a.walk].every(Number.isFinite) ||
    typeof a.name !== "string" ||
    typeof a.zone !== "string"
  )
    return;
  let v = remote.get(a.id) || {};
  for (let k of [
    "name",
    "color",
    "zone",
    "x",
    "z",
    "r",
    "sit",
    "wave",
    "walk",
    "id",
    "goal",
    "role",
    "link",
    "profile",
  ])
    v[k] = a[k];
  v.voice = ["on", "muted"].includes(a.voice) ? a.voice : "off";
  v.call = !!a.call;
  v.seen = Date.now();
  remote.set(v.id, v);
}
// ---------------------------------------------------------------- the live connection
let ws = null,
  retry = 0,
  patrol = null,
  serverHas = {},
  myBlocks = [],
  npcState = {},
  remarks = {},
  speaking = new Set();
function broadcast() {
  if (!onServer) return hero && link?.postMessage(positionPacket());
  if (ws?.readyState !== 1) return;
  let me = positionPacket(),
    text = JSON.stringify(me);
  if (text === lastSent && Date.now() - sentAt < 5000) return;
  lastSent = text;
  sentAt = Date.now();
  tell({ t: "move", me });
}
function tell(m) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(m));
}
function connect() {
  ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/live");
  let mine = ws;
  ws.onopen = () => mine.send(JSON.stringify({ t: "hello", id: myself, token, me: positionPacket() }));
  ws.onmessage = (e) => heard(JSON.parse(e.data));
  ws.onclose = (e) => {
    if (ws !== mine) return;
    alive = false;
    V.dropAll();
    if (V.voice.call) callEvent({ state: "ended", reason: "connection lost" });
    for (let v of remote.values()) v.seen = 0;
    if (e.code === 4001) {
      N.end();
      return panel(
        "Open in another tab",
        "<p>BuildPark is open in another tab of this browser, so this one has paused.</p>" + btn("voiceHere", "Use this tab", "primary"),
      );
    }
    setTimeout(connect, Math.min(15000, 800 * 2 ** retry++) * (0.7 + Math.random() * 0.6));
  };
}
function heard(m) {
  if (m.t === "players") {
    m.list.forEach(acceptPlayer);
    if (m.full) {
      let here = new Set(m.list.map((p) => p.id));
      for (let [id, v] of remote) if (!here.has(id)) v.seen = 0;
    }
  } else if (m.t === "welcome") {
    alive = true;
    retry = 0;
    serverHas = m;
    myBlocks = m.blocks;
    m.npcs.forEach((n) => (npcState[n.id] = n));
    lastSent = "";
    if (V.voice.on) tell({ t: "voice", state: V.voice.muted ? "muted" : "on" });
    hud();
  } else if (m.t === "state") applyState(m);
  else if (m.t === "mail") receive(m.item);
  else if (m.t === "gone") for (let id of m.ids) remote.has(id) && ((remote.get(id).seen = 0), V.drop(id, false));
  else if (m.t === "signal") V.signal(m);
  else if (m.t === "call") callEvent(m);
  else if (m.t === "blocks") {
    myBlocks = m.list;
    if ($("#voicePanel")) voicePanel();
  } else if (m.t === "npc") npcState[m.id] = m;
  else if (m.t === "patrol") patrol = { ...m, at: performance.now() };
  else if (m.t === "remark") remarks[m.id] = { text: m.text, until: Date.now() + 9000 };
  else if (m.t === "refused") toast(m.why);
}
function network() {
  if (onServer) {
    connect();
    setInterval(voiceClock, 200);
  } else if (web) {
    demoClock();
    return void setInterval(demoClock, 150);
  } else if (window.BroadcastChannel) {
    try {
      link = new BroadcastChannel("buildpark-founders-5");
      link.onmessage = (e) => acceptPlayer(e.data);
    } catch {}
  }
  broadcast();
  setInterval(broadcast, 100);
}
function disposePlayer(v) {
  v.el?.remove();
  v.avatar?.removeFromParent();
  v.avatar?.traverse((o) => {
    if (o.geometry && o.geometry !== shadowG) o.geometry.dispose();
  });
  v.avatar = null;
  v.el = null;
}
function updatePeers(dt) {
  let n = 0,
    redraw = false;
  for (let [id, v] of remote) {
    let stale = Date.now() - v.seen > 12000;
    if (
      stale ||
      v.zone !== room() ||
      Math.hypot(v.x - hero.position.x, v.z - hero.position.z) > 110
    ) {
      if (v.avatar) {
        disposePlayer(v);
        redraw = true;
      }
      if (stale) remote.delete(id);
      continue;
    }
    n++;
    if (!v.avatar || v.avatar.parent !== group || v.paint !== v.color) {
      disposePlayer(v);
      v.avatar = person(v.x, v.z, v.color, false, true);
      v.paint = v.color;
      v.el = document.createElement("button");
      v.el.className = "peer";
      tags.append(v.el);
      v.el.onclick = () => go("peer-" + id);
    }
    let o = v.avatar,
      alpha = Math.min(1, dt * 12);
    if (
      !v.last ||
      v.walk ||
      v.last !== [v.wave, v.sit, v.r, v.x, v.z, v.color, v.walk].join() ||
      Math.hypot(o.position.x - v.x, o.position.z - v.z) > 0.01
    )
      redraw = true;
    v.last = [v.wave, v.sit, v.r, v.x, v.z, v.color, v.walk].join();
    o.position.x += (v.x - o.position.x) * alpha;
    o.position.z += (v.z - o.position.z) * alpha;
    o.position.y = v.sit ? -0.34 : 0;
    o.rotation.y = v.r;
    if (o.userData.seated !== v.sit) sitPose(o, v.sit);
    if (!v.sit)
      gait(
        o,
        performance.now() * 0.009 * (v.walk > 4 ? 1.5 : 1),
        v.walk ? 0.53 : 0,
      );
    if (v.wave) o.userData.limbs[1].rotation.x = -2.52;
    let a = new T.Vector3(o.position.x, 2.36, o.position.z).project(camera);
    v.el.textContent =
      (v.wave ? "👋 " : speaking.has(id) ? "🔊 " : v.voice === "on" ? "🎙 " : "● ") + v.name + (v.sample ? " · Sample voice" : " · Human");
    v.el.classList.toggle("talking", speaking.has(id));
    Object.assign(v.el.style, {
      left: ((1 + a.x) * innerWidth) / 2 + "px",
      top: ((1 - a.y) * innerHeight) / 2 + "px",
      display: Math.abs(a.z) < 1 ? "flex" : "none",
    });
  }
  let status = $("#statusLive");
  if (status)
    status.textContent =
      (onServer ? (alive ? "Online" : "Connecting") : web ? "Web preview" : "Local") +
      (web ? "" : " · " + (n + 1) + " here · " + liveIn("*") + " in the park");
  drawNPCs();
  return redraw;
}
const roomState = {
  version: -1,
  topics: [],
  posts: [],
  events: [],
  news: [],
  edges: {},
  crews: {},
};
function discussions() {
  let topics = onServer ? roomState.topics : d.topics || [];
  panel(
    "Founder Studio",
    "<p>Bring a real problem. Share the decision you need to make and what you have tried.</p>" +
      btn("openTopic", "Ask the room", "primary") +
      btn("walk3", "Walk to the studio") +
      "<small>" +
      (onServer
        ? "Questions and replies are public in the park."
        : "Local notebook · run a room to discuss with others.") +
      "</small>" +
      topics
        .map((t, i) =>
          card(
            "<span class=pill>" +
              esc(t.name) +
              " · " +
              t.answers.length +
              " replies</span><h3>" +
              esc(t.question) +
              "</h3>" +
              btn("topic" + i, "Join discussion →"),
          ),
        )
        .reverse()
        .join("") +
      (topics.length
        ? ""
        : card(
            "<span class=pill>Conversation starter</span><p>Which assumption in your project would you test first if you only had a day?</p>",
          )) +
      btn("Studio", "Refresh"),
  );
}
function topicPage(i) {
  let t = (onServer ? roomState.topics : d.topics)[i];
  panel(
    "Founder Studio",
    card(
      "<b>" +
        esc(t.name) +
        "</b><h3>" +
        esc(t.question) +
        "</h3>" +
        (onServer && myself !== t.by
          ? btn("peer-" + t.by, "Meet the author")
          : ""),
    ) +
      t.answers
        .map((a) =>
          card("<b>" + esc(a.name) + "</b><p>" + esc(a.text) + "</p>"),
        )
        .join("") +
      (d.profile
        ? '<form id=reply data-id="' +
          i +
          '">' +
          input("text", "Share an experiment, resource or lesson") +
          submit("Post reply") +
          "</form>"
        : btn("Profile", "Create a profile to reply")) +
      btn("topic" + i, "Refresh") +
      btn("Studio", "All discussions"),
  );
}

let sharing = false;
const token = sessionValue(
  "proof",
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (i) =>
    i.toString(16).padStart(2, "0"),
  ).join(""),
);
if (web) {
  // Browser pop-ups do nothing inside claude.ai, so messages show in the page.
  window.alert = (m) => toast(m);
  let asked = "";
  window.confirm = (m) => {
    if (asked === m) return !(asked = "");
    asked = m;
    setTimeout(() => (asked = ""), 8000);
    toast(m + " Press the button again to go ahead.");
    return false;
  };
}
let messages = {},
  notice = null;
function applyState(packet) {
  if (packet.version > roomState.version) {
    for (let k of ["version", "posts", "topics", "events", "news", "edges", "crews"])
      roomState[k] = packet[k];
    drawCrew();
    if ([3, 6].includes(zone) && standKey !== standHash() && hero)
      refreshStands();
  }
}
async function post(path, body, extra = {}) {
  let blob = body instanceof Blob,
    res = await fetch(path, {
      method: "POST",
      headers: {
        "Content-Type": blob ? body.type : "application/json",
        "X-Builder": myself,
        "X-Token": token,
      },
      body: blob ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
      ...extra,
    });
  if (!res.ok) {
    let why = await res.json().catch(() => ({}));
    throw Error(why.error || why.detail || "The park server did not accept that. Try again.");
  }
  return res;
}
const postJSON = async (path, body) => (await post(path, body)).json();
async function request(op, args = {}) {
  let packet = await postJSON("sync", { ...args, op, id: myself, token });
  applyState(packet);
  return packet;
}
async function push(op, args, after) {
  try {
    let r = await request(op, args);
    after?.(r);
  } catch (e) {
    toast(e.message);
  }
}
function peers() {
  let words = (d.goal || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (w) =>
        w.length >= 3 &&
        !["the", "and", "for", "with", "build", "need", "want"].includes(w),
    );
  return [...remote.values()]
    .filter((v) => Date.now() - v.seen < 12000)
    .map((v) => ({
      ...v,
      match: words.find((w) =>
        (v.role + " " + v.goal).toLowerCase().includes(w),
      ),
    }))
    .sort((a, b) => !!b.match - !!a.match);
}
function where(v) {
  return v.zone === room()
    ? Math.round(dist(xy(), [v.x, v.z])) + " m away"
    : venueNames[Number(v.zone)] ||
        cities[Number(v.zone.slice(6))] ||
        "Exploring";
}
function peerCard(v) {
  return card(
    "<div class=row>" +
      face(v.name, v.color) +
      "<div><h3>" +
      esc(v.name) +
      (v.sample ? " <em>Sample voice</em>" : " <em>Human</em>") + "</h3><small>" +
      esc(v.role || "Visitor") +
      " · " +
      esc(where(v)) +
      "</small></div></div><p>" +
      esc(v.goal || "Exploring the park") +
      "</p>" +
      (v.match ? "<b>Shared interest · " + esc(v.match) + "</b>" : "") +
      btn(
        "peer-" + v.id,
        roomState.edges[v.id] === v.id ? "Review request →" : "View profile →",
      ),
  );
}
function livePanel() {
  let list = peers();
  panel(
    "People",
    '<div class="row between"><b>' +
      list.length +
      " other player" +
      (list.length === 1 ? "" : "s") +
      "</b>" +
      btn("People", "Refresh") +
      "</div>" +
      card(
        "<h3>" +
          (onServer
            ? alive
              ? "Park online"
              : "Connecting…"
            : "Local preview") +
          "</h3><p>" +
          (onServer
            ? "Turn on voice to talk with people within 15 metres. Create a profile to connect."
            : "Open the online park to share projects, talk and make calls. Local tabs can share movement where supported.") +
          "</p>" +
          btn("wave", "Wave nearby", "primary"),
      ) +
      list.map(peerCard).join("") +
      (onServer ? btn("Voice", "Voice settings") : "") +
      btn("Profile", d.profile ? "My profile" : "Create my profile") +
      btn("Match", "Find a team"),
  );
}
function peerPage(id) {
  let v = remote.get(id),
    state = roomState.edges[id];
  if (!v)
    return panel(
      "Builder offline",
      "<p>This person has left the park.</p>" + btn("People", "Back to people"),
    );
  let shared = roomState.posts
    .map((p, j) => (p.by === id ? btn("shared" + j, esc(p.title) + " ↗") : ""))
    .join("");
  let link = /^https:\/\/(www\.)?linkedin\.com\/in\//.test(v.link)
    ? '<a href="' +
      esc(v.link) +
      '" rel="noopener noreferrer" target="_blank">LinkedIn ↗</a>'
    : "";
  panel(
    "Builder profile",
    card(
      "<div class=row>" +
        face(v.name, v.color) +
        "<div><h2>" +
        esc(v.name) +
        "</h2><small>" + (v.sample ? "Sample voice" : "Human") + " · " +
        esc(where(v)) +
        "</small></div></div><b>" +
        esc(v.role || "Visitor") +
        "</b><p>" +
        esc(v.goal || "No public goal yet.") +
        "</p>" +
        link +
        shared,
    ) +
      (onServer
        ? state === "friends"
          ? btn("dm-" + id, "Message", "primary")
          : state === myself
            ? "<p>Connection requested ✓</p>"
            : btn(
                "invite-" + id,
                state === id ? "Accept connection" : "Connect",
                "primary",
              )
        : "<p>Open the online park for messages and calls.</p>") +
      (onServer
        ? (state === "friends" || metres(v) < V.HEAR
            ? btn("voice-" + id, "Private voice call")
            : "<small>Move within 15 metres or connect to call.</small>") +
          btn("hush-" + id, (d.hushed || []).includes(id) ? "Unmute for me" : "Mute for me") +
          btn("block-" + id, "Block")
        : "") +
      btn("wave", "Wave") +
      btn("People", "Other builders"),
  );
}
function drawAlerts() {
  let c = V.voice.call;
  $("#alerts").innerHTML =
    (c
      ? '<div class="card soft"><b>' +
        esc(c.name) +
        "</b><small>" +
        { ringing: "wants a private voice call", calling: "Calling…", active: "Private call · nobody else can hear you" }[c.state] +
        "</small><div class=row>" +
        (c.state === "ringing" ? btn("pickup", "Accept", "primary") : "") +
        btn("hangup", { ringing: "Decline", calling: "Cancel", active: "End call" }[c.state]) +
        "</div></div>"
      : "") +
    (notice
      ? "<div class=row>" +
        btn(notice.a, esc(notice.label)) +
        btn("dismiss", "×") +
        "</div>"
      : "");
}
function notify(a, label) {
  notice = { a, label };
  drawAlerts();
}
function thread(id) {
  let v = remote.get(id);
  if (!v) return peerPage(id);
  panel(
    esc(v.name) + " · Human",
    '<p>Messages pass through the park server and are not saved there. NPCs never see them.</p><div id=thread></div><form id=direct data-peer="' +
      id +
      '">' +
      input("msg", "Message") +
      submit("Send") +
      "</form>" +
      btn("voice-" + id, "Start voice call") +
      btn("peer-" + id, "Profile"),
  );
  redrawThread(id);
  $("#direct input").focus();
}
function redrawThread(id) {
  if ($("#direct")?.dataset.peer !== id) return false;
  $("#thread").innerHTML = (messages[id] || [])
    .map(
      ([from, msg]) =>
        '<div class="card ' +
        (from === "You" ? "soft" : "") +
        '"><b>' +
        esc(from) +
        "</b><p>" +
        esc(msg) +
        "</p></div>",
    )
    .join("");
  $("#thread").scrollTop = $("#thread").scrollHeight;
  return true;
}
async function receive({ actor: id, name, kind, data }) {
  if (kind === "dm") {
    (messages[id] ??= []).push([name, data]);
    if (!redrawThread(id)) notify("dm-" + id, "Message from " + name);
    return;
  }
  if (kind === "topic")
    return notify("topic" + Number(data), "New answer · " + name);
  if (kind === "crew") {
    let i = Number(data);
    if ($("#crewsay")?.dataset.id === String(i)) return;
    return notify("crew" + i, "Team room · " + (roomState.posts[i]?.title || name));
  }
  if (kind === "project")
    return notify("shared" + Number(data), "Project update · " + name);
  if (kind === "contact")
    return notify(
      "peer-" + id,
      (data === "friends" ? "Connected · " : "Connection request · ") + name,
    );
}
// ---------------------------------------------------------------- voice with people
const metres = (v) => (hero && v.zone === room() ? dist(xy(), [v.x, v.z]) : Infinity),
  micIcon =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 1 0-8 0v5a4 4 0 0 0 4 4zM5 11a7 7 0 0 0 14 0M12 18v4"/></svg>';
let stage = null;
V.setup({
  myId: myself,
  me: () => (hero ? xy() : [0, 0]),
  angle: () => angle,
  person: (id) => {
    let v = remote.get(id);
    return v && Date.now() - v.seen < 12000 ? v : null;
  },
  people: () => [...remote.values()].filter((v) => Date.now() - v.seen < 12000),
  metres,
  silenced: (id) => (myBlocks.some((b) => b.id === id) ? "blocked" : (d.hushed || []).includes(id) ? "hushed" : false),
  send: tell,
  relayOnly: () => !!(serverHas.turn && d.relayOnly),
  post: postJSON,
  changed: () => {},
  failed: (id) =>
    toast(
      "Could not connect voice with " +
        (remote.get(id)?.name || "someone nearby") +
        ". " +
        (serverHas.turn ? "Their network may be blocking it." : "One of you is on a network that needs a voice relay."),
    ),
  micLost: () => {
    V.closeMic();
    setVoice(false);
    toast("Your microphone was disconnected. Voice is off.");
  },
});
function voiceClock() {
  V.tick();
  speaking = V.speakingNow();
  if (stage) for (let id of stage.speaking()) speaking.add(id);
  if (stage && stage.zone !== zone) leaveStage();
  let b = $(".voiceBtn");
  b?.style.setProperty("--level", V.voice.on && !V.voice.muted && !V.voice.held ? Math.min(1, V.micLevel() * 9).toFixed(2) : 0);
  let t = N.current();
  if (t && t.npc.id !== "nova" && metresToNPC(t.npc) > 7) N.end();
}
async function setVoice(on) {
  if (on) await V.openMic();
  V.voice.on = on;
  V.voice.muted = false;
  if (!on) {
    leaveStage();
    if (!V.voice.call && !V.voice.held) V.closeMic();
  }
  tell({ t: "voice", state: on ? "on" : "off" });
  V.tick();
  hud();
}
function voiceButton() {
  if (web) return btn("Voice", micIcon + "<span>" + (demo ? "Voice demo on" : "Voice demo") + "</span>", "voiceBtn " + (demo ? "live" : ""));
  if (!onServer) return "";
  let v = V.voice,
    call = v.call?.state === "active",
    on = v.on || call,
    label = !on ? "Voice off" : v.muted ? "Muted" : call ? "In a call" : v.held ? "Paused" : "Voice on";
  return (
    btn("voiceKey", micIcon + "<span>" + label + " <kbd>C</kbd></span><i></i>", "voiceBtn " + (on ? (v.muted ? "muted" : "live") : "")) +
    btn("Voice", "⋯", "voiceMore")
  );
}
// The web preview's stand-in for a person talking nearby. The same code sets its volume and direction as for real people.
let demo = null;
const DEMO = { id: "5a".repeat(12), name: "Asha", color: "#ff8666", zone: "1", x: 8, z: 9, r: -1.4, sit: false, wave: false, walk: 0, role: "Sample voice", goal: "Shows how voice changes with distance", link: "", profile: true, voice: "on" };
function demoClock() {
  acceptPlayer(DEMO);
  remote.get(DEMO.id).sample = true;
  if (!demo) return;
  let m = metres(DEMO);
  V.listenFrom(xy(), angle);
  demo.src.place([DEMO.x, DEMO.z], m);
  speaking = V.loudness(m) > 0 ? new Set([DEMO.id]) : new Set();
  let b = $("#demoLevel");
  if (b) b.textContent = m < 200 ? m.toFixed(0) + " m away · " + Math.round(V.loudness(m) * 100) + "% volume" : "You are in another place, so you hear nothing";
}
async function demoVoice() {
  if (demo) {
    demo.node.stop();
    demo.src.stop();
    demo = null;
    speaking = new Set();
  } else {
    let ctx = V.audio(),
      raw = Uint8Array.from(atob(window.BUILDPARK_VOICE), (c) => c.charCodeAt(0)),
      node = ctx.createBufferSource();
    node.buffer = await ctx.decodeAudioData(raw.buffer);
    node.loop = true;
    demo = { node, src: V.source(node) };
    node.start();
    demoClock();
  }
}
function voicePanel() {
  if (web)
    return panel(
      "Voice",
      card(
        "<h3>Hear how distance works</h3><p>Asha is a sample voice standing in Founder Square, near the bus stop. Turn it on, then walk toward and away from Asha. Turn around and the voice moves to your other ear. Headphones are best.</p><b id=demoLevel></b>" +
          btn("voiceDemo", demo ? "Turn off the sample voice" : "Turn on the sample voice", "primary") +
          btn("voiceGo", "Take me near Asha"),
      ) +
        card(
          "<h3>Talking with real people</h3><p>Live voice between players needs the BuildPark server, so it is not in this web preview. It works in the version you run on your computer.</p>",
        ) +
        "<p><b>Volume by distance</b></p><p>Up to 3 m: 100% · 5 m: 80% · 8 m: 50% · 12 m: 20% · 15 m and beyond: silent</p>",
    );
  let v = V.voice,
    near = [...remote.values()].filter((p) => Date.now() - p.seen < 12000 && metres(p) < 30).sort((a, b) => metres(a) - metres(b)),
    hall = serverHas.stage && [4, 7].includes(zone);
  panel(
    "Voice",
    "<div id=voicePanel></div>" +
      (v.on
        ? '<div class="row wrap">' + btn("voiceMute", v.muted ? "Unmute" : "Mute", "primary") + btn("voiceOff", "Turn off voice") + "</div>"
        : card(
            "<h3>Talk to people near you</h3><p>Anyone within 15 metres can hear you while voice is on. The closer they are, the louder you sound. Your microphone stays off until you press this button.</p>" +
              "<p><small>Sound goes straight to the other person's browser, so their device can see your network address, as in most voice calls. BuildPark does not receive or record it.</small></p>" +
              btn("voiceOn", "Turn on my microphone", "primary"),
          )) +
      (hall
        ? card(
            "<h3>Group discussion</h3><p>Everyone in this hall hears the speaker at full volume. The hall's voice server passes the sound on.</p>" +
              (stage
                ? "<b>" + (stage.shown = stage.count()) + " in the discussion</b>" + btn("stageSpeak", stage.on ? "Stop speaking" : "Speak to the hall", "primary") + btn("stageLeave", "Leave the discussion")
                : btn("stageJoin", "Join and listen", "primary")),
          )
        : "") +
      "<h3>Nearby</h3>" +
      (near
        .map((p) => {
          let hush = (d.hushed || []).includes(p.id),
            vol = p.voice === "off" || hush ? 0 : Math.round(V.loudness(metres(p)) * 100);
          return card(
            "<div class=nearby><b>" +
              esc(p.name) +
              "</b><small>" +
              metres(p).toFixed(0) +
              " m · " +
              (p.call ? "in a private call" : p.voice === "off" ? "voice off" : p.voice === "muted" ? "muted" : vol + "% volume") +
              "</small><span class=bar><i style='width:" +
              vol +
              "%'></i></span></div><div class='row wrap'>" +
              btn("hush-" + p.id, hush ? "Unmute for me" : "Mute for me") +
              btn("voice-" + p.id, "Private call") +
              btn("block-" + p.id, "Block") +
              "</div>",
          );
        })
        .join("") || "<p>Nobody is within 30 metres.</p>") +
      (myBlocks.length ? "<h3>Blocked</h3>" + myBlocks.map((b) => card("<div class='row between'><b>" + esc(b.name) + "</b>" + btn("unblock-" + b.id, "Unblock") + "</div>")).join("") : "") +
      (serverHas.turn ? btn("voiceRelay", (d.relayOnly ? "✓ " : "") + "Hide my network address from others") : "") +
      "<small>Headphones give the best sense of direction. Blocking hides you both from each other.</small>",
  );
}
async function voiceDo(a) {
  let id = a.split("-")[1];
  try {
    if (a === "voiceDemo") return await demoVoice(), hud(), voicePanel();
    if (a === "voiceGo") return zoneJump(1, [DEMO.x - 4, DEMO.z], -Math.PI / 2);
    if (web && a.startsWith("voice")) return voicePanel();
    if (!onServer) return toast("Voice works in the online park.");
    if (a === "voiceHere") return location.reload();
    if (a === "voiceKey") {
      if (V.voice.on || V.voice.call?.state === "active") a = "voiceMute";
      else if (d.voiceAgreed && !V.mic.denied) a = "voiceOn";
      else return voicePanel();
    }
    if (a === "voiceOn") {
      await setVoice(true);
      d.voiceAgreed = true;
      save();
      close();
      return toast("Voice is on. People within 15 metres can hear you. Press C to mute.");
    }
    if (a === "voiceRelay") {
      d.relayOnly = !d.relayOnly;
      save();
      V.dropAll();
      return voicePanel();
    }
    if (a === "voiceOff") return await setVoice(false), voicePanel();
    if (a === "voiceMute") {
      V.voice.muted = !V.voice.muted;
      if (V.voice.on) tell({ t: "voice", state: V.voice.muted ? "muted" : "on" });
      stage?.on && stage.speak(!V.voice.muted);
      V.route();
      hud();
      return $("#voicePanel") && !veil.hidden && voicePanel();
    }
    if (a.startsWith("hush-")) {
      let list = d.hushed || [];
      d.hushed = list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-200);
      save();
      V.route();
      stage?.refresh();
      return $("#voicePanel") ? voicePanel() : peerPage(id);
    }
    if (a.startsWith("block-")) {
      if (!confirm("Block " + (remote.get(id)?.name || "this person") + "? You will not see or hear each other, and they cannot call or message you.")) return;
      V.drop(id);
      tell({ t: "block", to: id, on: true });
      return go("People");
    }
    if (a.startsWith("unblock-")) return tell({ t: "block", to: id, on: false });
    if (a === "stageJoin") return await joinStage(), voicePanel();
    if (a === "stageLeave") return leaveStage(), voicePanel();
    if (a === "stageSpeak") {
      await stage.speak(!stage.on);
      stage.on = !stage.on;
      return voicePanel();
    }
    if (a === "hangup") {
      tell({ t: "call", kind: "hangup" });
      return;
    }
    if (a === "pickup") {
      let c = V.voice.call;
      if (c?.state !== "ringing") return;
      N.end();
      await V.openMic();
      if (V.voice.call === c) tell({ t: "call", kind: "accept", to: c.id });
      return;
    }
    if (a.startsWith("voice-")) {
      if (V.voice.call) return toast("End your current call first.");
      N.end();
      await V.openMic();
      close();
      tell({ t: "call", kind: "invite", to: id });
    }
  } catch (e) {
    if (a === "pickup") tell({ t: "call", kind: "hangup" });
    toast(e.message);
  }
}
function callEvent(m) {
  let was = V.voice.call;
  if (m.state === "ended") {
    V.voice.call = null;
    if (was) toast({ declined: "Call declined", "no answer": "No answer", left: "They left the park" }[m.reason] || "Call ended");
    if (was && !V.voice.on) {
      V.drop(was.id);
      V.closeMic();
    }
  } else {
    if (m.state === "ringing") V.audio();
    if (m.state === "active") V.voice.muted = false;
    V.voice.call = { id: m.id, name: m.name, state: m.state };
  }
  V.tick();
  drawAlerts();
  hud();
}
async function joinStage() {
  if (stage) return;
  let pass = await postJSON("/api/stage", {}),
    at = zone;
  if (!window.BuildParkStage)
    await new Promise((ok, no) => document.head.append(Object.assign(document.createElement("script"), { src: "/stage.js", onload: ok, onerror: () => no(Error("Could not load the group discussion.")) })));
  let s = await window.BuildParkStage({
    ...pass,
    silenced: (id) => myBlocks.some((b) => b.id === id) || (d.hushed || []).includes(id),
    changed: () => stage && stage.shown !== stage.count() && $("#voicePanel") && !veil.hidden && voicePanel(),
    left: () => {
      if (stage === s) ((stage = null), (V.voice.stage = false), V.route());
    },
  });
  if (at !== zone) return s.leave();
  stage = Object.assign(s, { zone: at, on: false });
  V.voice.stage = true;
  V.route();
}
function leaveStage() {
  let s = stage;
  stage = null;
  V.voice.stage = false;
  s?.leave();
}

// ---------------------------------------------------------------- talking with NPCs
function castId(title) {
  return (
    { Barista: zone === 5 ? "court-barista" : "coffee-barista", "Chai vendor": "chai-vendor", "Coconut seller": "coconut-seller", "Street vendor": "vendor-" + d.city }[title] || "city-guide"
  );
}
function walkerId(a) {
  return a.type === "delivery" ? "delivery-rider" : zone === 1 ? "square-police" : "police-" + d.city;
}
function talkingTo(a) {
  let t = N.current();
  return !!t && t.npc.actor === a;
}
function spotOf(npc) {
  if (npc.id === "nova") return buddy ? [buddy.position.x, buddy.position.z] : [0, 0];
  let o = npc.actor?.obj || npcs.find((n) => n.id === npc.id)?.o;
  return o ? [o.position.x, o.position.z] : null;
}
function metresToNPC(npc) {
  let p = spotOf(npc);
  return p && hero ? dist(xy(), p) : Infinity;
}
function talkTo(id) {
  let c = CAST[id];
  if (!c) return;
  if (V.voice.call) return toast("End your call first.");
  close();
  cancelWalk();
  keys = {};
  let actor = actors
    .filter((a) => ["police", "delivery"].includes(a.type) && walkerId(a) === id)
    .sort((a, b) => dist(xy(), [a.obj.position.x, a.obj.position.z]) - dist(xy(), [b.obj.position.x, b.obj.position.z]))[0];
  let npc = { ...c, id, actor };
  let p = spotOf(npc);
  if (p && hero && id !== "nova") {
    hero.rotation.y = Math.atan2(p[0] - hero.position.x, p[1] - hero.position.z);
    let o = npcs.find((n) => n.id === id)?.o;
    if (o) o.rotation.y = Math.atan2(hero.position.x - p[0], hero.position.z - p[1]);
    dirty = true;
  }
  N.begin(npc);
}
async function* npcReply(npc, text, speak = true) {
  if (!onServer) {
    let plain = () => answer(text, "guide-" + (npc.title || "Nova"));
    yield { text: web ? await web.reply({ ...CAST[npc.id], ...npc }, text, webRecords(npc), plain) : plain() };
    return yield { end: true, links: [] };
  }
  let res = await post("/api/npc/" + npc.id + "/talk", { text, audio: speak && !d.quietNPCs, note: npc.id === "nova" ? d.memory || "" : "" }, { signal: AbortSignal.timeout(90000) }),
    reader = res.body.pipeThrough(new TextDecoderStream()).getReader(),
    buf = "";
  for (;;) {
    let { value, done } = await reader.read();
    buf += value || "";
    let rows = buf.split("\n");
    buf = rows.pop();
    for (let r of rows) if (r) yield JSON.parse(r);
    if (done) return;
  }
}
// What an NPC may know in the web preview: the same kinds of facts as on the server, from this browser only.
function webRecords(npc) {
  return {
    time_in_bengaluru: new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" }),
    last_24_hours: d.events.filter((e) => Date.now() - (e.at || 0) < 864e5 && /^New project|review/.test(e.msg)).slice(0, 12).map((e) => ({ what: e.msg, when: e.time })),
    projects: projects().map((p) => ({ title: p.title, about: p.desc, by: p.owner === -1 ? d.name : people[p.owner][0] + " (sample project)", wants_feedback_on: p.ask, looking_for: p.needs || "" })),
    people_here_now: [],
    ...(npc.id === "nova" && d.memory ? { private_note_this_visitor_asked_you_to_remember: d.memory } : {}),
    visitor: { name: d.name, role: d.role || "", goal: d.goal || "" },
  };
}
N.setup({
  web,
  server: () => serverHas,
  hello: (npc) => (onServer ? postJSON("/api/npc/" + npc.id + "/hello", {}) : Promise.resolve({ text: npc.opener })),
  hear: async (id, blob) => (await post("/api/npc/" + id + "/hear", blob)).json(),
  reply: npcReply,
  tell: (id, doing) => id !== "nova" && tell({ t: "npc", id, doing }),
  where: (npc) => spotOf(npc) || xy(),
  metres: metresToNPC,
  muted: () => !!d.quietNPCs,
  say: toast,
  draw: drawTalk,
});
let dockFor = null;
function drawTalk(t) {
  let dock = $("#talkDock");
  document.body.classList.toggle("talking", !!t);
  dock.hidden = !t;
  if (!t) {
    dockFor = null;
    dirty = true;
    return;
  }
  if (dockFor !== t) {
    dockFor = t;
    let how = N.ears();
    dock.innerHTML =
      "<header>" +
      face(t.npc.name, "#c5afff") +
      "<div><b>" +
      esc(t.npc.name) +
      " · " +
      esc(t.npc.title) +
      "</b><small id=talkState></small></div>" +
      btn("talkSound", "") +
      btn("talkEnd", "×") +
      "</header><p class=heard id=talkHeard></p><p class=said id=talkSaid aria-live=polite></p><div class=talkLinks id=talkLinks></div>" +
      '<form id=say><button type=button data-a=talkMic class=talkMic aria-label="Talk"></button><input name=msg maxlength=500 autocomplete=off placeholder="' +
      (how === "none" ? "Type to talk" : "Or type here") +
      '" aria-label="Message"><button class=primary>Send</button></form><small>AI character. This talk is private: it is not saved, and other visitors and NPCs never hear about it.' +
      (how === "browser" ? " Your browser's own service turns your speech into text." : "") +
      (web ? " In this preview, Claude plays the character." : "") +
      "</small>";
    if (how === "none") dock.querySelector(".talkMic").hidden = true;
  }
  $("#talkState").textContent = { idle: "AI · " + (t.npc.place || ""), listening: "Listening…", thinking: "Thinking…", speaking: "Speaking" }[t.doing];
  $("#talkHeard").textContent = t.heard ? "You: " + t.heard : "";
  $("#talkSaid").textContent = t.said;
  $("#talkLinks").innerHTML = t.links.map((l) => btn(l.a, esc(l.label))).join("");
  let m = dock.querySelector(".talkMic");
  m.classList.toggle("listening", t.doing === "listening");
  m.innerHTML = micIcon + "<span>" + { listening: "Done", speaking: "Interrupt" }[t.doing] + "</span>";
  if (t.doing === "idle" || t.doing === "thinking") m.innerHTML = micIcon + "<span>Talk</span>";
  dock.querySelector("[data-a=talkSound]").textContent = d.quietNPCs ? "🔇" : "🔊";
  dock.querySelector("[data-a=talkSound]").title = "NPC voices on or off";
}
// Name, state and shared remarks above each NPC. Everyone in the place sees the same thing.
function drawNPCs() {
  let list = npcs.map((n) => [n.id, n.o, n]).concat(
    actors.filter((a) => a.type === "police" && a.obj.visible).map((a) => [walkerId(a), a.obj, a]),
  );
  for (let [id, o, n] of list) {
    let c = CAST[id];
    if (!c) continue;
    if (!n.tag?.isConnected) {
      n.tag = document.createElement("div");
      n.tag.className = "npcTag glass";
      tags.append(n.tag);
      n.tagText = "";
    }
    let far = Math.hypot(o.position.x - hero.position.x, o.position.z - hero.position.z),
      a = new T.Vector3(o.position.x, 2.45, o.position.z).project(camera),
      show = streetView && veil.hidden && far < 13 && Math.abs(a.z) < 1 && Math.abs(a.x) < 0.95,
      s = npcState[id],
      mine = N.current()?.npc.id === id ? N.current().doing : null,
      doing = mine && mine !== "idle" ? mine : s?.doing,
      r = remarks[id]?.until > Date.now() && far < 9 && !N.current() ? remarks[id].text : "",
      state = doing && doing !== "idle" ? { here: "with a visitor", listening: "listening", thinking: "thinking", speaking: "speaking" }[doing] + (s?.with > 1 ? " · " + s.with + " visitors" : "") : c.title + " · AI",
      text = "<b>" + esc(c.name) + "</b><em>" + esc(state) + "</em>" + (r ? "<span>“" + esc(r) + "”</span>" : "");
    if (n.tagText !== text) n.tag.innerHTML = n.tagText = text;
    n.tag.classList.toggle("speaking", doing === "speaking");
    Object.assign(n.tag.style, {
      display: show ? "flex" : "none",
      left: ((1 + a.x) * innerWidth) / 2 + "px",
      top: ((1 - a.y) * innerHeight) / 2 + "px",
    });
  }
}
function showPost(p, j) {
  return card(
    "<span class=pill>" +
      esc(p.by === myself ? "Your stand" : p.name) +
      " · " +
      Object.keys(p.ratings).length +
      " reviews</span><h3>" +
      esc(p.title) +
      "</h3><p>" +
      esc(p.desc) +
      "</p>" +
      (p.needs ? "<b>Seeking " + esc(p.needs) + "</b>" : "") +
      btn("shared" + j, "Open project →", "primary"),
  );
}
function sharedProject(i) {
  let p = roomState.posts[i];
  if (!p) return go("Club");
  let mine = p.by === myself,
    ratings = Object.values(p.ratings),
    team = Object.entries(p.team);
  let review = ["Usefulness", "Design", "Originality"]
    .map(
      (n) =>
        "<label>" +
        n +
        "<select name=" +
        n[0].toLowerCase() +
        ' required><option value="">Rate out of 5</option>' +
        [1, 2, 3, 4, 5]
          .map((v) => "<option value=" + v + ">" + v + " / 5</option>")
          .join("") +
        "</select></label>",
    )
    .join("");
  panel(
    esc(p.title),
    card(
      "<b>" +
        esc(p.name) +
        "</b>" +
        (p.photo
          ? '<img alt="Project screenshot" src="' + esc(p.photo) + '">'
          : "") +
        "<p>" +
        esc(p.desc) +
        "</p><h3>" +
        esc(p.ask) +
        "</h3><p>" +
        esc(p.needs) +
        "</p>" +
        (p.link
          ? '<a href="' +
            esc(p.link) +
            '" target=_blank rel="noopener noreferrer">View demo ↗</a>'
          : "") +
        btn("shared" + i, "Refresh activity"),
    ) +
      (roomState.crews[i] ? btn("crew" + i, "Open team room · chat & GitHub", "primary") : "") +
      (mine
        ? "<h3>Team requests</h3>" +
          (team
            .map(([id, t]) =>
              card(
                "<b>" +
                  esc(t.name) +
                  " · " +
                  esc(t.status) +
                  "</b>" +
                  btn("peer-" + id, "Profile") +
                  (t.status === "pending"
                    ? btn("approve-" + id + "-" + i, "Accept", "primary") +
                      btn("decline-" + id + "-" + i, "Decline")
                    : ""),
              ),
            )
            .join("") ||
            "<p>No requests yet. Other room members can review your project.</p>")
        : (p.team[myself]
            ? "<b>Team request · " + esc(p.team[myself].status) + "</b>"
            : btn("apply" + i, "Build with me", "dark")) +
          btn("peer-" + p.by, "Meet the builder") +
          (!d.profile
            ? btn("Profile", "Create a profile to rate")
            : p.ratings[myself]
              ? "<p>You reviewed this project ✓</p>"
              : '<form class=card id=rating data-id="' +
                i +
                '">' +
                review +
                input("note", "What could improve?") +
                submit("Submit public review") +
                "</form>")) +
      "<h3>Feedback · " +
      ratings.length +
      "</h3>" +
      ratings
        .map((r) =>
          card(
            "<b>" +
              esc(r.name) +
              "</b><small>Usefulness " +
              r.u +
              " · Design " +
              r.d +
              " · Originality " +
              r.o +
              "</small><p>" +
              esc(r.note) +
              "</p>",
          ),
        )
        .join("") +
      btn("Club", "All projects"),
  );
}
// ---------------------------------------------------------------- team rooms
// Opens when a builder accepts someone. Only the team can read it; NPCs never see it.
const gh = (u) => "https://github.com/" + encodeURIComponent(u),
  out = (href, label, cls = "") => '<a class="linkbtn ' + cls + '" href="' + esc(href) + '" target=_blank rel="noopener noreferrer">' + label + " ↗</a>";
function crewRoom(i) {
  let p = roomState.posts[i],
    c = roomState.crews[i];
  if (!p || !c) return sharedProject(i);
  panel(
    esc(p.title) + " · Team room",
    "<h3>Team chat</h3><div id=crewchat class=crewchat></div>" +
      "<form id=crewsay data-id=" + i + ">" + input("text", "Message your team") + submit("Send") +
      "</form><small>Only this team can read the chat. It is saved in the park. NPCs never see it.</small><div id=crewtop data-id=" + i + "></div>" +
      btn("shared" + i, "Project page"),
  );
  drawCrew(true);
}
function drawCrew(first) {
  let i = $("#crewtop")?.dataset.id,
    p = roomState.posts[i],
    c = roomState.crews[i];
  if (!p || !c) return;
  let mine = p.by === myself,
    team = [[p.by, p.name], ...Object.entries(p.team).filter(([, t]) => t.status === "accepted").map(([id, t]) => [id, t.name])],
    key = JSON.stringify([c.repo, c.github, team]),
    slug = p.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "project";
  // Redraw the top only when it changed, so nobody loses what they are typing.
  if (first === true || $("#crewtop").dataset.key !== key) {
    $("#crewtop").dataset.key = key;
    $("#crewtop").innerHTML =
      card(
        "<h3>GitHub</h3>" +
          (c.repo
            ? "<p>" + esc(c.repo.replace("https://github.com/", "")) + "</p><div class=crewlinks>" + out(c.repo, "Open repo", "primary") +
              out(c.repo + "/issues", "Issues") + out(c.repo + "/issues/new", "New issue") + out(c.repo + "/pulls", "Pull requests") +
              out(c.repo.replace("https://github.com/", "https://github.dev/"), "Edit code in browser") + "</div>"
            : "<p>" + (mine ? "Create a repository for this project, then paste its link here." : "The builder has not shared a repository yet.") + "</p>" +
              (mine ? out("https://github.com/new?name=" + slug, "Create a repository") : "")) +
          (mine
            ? "<form id=crewrepo data-id=" + i + ">" + input("repo", "Repository link", c.repo || "", "url", "placeholder=https://github.com/you/" + slug) + submit(c.repo ? "Change link" : "Share with the team") + "</form>" +
              (c.repo ? "<p>Give each teammate access on GitHub using the usernames below.</p>" + out(c.repo + "/settings/access", "Invite on GitHub") : "")
            : ""),
      ) +
      card(
        "<h3>Team</h3>" +
          team
            .map(([id, n]) => "<div class=between><span><b>" + esc(n) + (id === p.by ? " · Builder" : "") + "</b><small>" +
              (c.github[id] ? '<a href="' + gh(c.github[id]) + '" target=_blank rel="noopener noreferrer">@' + esc(c.github[id]) + "</a>" : "No GitHub username yet") +
              "</small></span>" + (id === myself ? "<small>You</small>" : btn("peer-" + id, "Profile")) + "</div>")
            .join("") +
          (c.github[myself] ? "" : "<form id=crewgithub data-id=" + i + ">" + input("github", "Your GitHub username") + submit("Add") + "</form>"),
      );
  }
  let chat = $("#crewchat"),
    atEnd = first === true || chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60;
  chat.innerHTML =
    c.chat
      .map((m) => '<div class="card ' + (m.by === myself ? "soft" : "") + '"><b>' + esc(m.by === myself ? "You" : m.name) + "</b> <small>" +
        new Date(m.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + "</small><p>" + esc(m.text) + "</p></div>")
      .join("") || "<p>Say hello and agree on the first task.</p>";
  if (atEnd) chat.scrollTop = chat.scrollHeight;
}
function eventBoard() {
  panel(
    "Hackathon wall",
    (onServer
      ? btn("host", "Post a hackathon", "primary")
      : "<p>Open a multiplayer room to post a live challenge for your friends.</p>") +
      roomState.events
        .map((e) =>
          card(
            "<span class=pill>Room · " +
              esc(e.date) +
              "</span><h3>" +
              esc(e.title) +
              "</h3><p>Looking for " +
              esc(e.needs) +
              "</p>" +
              btn("peer-" + e.by, "Meet " + esc(e.name)),
          ),
        )
        .join("") +
      btn("Match", "Find a teammate") +
      "<h3>Example challenges</h3><p>Practice prompts without live deadlines</p>" +
      ["Hardware Weekend", "Voice for All", "Design Sprint"]
        .map((n, j) =>
          card(
            "<span class=pill>Sample</span><h3>" +
              n +
              "</h3><p>" +
              [
                "Build a sensor prototype",
                "Create a multilingual voice tool",
                "Ship a testable interface",
              ][j] +
              "</p>" +
              btn(
                "save" + j,
                d.saved.includes(j) ? "Saved ✓ · Remove" : "Save event",
              ),
          ),
        )
        .join(""),
  );
}
function allStands() {
  return roomState.posts
    .map((p, i) => ({ title: p.title, key: "shared" + i }))
    .reverse()
    .concat(
      d.projects
        .map((p, i) => ({ title: p.title, key: "project" + (3 + i) }))
        .reverse(),
      seeds.map((p, i) => ({ title: p.title, key: "project" + i })),
    )
    .slice(0, 3);
}
let standKey = "",
  panels = [];
function standHash() {
  return JSON.stringify(allStands());
}
function refreshStands() {
  if (!renderer) return;
  panels.forEach((m) => {
    m.removeFromParent();
    m.material.map.dispose();
    m.material.dispose();
    m.geometry.dispose();
  });
  panels = [];
  hot = hot.filter((a) => !a.stand);
  allStands().forEach(({ title, key }, i) => {
    let x = (i - 1) * 6;
    panels.push(board(x, 2.21, -5.39, 4.07, 1.39, "ಪ್ರದರ್ಶನ", title, slate));
    hot.push({
      stand: true,
      x,
      z: -4.67,
      label: "View " + title.slice(0, 22),
      act: key,
      rad: 2.45,
    });
  });
  standKey = standHash();
  dirty = true;
}
function bulletin() {
  return (
    roomState.news
      .slice(0, 4)
      .map(
        (o) =>
          new Date(o.time).toLocaleTimeString("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Kolkata",
          }) +
          " · " +
          o.msg,
      )
      .join(" / ") || recent()
  );
}
function roomCounts() {
  return (
    (onServer ? roomState.posts.length : d.projects.length) +
    " builder projects and " +
    seeds.length +
    " examples"
  );
}
function matchPanel() {
  panel(
    "Find a team",
    card(
      "<h3>Your goal</h3><p>" +
        esc(
          d.goal ||
            "Add your goal to match shared keywords with other builders.",
        ) +
        "</p>" +
        btn("Profile", "Edit profile"),
    ) +
      peers().map(peerCard).join("") +
      roomState.posts.map((p, j) => (p.needs ? showPost(p, j) : "")).join("") +
      btn("New", "Share a project and your open role", "primary") +
      btn("Events", "Hackathon wall"),
  );
}

function zoneJump(n, p, r = 0) {
  cancelWalk();
  exitTour();
  if (!renderer) return toast("3D mode requires WebGL 2.");
  sitting = null;
  spot = null;
  near = "";
  zone = n;
  angle = r;
  tilt = 0;
  zoom = 1;
  streetView = chase = true;
  cam3.fov = 60;
  size();
  if (!n) anchor = null;
  build(p || [0, 7]);
  close();
  broadcast();
}
// Founder Square is one continuous pedestrian space. Positions use local metres.
const stops = [
  [
    "Builder Club",
    0,
    -14,
    "room3",
    "Put a prototype on a stand. Ask for one specific piece of feedback.",
    "Showcase",
  ],
  [
    "Filter Coffee",
    -18,
    -14,
    "room2",
    "Meet a builder over coffee. Try voice or text with someone nearby.",
    "Meet",
  ],
  [
    "Community Hall",
    18,
    -14,
    "room4",
    "Find a challenge on the hackathon wall or host a sprint with your team.",
    "Events",
  ],
  [
    "Startup Row",
    1,
    -38,
    "Office",
    "Explore the Bengaluru startup façades and find builders by skill.",
    "Offices",
  ],
  [
    "International Tech Park",
    30,
    -39,
    "Match",
    "Post the skill you need or respond to a project looking for help.",
    "Team up",
  ],
  [
    "Founders Club",
    39,
    14,
    "room6",
    "Share a problem, compare notes and get help on your prototype.",
    "Founders",
  ],
  [
    "District portal",
    25,
    5,
    "Travel",
    "Visit Koramangala, HSR Layout, Whitefield or Cubbon Park.",
    "Travel",
  ],
  [
    "Sports grounds",
    3,
    16,
    "dest2",
    "Meet at the football turf, basketball court or badminton nets.",
    "Social",
  ],
  [
    "Courtside Café",
    36,
    -14,
    "room5",
    "Take a break at the bar or settle in on a bench.",
    "Coffee",
  ],
  [
    "Workshop Hall",
    -39,
    14,
    "room7",
    "Meet your teammates for a session at the stage.",
    "Workshop",
  ],
  [
    "Nexus · Koramangala",
    -47,
    -36,
    "Office",
    "A mall landmark at the west end of Startup Row.",
    "Landmark",
  ],
  [
    "UB City tower",
    -28,
    -43,
    "Office",
    "A meeting point near the west offices.",
    "Landmark",
  ],
  ["Chai bench", -4, 6, "sit0", "Sit down by the chai cart.", "Rest"],
  [
    "Founder Square",
    0,
    8,
    "People",
    "Meet other connected players. Nova travels with you.",
    "Home",
  ],
  ["Basketball", -19, 17, "dest1", "Meet at the hoops.", "Social"],
  ["Badminton", 22, 17, "dest3", "Meet at the net.", "Social"],
];
let tour = null,
  auto = null,
  ring,
  dots,
  highlight,
  glows = [];
function setupFX() {
  ring = new T.Mesh(
    new T.RingGeometry(0.77, 0.86, 48),
    new T.MeshBasicMaterial({ color: 0xc4ff48, side: T.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  group.add(ring);
  glows = [];
  if (zone !== 1) return;
  dots = new T.InstancedMesh(
    new T.CylinderGeometry(0.133, 0.133, 0.023, 9),
    new T.MeshBasicMaterial({ color: 0xf5ff4f }),
    440,
  );
  dots.count = 0;
  dots.frustumCulled = false;
  group.add(dots);
  highlight = new T.Mesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial({
      color: 0xbbff4d,
      transparent: true,
      opacity: 0.27,
      depthWrite: false,
    }),
  );
  highlight.visible = false;
  group.add(highlight);
  for (let x of [-5.4, 5.4, -18, 0, 18, 26, -26]) {
    let lamp = new T.PointLight("#ffbf68", 0, 13, 1.65);
    lamp.position.set(x, 4.2, Math.abs(x) === 5.4 ? -2 : -13);
    group.add(lamp);
    glows.push(lamp);
  }
}
function paintFocus() {
  if (!ring) return;
  let o = spot,
    show = o && o.act !== "stand" && !tour;
  if (show && o.x != null) {
    if (ring.position.x !== o.x || ring.position.z !== o.z) dirty = true;
    ring.position.set(o.x, 0.065, o.z);
  } else show = false;
  if (!!show !== ring.visible) {
    ring.visible = !!show;
    dirty = true;
  }
}
function parkMap() {
  let inside = zone === 1;
  panel(
    "Park map",
    '<div class="parkchart"><svg viewBox="-60 -54 120 109" id=chart></svg></div>' +
      btn("Tour", "▷  Take the park tour   ·   T", "dark") +
      '<input id=placeSearch placeholder="Search offices, clubs, sports…" aria-label="Search park"><div id=routes></div>' +
      btn("Travel", "Explore mapped streets →"),
  );
  let show = (q) => {
    let markers = "",
      list = "";
    stops.forEach(([name, x, z, action, desc, kind], i) => {
      if (!(name + " " + kind).toLowerCase().includes(q.toLowerCase())) return;
      markers +=
        '<g data-a="walk' +
        i +
        '" style="cursor:pointer"><circle cx="' +
        x +
        '" cy="' +
        z +
        '" r="3.73" fill="#193e34"/><text x="' +
        x +
        '" y="' +
        (z + 1.21) +
        '" font-size="3.55" fill="white" text-anchor="middle">' +
        (i + 1) +
        "</text></g>";
      list +=
        "<div class=routeitem><div class=row><b class=num>" +
        (i + 1) +
        "</b><div><b>" +
        name +
        "</b> " + (/^room\d/.test(action) ? live(action.slice(4)) : "") + "<small>" +
        kind +
        (inside ? " · " + Math.round(dist(xy(), [x, z])) + " m away" : "") +
        "</small></div></div><div class=row>" +
        btn("walk" + i, "Walk to", "primary") +
        btn("land" + i, "Jump") +
        "</div></div>";
    });
    $("#routes").innerHTML = list || "<p>No matching places.</p>";
    $("#chart").innerHTML =
      '<path d="M-60 -34H60 M-60 -7H60" fill="none" stroke="#a3b6a8" stroke-width="6"/><path d="M-60 -7H60 M-60 -34H60" stroke="white" stroke-width=".5" stroke-dasharray="2 2"/><rect x="-29" y="17" width="59" height="32" rx="4" fill="#8cc287"/>' +
      doors
        .map(
          ([x, z]) =>
            '<rect x="' +
            (x - 6) +
            '" y="' +
            (z - 8) +
            '" width="12" height="8" rx="1" fill="#78968c"/>',
        )
        .join("") +
      markers +
      (inside
        ? '<circle cx="' +
          xy()[0] +
          '" cy="' +
          xy()[1] +
          '" r="1.9" fill="#fb6c2a" stroke="white" stroke-width=".55" pointer-events="none"/>'
        : "") + (inside ? '<g id=chartpeople pointer-events="none"></g>' : "");
  };
  show("");
  let follow = setInterval(() => {
    let g = $("#chartpeople");
    if (!$("#chart")) return clearInterval(follow);
    if (g) g.innerHTML = online_().filter((v) => v.zone === "1").map((v) => '<circle cx="' + v.x + '" cy="' + v.z + '" r="1.5" fill="#5d41e0" stroke="#fff" stroke-width=".4"/>').join("");
  }, 500);
  $("#placeSearch").oninput = (e) => show(e.target.value);
}
function trailTo(start, end) {
  // A* with crossing costs, no diagonal corner cutting, on the collision map.
  let key = (x, z) => (x + 60) * 120 + z + 60,
    free = (x, z) => Math.abs(x) < 59 && Math.abs(z) < 57 && !obstacle(x, z);
  let [sx, sz] = start.map(Math.round),
    queue = [{ x: sx, z: sz, g: 0, f: 0 }],
    cost = new Map([[key(sx, sz), 0]]);
  while (queue.length) {
    let best = 0;
    for (let j = 1; j < queue.length; j++)
      if (queue[j].f < queue[best].f) best = j;
    let t = queue[best];
    queue[best] = queue.at(-1);
    queue.pop();
    if (t.g !== cost.get(key(t.x, t.z))) continue;
    if (t.x === end[0] && t.z === end[1]) {
      let steps = [];
      while (t) {
        steps.push([t.x, t.z]);
        t = t.prev;
      }
      return steps.reverse();
    }
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        let x = t.x + dx,
          z = t.z + dz,
          k = key(x, z);
        if (!free(x, z) || (dx * dz && (!free(x, t.z) || !free(t.x, z))))
          continue;
        let g =
          t.g +
          Math.hypot(dx, dz) +
          (z <= -3 && z >= -12 && Math.abs(x) > 1 && Math.abs(x - 11) > 1
            ? 5
            : 0);
        if (g >= (cost.get(k) ?? Infinity)) continue;
        cost.set(k, g);
        queue.push({
          x,
          z,
          g,
          f: g + Math.hypot(x - end[0], z - end[1]),
          prev: t,
        });
      }
  }
}
function cancelWalk() {
  auto = null;
  goal = null;
  if (dots) dots.count = 0;
  $("#routeHud")?.remove();
  dirty = true;
}
function land(i) {
  if (!renderer) return toast("Travel requires 3D mode.");
  let [name, x, z] = stops[i];
  zoneJump(1, [x, z], [7, 14, 15].includes(i) ? Math.PI : 0);
  toast(name + " · " + stops[i][4]);
}
function walk(i) {
  if (!renderer) return toast("Walking requires 3D mode.");
  if (zone !== 1) zoneJump(1, [0, 8]);
  else close();
  if (sitting) stand();
  cancelWalk();
  let [name, x, z] = stops[i],
    path = trailTo(xy(), [x, z]);
  if (!path) return toast("Move to open ground and try again.");
  auto = { i, name, path, at: 0, stuck: 0 };
  streetView = chase = true;
  tilt = 0;
  let m = new T.Matrix4();
  dots.count = path.length;
  path.forEach(([a, b], j) =>
    dots.setMatrixAt(j, m.makeTranslation(a, 0.082, b)),
  );
  dots.instanceMatrix.needsUpdate = true;
  hud();
}
function guide() {
  if (!auto || !veil.hidden) return;
  let { path, i, name } = auto;
  while (auto.at < path.length && dist(xy(), path[auto.at]) < 0.23) {
    dots.setMatrixAt(auto.at, new T.Matrix4().makeScale(0, 0, 0));
    dots.instanceMatrix.needsUpdate = true;
    auto.at++;
  }
  if (auto.at >= path.length) {
    cancelWalk();
    angle = [7, 14, 15].includes(i) ? Math.PI : 0;
    hud();
    toast("Arrived · " + name);
    return;
  }
  let [x, z] = path[auto.at],
    next = path[Math.min(path.length - 1, auto.at + 2)];
  goal = { x, z };
  let a =
    Math.atan2(hero.position.x - next[0], hero.position.z - next[1]) - angle;
  angle += Math.atan2(Math.sin(a), Math.cos(a)) * 0.31;
  dirty = true;
  let meter = $("#remaining");
  if (meter) meter.textContent = Math.ceil(path.length - auto.at) + " steps";
}
function tourStop(j) {
  if (!renderer) return toast("The tour needs WebGL 2.");
  if (zone !== 1) zoneJump(1, [0, 8]);
  close();
  cancelWalk();
  keys = {};
  if (sitting) stand();
  let [name, x, z, action, desc, kind] = stops[j];
  let w = [14, 14, 14, 37, 19, 14, 5, 52][j],
    h = [11, 7, 7, 22, 30, 7, 6, 0.6][j],
    l = j === 7 ? 32 : j === 6 ? 3 : j === 3 || j === 4 ? 13 : 9;
  let center = new T.Vector3(
    x,
    h * 0.38,
    z + (j === 7 ? 14 : j === 6 ? -1 : j === 3 || j === 4 ? -9 : -6),
  );
  highlight.position.set(center.x, h * 0.5, center.z);
  highlight.scale.set(w, h, l);
  highlight.visible = true;
  let span = Math.max(w, h * 1.48, 19) * Math.max(1, 1 / cam3.aspect);
  let from = camera.position.clone(),
    dir = camera.getWorldDirection(new T.Vector3());
  tour = {
    j,
    center,
    span,
    from,
    aim: from.clone().addScaledVector(dir, 12),
    t: 0,
  };
  document.body.classList.add("touring");
  $("#tour").innerHTML =
    "<div><span class=kicker>BUILD PARK &nbsp; / &nbsp; 0" +
    (j + 1) +
    " OF 08 &nbsp; • &nbsp; " +
    kind.toUpperCase() +
    "</span><h1>" +
    name +
    "</h1><p>" +
    desc +
    '</p></div><div class="row wrap">' +
    (j ? btn("previous", "←") : "") +
    btn("tourLand", "Land here", "primary") +
    btn("continue", j === 7 ? "Finish tour" : "Next  →", "white") +
    btn("finish", "Exit · Esc") +
    "</div>";
  dirty = true;
}
function film(dt) {
  let t = tour;
  t.t += dt;
  let a = moving ? Math.min(1, t.t / 1.35) : 1;
  a = a * a * (3 - 2 * a);
  camera = cam3;
  scene.fog.near = 65;
  scene.fog.far = 172;
  let arc = moving ? Math.sin(t.t * 0.24) * 0.45 : 0;
  let v = new T.Vector3(
    Math.sin(arc) * t.span,
    0.74 * t.span,
    Math.cos(arc) * t.span,
  ).add(t.center);
  camera.position.lerpVectors(t.from, v, a);
  camera.lookAt(new T.Vector3().lerpVectors(t.aim, t.center, a));
  camera.updateMatrixWorld();
}
function exitTour() {
  if (!tour) return;
  tour = null;
  highlight.visible = false;
  document.body.classList.remove("touring");
  $("#tour").innerHTML = "";
  dirty = true;
  hud();
}

function findNear(p) {
  if (auto) return null;
  if (sitting) return { act: "stand", label: "Stand up" };
  let best = Infinity,
    res;
  for (let v of remote.values()) {
    let m = Math.hypot(p.x - v.x, p.z - v.z);
    if (v.zone === room() && m < 3.2 && m < best) {
      best = m;
      res = { act: "peer-" + v.id, label: "Meet " + v.name, x: v.x, z: v.z };
    }
  }
  let closest = res;
  if (res) best = Infinity;
  res = null;
  for (let s of hot) {
    let m = Math.hypot(p.x - s.x, p.z - s.z);
    if (m < s.rad && m < best) {
      best = m;
      res = s;
    }
  }
  if (res || closest) return res || closest;
  for (let [i, a] of actors.entries())
    if (
      ["police", "delivery"].includes(a.type) &&
      a.obj.visible &&
      a.obj.position.distanceTo(p) < Math.min(2.5, best)
    )
      return {
        act: "talk-" + walkerId(a),
        label:
          "Talk to " + CAST[walkerId(a)].name + " · " + CAST[walkerId(a)].title + " · AI",
      };
  return res;
}
function miniWorld() {
  let m = $("#mini");
  if (!m) return;
  let g = m.getContext("2d"),
    scale = zone === 1 ? 1.8 : 9;
  g.fillStyle = "#e4dfc8";
  g.fillRect(0, 0, 250, 250);
  g.save();
  g.translate(125, 125);
  g.scale(scale, scale);
  if (zone === 1) {
    g.fillStyle = "#6d7976";
    g.fillRect(-68, -12, 136, 9);
    g.fillStyle = "#70a984";
    g.fillRect(-32, 13, 61, 41);
  }
  g.fillStyle = "#9d9378";
  walls.forEach(([x, z, w, h]) => g.fillRect(x - w, z - h, w * 2, h * 2));
  g.fillStyle = teal;
  hot.forEach((o) =>
    g.fillRect(o.x - 4 / scale, o.z - 4 / scale, 8 / scale, 8 / scale),
  );
  if (auto) {
    g.fillStyle = "#ff761a";
    for (let [x, z] of auto.path.slice(auto.at)) g.fillRect(x - 1, z - 1, 2, 2);
  }
  for (let v of remote.values())
    if (v.zone === room()) {
      g.fillStyle = "#5d41e0";
      g.fillRect(v.x - 2, v.z - 2, 4, 4);
    }
  g.translate(...xy());
  g.rotate(angle);
  g.beginPath();
  g.moveTo(0, -21 / scale);
  g.lineTo(13 / scale, 12 / scale);
  g.lineTo(-13 / scale, 12 / scale);
  g.fillStyle = "#e35224";
  g.fill();
  g.restore();
  $("#roadname").textContent = venueNames[zone];
}
function districtExtras() {
  let a = routes(origin, d.city === 3)[0];
  if (!a) return;
  if (d.city !== 3 && a.len > 47) {
    let idx = vehicles.length;
    transitBus(a);
  }
}
function transitBus(a) {
  let m = makeBus();
  vehicles.push({ o: m, lane: a });
}

function planted(x, z, k) {
  let trunk = "#795437";
  shape(x, 1.7 * k, z, 0.54 * k, 3.4 * k, 0.54 * k, trunk, cone);
  for (let i = 0; i < 5; i++) {
    let a = i * 1.257,
      h = (3.78 + rand() * 1.31) * k,
      X = x + Math.cos(a) * 1.41 * k,
      Z = z + Math.sin(a) * 1.41 * k;
    let m = shape(
      (x + X) / 2,
      (h + 2 * k) / 2,
      (z + Z) / 2,
      0.23 * k,
      Math.hypot(1.41 * k, h - 2 * k),
      0.23 * k,
      trunk,
      cone,
    );
    m.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      new T.Vector3(X - x, h - 2 * k, Z - z).normalize(),
    );
    shape(
      X,
      h,
      Z,
      1.99 * k,
      (1.43 + rand() * 0.7) * k,
      2.22 * k,
      ["#67a252", "#407e55", "#82ac49", "#58944f", "#a8be4f"][i],
      sphere,
      a,
    );
  }
  shape(x, 5.45 * k, z, 2.54 * k, 1.47 * k, 2.57 * k, "#85ae4c", sphere);
}
function localColor(p) {
  const park = d.city === 3,
    a = routes(p, park)[0];
  if (!a) return;
  let side = park ? 2.75 : (widths[a.a.c] || 6) * 0.5 + 1.6,
    sgn = a.hi - a.m >= a.m - a.lo ? 1 : -1;
  const roadside = (distance, edge) => {
    let s = a.m + distance * sgn;
    if (s < a.lo || s > a.hi) return null;
    let [x, z, ang] = a.sample(s, edge * side * sgn);
    if (solid([x, z])) return null;
    let rot = -ang + (edge * sgn === 1 ? 0 : Math.PI);
    let prop = (u, y, v, w, h, l, c, g = box) =>
      shape(
        x + u * Math.cos(rot) + v * Math.sin(rot),
        y,
        z - u * Math.sin(rot) + v * Math.cos(rot),
        w,
        h,
        l,
        c,
        g,
        rot,
      );
    let board = (y, v, w, h, text, bg) =>
      (sign(
        x + v * Math.sin(rot),
        y,
        z + v * Math.cos(rot),
        w,
        h,
        text,
        bg,
        chalk,
      ).rotation.y = rot);
    return { prop, board, x, z, rot };
  };
  let r = roadside(6.8, -1) || roadside(5.8, 1);
  if (r) {
    let { prop, board } = r;
    prop(0, 1.51, 0, 0.094, 3.02, 0.094, "#2f4042", tube);
    prop(0, 2.85, 0, 2.78, 0.65, 0.119, chalk);
    board(2.85, 0.059, 2.71, 0.56, kn[d.city], "#22654e");
    prop(0, 2.31, 0, 2.24, 0.38, 0.12, chalk);
    board(
      2.31,
      0.06,
      2.19,
      0.33,
      park ? "WALKING TRAIL" : names[d.city].toUpperCase(),
      "#284b68",
    );
  }
  if (!park) {
    let shop = roadside([12.5, 16, 8][d.city], 1) || roadside(10, -1);
    if (shop) {
      attendant(
        shop.x + Math.cos(shop.rot) * 1.85,
        shop.z - Math.sin(shop.rot) * 1.85,
        "Street vendor",
        "vendor",
        shop.rot,
      );
      let { prop: b, board } = shop,
        roof = ["#ce412a", "#198960", "#c68326"][d.city];
      b(0, 0.821, 0, 2.09, 0.812, 1.24, roof);
      b(0, 1.27, 0, 2.24, 0.12, 1.38, "#f8db97");
      for (let i of [-1, 1]) {
        b(i * 0.89, 1.94, 0, 0.075, 1.43, 0.075, coffee, tube);
        for (let j of [-1, 1]) {
          b(i * 0.68, 0.332, j * 0.509, 0.524, 0.562, 0.165, rubber);
          b(i * 0.68, 0.336, j * 0.568, 0.301, 0.319, 0.13, "#99b6bb");
        }
      }
      for (let j = 0; j < 9; j++) {
        let u = (j - 4) * 0.273;
        b(u, 2.61, 0, 0.28, 0.18, 1.8, j % 2 ? chalk : roof);
        b(u, 2.44, 0.84, 0.28, 0.28, 0.12, j % 2 ? chalk : roof);
      }
      board(
        0.84,
        0.603,
        1.95,
        0.56,
        ["CHAI  •  COFFEE", "FRESH COCONUTS", "FLOWER MARKET"][d.city],
        roof,
      );
      for (let j = 0; j < 9; j++)
        b(
          ((j % 5) - 2) * 0.34,
          1.48,
          Math.floor(j / 5) * 0.32 - 0.12,
          0.267,
          0.364,
          0.27,
          d.city === 1
            ? "#96bc40"
            : d.city === 2
              ? j % 2
                ? "#f9ba40"
                : "#f26e79"
              : "#928174",
          d.city ? gem : tube,
        );
    }
  } else {
    let [x, z] = a.sample(
      Math.max(a.lo, Math.min(a.hi, a.m + 22 * sgn)),
      -10 * sgn,
    );
    if (!solid([x, z])) {
      shape(
        x,
        0.22,
        z,
        8,
        0.42,
        8,
        "#cd9a74",
        new T.CylinderGeometry(0.5, 0.5, 1, 8),
      );
      shape(
        x,
        0.49,
        z,
        7.45,
        0.21,
        7.45,
        "#f2d4a9",
        new T.CylinderGeometry(0.5, 0.5, 1, 8),
      );
      for (let j = 0; j < 8; j++) {
        let t = (Math.PI * j) / 4,
          u = x + 3.29 * Math.sin(t),
          v = z + 3.29 * Math.cos(t);
        shape(u, 2.1, v, 0.17, 3.27, 0.17, "#973e33", tube);
        shape(u, 0.9, v, 0.35, 0.7, 0.35, chalk, tube);
      }
      shape(
        x,
        3.8,
        z,
        8.35,
        0.27,
        8.35,
        "#9f3024",
        new T.CylinderGeometry(0.5, 0.5, 1, 8),
      );
      shape(
        x,
        4.81,
        z,
        8.53,
        2,
        8.53,
        "#d65332",
        new T.ConeGeometry(0.5, 1, 8),
      );
      shape(x, 5.99, z, 0.34, 0.65, 0.34, brass, pointed);
    }
    for (let k = 0; k < 85; k++) {
      let s = a.lo + rand() * a.len,
        [x, z] = a.sample(s, (rand() > 0.5 ? 1 : -1) * (2.7 + rand() * 3));
      shape(x, 0.25, z, 0.52, 0.42, 0.51, "#557f36", sphere);
      shape(
        x,
        0.58,
        z,
        0.18,
        0.18,
        0.18,
        k % 2 ? "#ffad42" : "#ffd4e2",
        sphere,
      );
    }
  }
}
function curb(p) {
  let vis = roads.filter(
    (r) =>
      within(p, r.box, 80) &&
      ["primary", "secondary", "tertiary", "minor"].includes(r.c),
  );
  for (let a of vis) {
    for (let j = 1; j < a.l.length; j++) {
      let [x, z] = a.l[j - 1],
        [u, v] = a.l[j],
        len = Math.hypot(u - x, v - z),
        theta = Math.atan2(v - z, u - x),
        w = widths[a.c] / 2;
      let from = Math.max(
        0,
        Math.cos(theta) * (p[0] - x) + Math.sin(theta) * (p[1] - z) - 66,
      );
      for (let k = from + 1.2; k < len; k += 2.4) {
        let A = x + k * Math.cos(theta),
          B = z + k * Math.sin(theta);
        if (dist([A, B], p) > 66) continue;
        for (let side of [-1, 1]) {
          let X = A + Math.sin(theta) * side * (w + 0.18),
            Z = B - Math.cos(theta) * side * (w + 0.18);
          if (
            vis.some(
              (r) =>
                r !== a &&
                within([X, Z], r.box, 9) &&
                nearest([X, Z], [r]).m < widths[r.c] * 0.5 + 1,
            )
          )
            continue;
          shape(
            X,
            0.068,
            Z,
            2.394,
            0.13,
            0.28,
            Math.floor(k / 2.4) % 2 ? "#ebbf54" : "#444542",
            box,
            -theta,
          );
        }
      }
    }
  }
}

function landscaper(p) {
  let park = d.city === 3,
    local = roads.filter((r) => within(p, r.box, 110)),
    a = routes(p, park)[0];
  if (park) {
    for (let j = 0; j < 160; j++) {
      let q = [p[0] + rand() * 160 - 80, p[1] + rand() * 160 - 80];
      if (
        !solid(q) &&
        !local.some(
          (r) =>
            within(q, r.box, 5) &&
            nearest(q, [r]).m < (widths[r.c] || 3) * 0.5 + 2.2,
        )
      ) {
        if (j % 3) planted(...q, 0.97 + rand() * 1.22);
        else
          for (let k = 0; k < 5; k++)
            shape(
              q[0] + rand() * 3,
              0.35,
              q[1] + rand(),
              0.72,
              0.68,
              0.82,
              "#79a53c",
              sphere,
            );
      }
    }
  }
  if (!a) return;
  let w = park ? 2.4 : (widths[a.a.c] || 6) / 2 + 1.36;
  for (let t = a.lo + 3; t < a.hi; t += 9) {
    let [x, z, ang] = a.sample(t, (Math.floor(t / 9) % 2 ? 1 : -1) * w);
    if (solid([x, z]) || dist(p, [x, z]) < 5) continue;
    if (park || Math.floor(t / 9) % 3 === 0)
      bench(x, z, -ang + (Math.floor(t / 9) % 2 ? Math.PI : 0));
    else if (t % 3 < 1.7) planted(x, z, 1 + rand() * 0.4);
  }
}
import data from "./districts.json";
const raw = JSON.parse(data);
import { decode, centers, key, merc } from "./map.js";
let base,
  units,
  roads,
  streets,
  places,
  blocks,
  areas,
  cells,
  origin,
  anchor,
  spawn,
  streetView = true,
  chase = true,
  cam3,
  cam2,
  online = false,
  pack = "",
  waiting = false,
  selected = null,
  mini,
  streetInfo,
  localBlocks = [],
  lastMap = 0,
  tilt = 0.035;
let widths = {
  motorway: 15,
  trunk: 13,
  primary: 11,
  secondary: 9,
  tertiary: 8,
  minor: 6,
  service: 4,
  path: 1.8,
  track: 3,
  rail: 3,
  transit: 2.5,
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  xy = () => (hero ? [hero.position.x, hero.position.z] : [0, 0]);
const tileAt = ([x, z]) => key([x / units + base[0], z / units + base[1]]);
function geo([x, z]) {
  return [
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * (base[1] + z / units)) / 16384))) *
      180) /
      Math.PI,
    ((base[0] + x / units) * 360) / 16384 - 180,
  ];
}
function bounds(l) {
  let X = Infinity,
    Y = Infinity,
    U = -Infinity,
    V = -Infinity;
  for (let [x, y] of l) {
    X = Math.min(X, x);
    Y = Math.min(Y, y);
    U = Math.max(U, x);
    V = Math.max(V, y);
  }
  return [X, Y, U, V];
}
const within = ([x, z], [a, b, c, e], n) =>
  a <= x + n && b <= z + n && c >= x - n && e >= z - n;
function inside([x, z], poly) {
  let yes = false;
  for (let l of poly)
    for (let i = 1; i < l.length; i++) {
      let [a, b] = l[i - 1],
        [c, h] = l[i];
      if (b > z != h > z && x < ((c - a) * (z - b)) / (h - b) + a) yes = !yes;
    }
  return yes;
}
function solid(p, list = localBlocks) {
  return list.some((b) => within(p, b.box, 0) && inside(p, b.l));
}
function nearest(p, list, valid = false) {
  let best = Infinity,
    res;
  for (let a of list) {
    if (
      !within(p, a.box, best) ||
      (valid && ["rail", "transit", "motorway"].includes(a.c))
    )
      continue;
    for (let j = 1; j < a.l.length; j++) {
      let [x, y] = a.l[j - 1],
        u = a.l[j][0] - x,
        v = a.l[j][1] - y,
        t = Math.min(
          1,
          Math.max(0, ((p[0] - x) * u + (p[1] - y) * v) / (u * u + v * v || 1)),
        ),
        r = [x + t * u, y + t * v],
        m = dist(p, r);
      if (m < best && (!valid || (raw[tileAt(r)] && !solid(r, blocks)))) {
        best = m;
        res = { point: r, angle: Math.atan2(v, u), a, m };
      }
    }
  }
  return res;
}
function readDistrict() {
  base = merc(centers[d.city]);
  units = 2445.9849 * Math.cos((centers[d.city][0] * Math.PI) / 180);
  roads = [];
  streets = [];
  places = [];
  blocks = [];
  areas = [];
  cells = [];
  for (let o of Object.values(raw)) {
    if (!o.extra && o.id !== key(base)) continue;
    let [u, v] = o.id.split("/").map(Number);
    if (Math.abs(u - base[0]) > 20 || Math.abs(v - base[1]) > 20) continue;
    let at = ([x, z]) => [
      (u - base[0] + x / 4096) * units,
      (v - base[1] + z / 4096) * units,
    ];
    cells.push([...at([0, 0]), ...at([4096, 4096])]);
    for (let [k, list] of [
      ["r", roads],
      ["n", streets],
      ["b", blocks],
      ["a", areas],
    ])
      for (let [c, g] of o[k]) {
        let poly = k === "b" || k === "a",
          l = poly ? g.map((r) => r.map(at)) : g.map(at),
          box = bounds(poly ? l[0] : l);
        list.push({ c, l, box });
      }
    for (let [x, z, name, type] of o.p)
      places.push({ point: at([x, z]), name, type });
  }
  let a = nearest(
    [0, 0],
    roads.filter((o) => !["path", "service", "rail", "transit"].includes(o.c)),
    true,
  );
  spawn = a?.point || [0, 0];
  angle = -Math.PI / 2 - (a?.angle || 0) + 0.08;
}
// ---------------------------------------------------------------- who is where
const online_ = () => [...remote.values()].filter((v) => Date.now() - v.seen < 12000 && !v.sample),
  liveIn = (z) => online_().filter((v) => z === "*" || v.zone === z).length + (z === "*" || room() === z ? 1 : 0),
  liveText = (n) => (n ? "● " + n + " live" : "○ No one now"),
  live = (z) => '<em class=live data-live="' + z + '">' + liveText(liveIn(z)) + "</em>";
setInterval(() => {
  for (let e of document.querySelectorAll("[data-live]")) {
    let n = liveIn(e.dataset.live),
      s = e.dataset.short !== undefined ? String(n) : liveText(n);
    if (e.textContent !== s) e.textContent = s;
    e.classList.toggle("on", n > 0);
  }
}, 700);
// Bengaluru at true positions. The four open districts are walkable; the rest are here so the map reads like the city.
const localities = [["Majestic", 12.9767, 77.5713], ["MG Road", 12.9756, 77.6068], ["Indiranagar", 12.9784, 77.6408], ["Jayanagar", 12.9308, 77.5838], ["BTM Layout", 12.9166, 77.6101], ["Bellandur", 12.9304, 77.6784], ["Marathahalli", 12.9569, 77.7011]],
  landmarks = [
    ["Nexus Koramangala", "Jyoti Nivas Women's College", "St. John's Medical College", "Madiwala Market"],
    ["HSR BBMP Ground", "HSR Club", "Decathlon Sports - HSR Connect", "Somasundarapalya Lake Park"],
    ["Sheelavanthana Kere Park", "Whitefield Granthalaya", "Four Points by Sheraton", "Willow Sports Cricket academy"],
    ["M Chinnaswamy Stadium", "UB City", "State Central Library", "Dr. B. R. Ambedkar Station, Vidhana Soudha", "Mahatma Gandhi Road"],
  ];
function cityMap() {
  let at = (la, lo) => [((lo - 77.555) / 0.215) * 100, ((12.995 - la) / 0.1) * 48],
    dots = localities.map(([n, la, lo]) => { let [x, y] = at(la, lo); return '<circle cx="' + x + '" cy="' + y + '" r=".7" fill="#93a69b"/><text x="' + (n === "MG Road" ? x + 1.4 : x) + '" y="' + (n === "MG Road" ? y + 0.9 : y + 3.2) + '" font-size="2.4" fill="#5d7067" text-anchor="' + (n === "MG Road" ? "start" : "middle") + '">' + n + "</text>"; }).join(""),
    open = cities.map((n, j) => {
      let [x, y] = at(...centers[j]), z = "street" + j;
      return '<g data-a="city' + j + '" style="cursor:pointer"><circle cx="' + x + '" cy="' + y + '" r="3.1" fill="' + (room() === z ? "#fb6c2a" : "#193e34") + '" stroke="#fff" stroke-width=".5"/><text x="' + x + '" y="' + (y + 1.1) + '" font-size="3.1" font-weight="700" fill="#fff" text-anchor="middle" data-live="' + z + '" data-short>' + liveIn(z) + '</text><text x="' + x + '" y="' + (y - 4.1) + '" font-size="3" font-weight="700" fill="#17372e" text-anchor="middle">' + n + "</text></g>";
    }).join("");
  return '<div class=parkchart><svg viewBox="0 0 100 48" role=img aria-label="Map of Bengaluru with the number of people live in each district">' + dots + open + "</svg></div><small>Bengaluru, north up. Dark circles are open districts and show how many people are live there. Tap one to go.</small>";
}
function visitLandmark(j, k) {
  if (zone || d.city !== j) go("city" + j);
  let o = places.find((o) => o.name === landmarks[j][k]);
  if (!o) return toast("That place is not on this map yet.");
  jump(o.point);
  toast("Near " + o.name);
}
function drawMap(ctx, p, w, small = false) {
  let size = ctx.canvas.width;
  ctx.setTransform(
    size / w,
    0,
    0,
    size / w,
    size / 2 - (p[0] * size) / w,
    size / 2 - (p[1] * size) / w,
  );
  ctx.fillStyle = "#aac3ba";
  ctx.fillRect(p[0] - w / 2, p[1] - w / 2, w, w);
  ctx.fillStyle = small ? "#f8f4df" : d.city === 3 ? "#8eb65d" : "#e7d3b2";
  for (let [x, z, r, b] of cells) ctx.fillRect(x, z, r - x, b - z);
  let path = (l) => {
    for (let [x, z] of l) ctx.lineTo(x, z);
  };
  for (let a of areas)
    if (within(p, a.box, w * 0.51)) {
      ctx.beginPath();
      for (let l of a.l) {
        ctx.moveTo(...l[0]);
        path(l);
      }
      ctx.fillStyle = a.c === "water" ? "#76c9d6" : "#91bf61";
      ctx.fill("evenodd");
    }
  let vis = roads.filter((a) => within(p, a.box, w * 0.55));
  ctx.lineJoin = ctx.lineCap = "round";
  for (let pass of [0, 1, 2])
    for (let { l, c } of vis) {
      let b = widths[c] || 5,
        rail = c === "rail" || c === "transit";
      if (pass === 2 && !rail) continue;
      ctx.beginPath();
      path(l);
      ctx.lineWidth = pass === 0 ? b + 2.8 : pass === 1 ? b : rail ? 1.5 : 0.13;
      ctx.strokeStyle =
        pass === 0
          ? "#fff1d6"
          : pass === 1
            ? small
              ? "#fff"
              : rail
                ? "#484655"
                : c === "path"
                  ? "#c59c77"
                  : "#575f68"
            : rail
              ? "#a7a59d"
              : "#fff1bc";
      ctx.setLineDash(pass === 2 ? (rail ? [0.2, 0.6] : [2, 2]) : []);
      ctx.stroke();
    }
  ctx.setLineDash([]);
  if (small) {
    for (let a of blocks)
      if (within(p, a.box, w * 0.53)) {
        ctx.beginPath();
        path(a.l[0]);
        ctx.fillStyle = "#c6c8b7";
        ctx.fill();
      }
    for (let a of places)
      if (dist(a.point, p) < w * 0.7) {
        ctx.beginPath();
        ctx.arc(...a.point, w * 0.009, 0, 7);
        ctx.fillStyle = "#2c715a";
        ctx.fill();
      }
    ctx.beginPath();
    ctx.arc(...p, w * 0.035, 0, 7);
    ctx.fillStyle = "#192f25";
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = w * 0.012;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(...p);
    ctx.lineTo(
      p[0] - Math.sin(angle) * w * 0.12,
      p[1] - Math.cos(angle) * w * 0.12,
    );
    ctx.strokeStyle = "#263329";
    ctx.stroke();
    return;
  }
  for (let a of streets)
    if (within(p, a.box, w * 0.6)) {
      let best = 0,
        index = 0;
      for (let j = 1; j < a.l.length; j++) {
        let m = dist(a.l[j], a.l[j - 1]);
        if (m > best) {
          index = j;
          best = m;
        }
      }
      if (best < 20) continue;
      let [x, z] = a.l[index],
        [u, v] = a.l[index - 1];
      ctx.save();
      ctx.translate((x + u) / 2, (z + v) / 2);
      ctx.rotate(Math.atan2(z - v, x - u) + (x < u ? Math.PI : 0));
      ctx.fillStyle = "#68727d";
      ctx.fillRect(-9, -0.88, 18, 1.76);
      ctx.font = "bold 1.35px Arial";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff7db";
      ctx.fillText(a.c, 0, 0.48, 17);
      ctx.restore();
    }
}
function facade() {
  let cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  let c = cv.getContext("2d");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 128, 128);
  c.fillStyle = "#0002";
  c.fillRect(0, 0, 128, 8);
  c.fillStyle = "#faf7ec";
  c.fillRect(18, 21, 92, 85);
  c.fillStyle = "#293f54";
  c.fillRect(23, 26, 82, 75);
  c.fillStyle = "#6488a0";
  c.fillRect(26, 32, 76, 66);
  c.fillStyle = "#ffffff44";
  c.beginPath();
  c.moveTo(26, 32);
  c.lineTo(92, 32);
  c.lineTo(26, 94);
  c.fill();
  c.fillStyle = "#e5e6e1";
  c.fillRect(62, 26, 4, 75);
  c.fillRect(23, 49, 82, 4);
  c.fillStyle = "#0003";
  c.fillRect(14, 105, 100, 8);
  let tex = new T.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
let facadeTex;
function cityBlocks() {
  let walls = [],
    uv = [],
    colors = [],
    roofs = [],
    roofColors = [];
  const palette = [
    ["#f7b978", "#ffe2ad", "#d38867", "#95d1ba", "#fac6b0"],
    ["#fff4e3", "#c9c7c2", "#bcdbde", "#e4bdb1"],
    ["#fdcf93", "#fff2cd", "#d9a88b", "#ffc28c"],
    ["#fff7e0", "#ffd69e", "#ffebc2"],
    ["#ae7057", "#dfad89", "#977879", "#dcc9b9"],
    ["#d6e4eb", "#eae9e5", "#8d9dad", "#ffb9a6"],
  ][d.city];
  for (let b of localBlocks) {
    let l = b.l,
      hash = Math.abs(Math.floor(b.box[0] * 73 + b.box[1] * 17)),
      col = new T.Color(palette[hash % palette.length]);
    let floors = Math.max(
        1,
        Math.min(8, b.c > 0 ? Math.round(b.c / 3.5) : 2 + (hash % 3)),
      ),
      h = floors * 3.2;
    b.h = h;
    let loops = l.map((line) =>
      line.slice(0, -1).map(([x, z]) => new T.Vector2(x, z)),
    );
    if (loops[0].length < 3) continue;
    let tris = T.ShapeUtils.triangulateShape(loops[0], loops.slice(1)),
      all = loops.flat();
    for (let tri of tris)
      for (let id of tri) {
        let pt = all[id];
        roofs.push(pt.x, h, pt.y);
        roofColors.push(
          col.r * 0.7 + 0.24,
          col.g * 0.72 + 0.2,
          col.b * 0.75 + 0.18,
        );
      }
    for (let loop of l)
      for (let j = 1; j < loop.length; j++) {
        let [x, z] = loop[j - 1],
          [u, v] = loop[j],
          n = Math.max(1, Math.round(Math.hypot(x - u, z - v) / 3.7));
        walls.push(x, 0, z, u, 0, v, u, h, v, x, 0, z, u, h, v, x, h, z);
        uv.push(0, 0, n, 0, n, floors, 0, 0, n, floors, 0, floors);
        for (let k = 0; k < 6; k++) colors.push(col.r, col.g, col.b);
      }
    if (
      within(origin, b.box, 63) &&
      b.box[2] - b.box[0] > 7 &&
      b.box[3] - b.box[1] > 7
    ) {
      let x = (b.box[0] + b.box[2]) / 2,
        z = (b.box[1] + b.box[3]) / 2;
      if (inside([x, z], l)) {
        shape(x, h + 0.6, z, 3, 1.2, 3, "#dfd6bc");
        shape(
          x + 0.4,
          h + 1.9,
          z,
          1.6,
          1.5,
          1.6,
          d.city === 0 ? "#343c45" : "#aea791",
          round,
        );
      }
    }
  }
  facadeTex ??= facade();
  for (let [pos, col, map] of [
    [walls, colors, facadeTex],
    [roofs, roofColors, null],
  ]) {
    let g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    if (map) g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    let m = new T.Mesh(
      g,
      new T.MeshLambertMaterial({
        vertexColors: true,
        map,
        side: T.DoubleSide,
      }),
    );
    m.receiveShadow = m.castShadow = true;
    group.add(m);
  }
}
function jump(p) {
  let a = nearest(p, roads, true);
  if (!a || a.m > 350)
    return alert("No accessible mapped road within 350 metres.");
  angle = -Math.PI / 2 - (a?.angle || 0) + 0.08;
  build(a.point);
  close();
  toast("Arrived near " + (nearest(a.point, streets)?.a.c || names[d.city]));
}
async function extend(p, travel = false) {
  let from = d.city;
  if (waiting) return;
  let id = tileAt(p);
  if (raw[id]) {
    raw[id].extra = true;
    readDistrict();
    if (travel) return jump(p);
    return build(xy());
  }
  waiting = true;
  toast("Loading nearby streets…");
  try {
    if (!pack) {
      let r = await fetch("https://tiles.openfreemap.org/planet");
      pack = (await r.json()).tiles[0];
      if (!pack.startsWith("https://tiles.openfreemap.org/")) throw Error();
    }
    let [x, y] = id.split("/"),
      r = await fetch(
        pack.replace("{z}", 14).replace("{x}", x).replace("{y}", y),
        { signal: AbortSignal.timeout(18000) },
      );
    if (!r.ok) throw Error();
    raw[id] = decode(new Uint8Array(await r.arrayBuffer()), id);
    raw[id].extra = true;
    if (zone || from !== d.city) return;
    let prev = angle;
    readDistrict();
    angle = prev;
    if (travel) jump(p);
    else {
      build(xy());
      toast("Adjacent district loaded. Continue walking.");
    }
  } catch {
    toast("Map download unavailable. The bundled streets still work.");
  } finally {
    waiting = false;
  }
}
function populate(p, tag) {
  origin = p;
  localBlocks = blocks.filter((b) => within(p, b.box, 108));
  let cv = document.createElement("canvas");
  cv.width = cv.height = 1536;
  drawMap(cv.getContext("2d"), p, 268);
  let tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 2;
  let ground = new T.Mesh(
    new T.PlaneGeometry(268, 268),
    new T.MeshLambertMaterial({ map: tex }),
  );
  ground.position.set(p[0], -0.02, p[1]);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  let props = [];
  for (let a of roads)
    if (
      within(p, a.box, 108) &&
      !["path", "service", "rail", "transit"].includes(a.c)
    ) {
      for (let i = 1; i < a.l.length; i++) {
        let [x, z] = a.l[i - 1],
          [u, v] = a.l[i],
          ang = Math.atan2(v - z, u - x),
          len = Math.hypot(v - z, u - x),
          w = widths[a.c] || 6;
        if (w >= 6 && len > 8) {
          for (let q = 3; q < len - 1; q += 5) {
            let x0 = x + q * Math.cos(ang),
              z0 = z + q * Math.sin(ang);
            if (dist(p, [x0, z0]) < 98)
              shape(x0, 0.007, z0, 2, 0.012, 0.135, "#ffefac", box, -ang);
          }
        }
        for (let l = 6; l < len; l += 16) {
          let side = rand() < 0.5 ? -1 : 1,
            A = x + l * Math.cos(ang),
            B = z + l * Math.sin(ang);
          if (dist(p, [A, B]) > 98) continue;
          let X = A - side * (w / 2 + 1.3) * Math.sin(ang),
            Z = B + side * (w / 2 + 1.3) * Math.cos(ang);
          if (!solid([X, Z]) && dist(p, [X, Z]) > 6) {
            if (rand() < 0.66) planted(X, Z, 1 + rand() * 0.68);
            else {
              shape(X, 2, Z, 0.14, 4, 0.14, "#354455");
              shape(X, 4, Z, 0.65, 0.55, 0.65, "#ffeaaf");
            }
          }
        }
      }
    }
  for (let a of places
    .filter((o) => dist(p, o.point) < 110)
    .sort((a, b) => dist(a.point, p) - dist(b.point, p))
    .slice(0, 38)) {
    let {
        point: [x, z],
        name,
      } = a,
      r = nearest([x, z], roads);
    if (!r) continue;
    let h = localBlocks.find(
      (b) => within([x, z], b.box, 0) && inside([x, z], b.l),
    );
    a.height = h?.c || 0;
    delete a.facade;
    tag(
      x,
      4,
      z,
      "<i class=dot></i>" + esc(name.slice(0, 26)),
      "poi" + places.indexOf(a),
      "shop",
    );
    let best = 22,
      spot;
    for (let b of localBlocks)
      if (within([x, z], b.box, 19)) {
        let line = b.l[0];
        for (let j = 1; j < line.length; j++) {
          let [u, v] = line[j - 1],
            [f, g] = line[j],
            len = Math.hypot(f - u, g - v);
          if (len < 3.6) continue;
          let dx = (f - u) / len,
            dz = (g - v) / len,
            t = Math.max(1.8, Math.min(len - 1.8, (x - u) * dx + (z - v) * dz)),
            A = u + dx * t,
            B = v + dz * t;
          let cost = dist([x, z], [A, B]) + 0.75 * dist([A, B], r.point);
          if (cost < best) {
            best = cost;
            spot = [A, B, dx, dz];
          }
        }
      }
    if (spot) {
      let [A, B, dx, dz] = spot,
        rot = -Math.atan2(dz, dx),
        sx = -dz,
        sz = dx;
      if (solid([A + sx * 0.3, B + sz * 0.3])) {
        sx *= -1;
        sz *= -1;
        rot += Math.PI;
      }
      if (
        props.some((v) => dist([A, B], v) < 4) ||
        solid([A + sx * 0.4, B + sz * 0.4])
      )
        continue;
      props.push([A, B]);
      let color = ["#105b57", "#b8482c", "#2b4563", "#833e43"][
        props.length % 4
      ];
      let front = (offset, y, out, w, h, dep, col) =>
        shape(
          A + sx * out + dx * offset,
          y,
          B + sz * out + dz * offset,
          w,
          h,
          dep,
          col,
          box,
          rot,
        );
      front(0, 1.4, 0.13, 3.94, 2.8, 0.29, "#263d44");
      front(-0.65, 1.41, 0.3, 2.34, 1.78, 0.07, "#8eadb0");
      front(0.99, 1.2, 0.31, 1.13, 2.35, 0.08, "#638589");
      for (let j of [-1.8, -0.8, 0.39, 1.59])
        front(j, 1.21, 0.37, 0.065, 2.41, 0.08, "#f1e6c9");
      front(0, 2.25, 0.39, 3.86, 0.1, 0.1, "#f1e6c9");
      front(-0.72, 0.53, 0.37, 2.3, 0.21, 0.15, color);
      front(0.63, 1.05, 0.45, 0.07, 0.53, 0.09, "#ffe29f");
      front(0.96, 0.12, 0.6, 1.38, 0.15, 0.78, "#dfdbca");
      front(-1.48, 0.33, 0.75, 0.48, 0.59, 0.49, "#bc6840");
      shape(
        A + sx * 0.75 - dx * 1.48,
        0.81,
        B + sz * 0.75 - dz * 1.48,
        0.46,
        0.47,
        0.46,
        "#7db45b",
        sphere,
      );
      for (let j = -3; j <= 3; j++)
        shape(
          A + sx * 0.53 + dx * j * 0.54,
          2.48,
          B + sz * 0.53 + dz * j * 0.54,
          0.54,
          0.24,
          1.04,
          j % 2 ? "#fff6da" : color,
          box,
          rot,
        );
      a.facade = [A + sx * 0.32, B + sz * 0.32, rot, color];
    }
  }
  curb(p);
  localColor(p);
  landscaper(p);
  batch();
  cityBlocks();
  for (let a of places)
    if (a.facade && dist(a.point, p) < 110) {
      let [x, z, rot, col] = a.facade;
      sign(
        x,
        3.03,
        z,
        4,
        0.85,
        a.name.slice(0, 24),
        col,
        "#fff8e5",
      ).rotation.y = rot;
    }
  for (let t of points) {
    let b = localBlocks.find(
      (b) => within([t.x, t.z], b.box, 0) && inside([t.x, t.z], b.l),
    );
    t.y = (b?.h || 3) + 1;
  }
  light.position.set(p[0] - 38, 74, p[1] + 30);
  light.target.position.set(p[0], 0, p[1]);
  scene.add(light.target);
}
function arrange() {
  let a = nearest(spawn, roads, true),
    ang = a?.angle || 0;
  people.forEach((r, j) => {
    let off = [-8, 9, 17, -15, 23][j],
      x = spawn[0] + Math.cos(ang) * off,
      z = spawn[1] + Math.sin(ang) * off;
    let q = nearest([x, z], roads, true)?.point || spawn;
    let side =
      (j % 2 ? 1 : -1) *
      (d.city === 3 ? 1.3 : (widths[a?.a.c] || 6) * 0.5 + 0.5);
    let offset = [q[0] - Math.sin(ang) * side, q[1] + Math.cos(ang) * side];
    if (!solid(offset, blocks)) q = offset;
    r[4] = q[0];
    r[5] = q[1];
  });
}
function mapUI() {
  let p = xy(),
    items = places
      .map((a, i) => ({ ...a, i, m: dist(a.point, p) }))
      .sort((a, b) => a.m - b.m);
  let seen = new Set(),
    ways = [];
  for (let a of streets) {
    if (seen.has(a.c)) continue;
    seen.add(a.c);
    let r = nearest(
      p,
      streets.filter((t) => t.c === a.c),
    );
    if (r)
      ways.push({
        name: a.c,
        point: r.point,
        m: r.m,
        type: "street",
        i: streets.indexOf(r.a),
      });
  }
  panel(
    "District map",
    "<p>" +
      names[d.city] +
      " · " +
      cities[d.city] +
      "<br>" +
      places.length +
      " mapped places · " +
      ways.length +
      ' street names · ' + live(room()) + '</p><canvas id=atlas width=750 height=750 style="height:auto;border-radius:15px;cursor:crosshair"></canvas><small>North up · 640 m wide · Tap to jump to a mapped road. Green dots are places and purple dots are people here now. Blue-grey areas need more data.</small>' +
      btn("home", "Return to the meetup") +
      btn(
        "extend",
        online ? "Online expansion on · Disable" : "Enable online expansion",
      ) +
      (online
        ? "<form id=coords><label>Coordinates within 30 km of " +
          names[d.city] +
          '<input name=ll placeholder="Latitude, longitude" required></label><button class=primary>Load district and jump</button></form>'
        : "") +
      '<small>Optional downloads from OpenFreeMap as you walk near the edge. The provider receives requested tile coordinates and your network address.</small><input id=find placeholder="Search streets, shops or cafés" aria-label="Search mapped places"><div id=list></div>',
  );
  let atlas = $("#atlas");
  let paint = () => {
    if (!atlas.isConnected) return clearInterval(paint.timer);
    drawMap(atlas.getContext("2d"), p, 640, true);
    labelMap(atlas.getContext("2d"), p, 640);
  };
  paint();
  paint.timer = setInterval(paint, 1000);
  atlas.onclick = (e) => {
    let r = atlas.getBoundingClientRect(),
      q = [
        p[0] + ((e.clientX - r.left) / r.width - 0.5) * 640,
        p[1] + ((e.clientY - r.top) / r.height - 0.5) * 640,
      ];
    if (!cells.some((cell) => within(q, cell, 0))) {
      if (online) {
        close();
        extend(q, true);
      } else alert("Enable online expansion to load this adjacent area.");
      return;
    }
    jump(q);
  };
  let show = () => {
    let q = $("#find").value.toLowerCase(),
      all = items
        .concat(ways)
        .filter((a) => (a.name + " " + a.type).toLowerCase().includes(q))
        .sort((a, b) => a.m - b.m)
        .slice(0, 38);
    $("#list").innerHTML =
      all
        .map((a) =>
          btn(
            (a.type === "street" ? "road" : "poi") + a.i,
            "<span>" +
              esc(a.name) +
              "<small>" +
              esc(a.type) +
              " · " +
              Math.round(a.m) +
              " m</small></span>↗",
            "between",
          ),
        )
        .join("") || "<p>No matches in loaded districts.</p>";
  };
  $("#find").oninput = show;
  show();
}
// Real place and street names on the large map. The best known kinds of place go first; labels never overlap.
const kinds = { stadium: 9, subway: 9, station: 9, mall: 8, university: 7, college: 6, museum: 7, park: 6, garden: 6, marketplace: 6, library: 5, cinema: 5, theatre: 4, hotel: 3, cafe: 3, restaurant: 2 };
function labelMap(ctx, p, w) {
  let k = ctx.canvas.width / w,
    taken = [],
    put = (s, [x, z], size, color) => {
      ctx.font = "600 " + size + "px Inter, Arial, sans-serif";
      let half = ctx.measureText(s).width / 2 + 0.8,
        box = [x - half, z - size, x + half, z + size * 0.5];
      if (Math.abs(x - p[0]) + half > w / 2 || Math.abs(z - p[1]) > w / 2 - size * 2 || taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return;
      taken.push(box);
      ctx.lineWidth = size * 0.3;
      ctx.strokeStyle = "#fffdf4";
      ctx.strokeText(s, x, z);
      ctx.fillStyle = color;
      ctx.fillText(s, x, z);
    };
  ctx.textAlign = "center";
  ctx.setTransform(k, 0, 0, k, ctx.canvas.width / 2 - p[0] * k, ctx.canvas.width / 2 - p[1] * k);
  for (let o of places.filter((o) => dist(o.point, p) < w * 0.7).sort((a, b) => (kinds[b.type] || 1) - (kinds[a.type] || 1) || a.name.length - b.name.length).slice(0, 45))
    if (o.name.length < 34) put(o.name, [o.point[0], o.point[1] - w * 0.014], kinds[o.type] > 4 ? 13 : 10.5, "#17503f");
  let seen = new Set();
  for (let a of streets) {
    let m = a.l[a.l.length >> 1];
    if (seen.has(a.c) || !m || dist(m, p) > w * 0.5) continue;
    seen.add(a.c);
    put(a.c, m, 10, "#59636b");
  }
  for (let v of online_())
    if (v.zone === room()) {
      ctx.beginPath();
      ctx.arc(v.x, v.z, w * 0.014, 0, 7);
      ctx.fillStyle = "#5d41e0";
      ctx.fill();
      ctx.lineWidth = w * 0.004;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
    }
}
function redraw() {
  if (zone) return miniWorld();
  let p = xy(),
    r = nearest(p, streets);
  if (!mini?.isConnected) {
    mini = $("#mini");
    streetInfo = $("#roadname");
  }
  if (!mini) return;
  drawMap(mini.getContext("2d"), p, 195, true);
  for (let v of online_())
    if (v.zone === room()) {
      let g = mini.getContext("2d");
      g.beginPath();
      g.arc(v.x, v.z, 5, 0, 7);
      g.fillStyle = "#5d41e0";
      g.fill();
    }
  streetInfo.textContent = r && r.m < 65 ? r.a.c : names[d.city];
}
function build(p) {
  cancelWalk();
  if (!zone && anchor !== d.city) {
    anchor = d.city;
    readDistrict();
    starting();
    arrange();
    p = spawn;
  }
  p =
    p ||
    (hero
      ? xy()
      : [onServer ? (parseInt(myself.slice(-2), 16) / 255 - 0.5) * 5 : 0, 8]);

  if (!renderer) return;
  near = "";
  if (group) {
    scene.remove(group);
    group.traverse((o) => {
      if (o.isMesh) {
        if (![box, sphere, round, shadowG].includes(o.geometry))
          o.geometry.dispose();
        if (![mat, actorMat, shadowMat].includes(o.material)) {
          if (o.material.map !== facadeTex) o.material.map?.dispose();
          o.material.dispose();
        }
      }
    });
  }
  group = new T.Group();
  scene.add(group);
  seed = 47 + d.city * 73;
  points = [];
  tags.innerHTML = "";
  goal = null;
  blocked = [];
  benches = [];
  walls = [];
  hot = [];
  vehicles = [];
  npcs = [];
  actors = [];
  near = "";
  sitting = null;
  walkSpeed = 0;
  if (!zone) {
    populate(p, tag);
    districtExtras();
  } else {
    origin = p;
    localBlocks = [];
    light.position.set(-35, 62, 28);
    light.target.position.set(0, 0, 0);
    scene.add(light.target);
    if (zone === 1) commons();
    else interior();
  }
  function tag(x, y, z, label, act, cls = "") {
    let el = document.createElement("button");
    el.className = cls;
    el.innerHTML = label;
    el.onclick = () => go(act);
    tags.append(el);
    points.push({ x, y, z, el });
  }
  hero = person(...p, d.color, false, true);
  hero.rotation.y = angle + Math.PI;
  if (!zone) spawnLife(p);
  else if (zone === 1) animateLife(0);
  buddy = person(...p, "#ad96ff", true);
  buddy.scale.setScalar(0.63);
  hero.scale.setScalar(1);
  hero.traverse((o) => o.layers.set(1));
  buddy.traverse((o) => o.layers.set(1));
  sky.layers.enable(1);
  light.layers.enable(1);
  setupFX();
  if (!zone) tag(spawn[0], 4, spawn[1], "Builder Club ↗", "Club", "primary");
  tag(0, 2.7, 4, "You", "Profile", "dark");
  renderer.shadowMap.needsUpdate = true;
  applyLight();
  dirty = true;
}
function clock(i) {
  return new Date().toLocaleTimeString("en-GB", {
    timeZone: zones[i],
    hour: "2-digit",
    minute: "2-digit",
  });
}
function applyLight() {
  if (!renderer) return;
  let hour = +clock(d.city).slice(0, 2),
    night = d.night || (!d.day && (hour < 6 || hour >= 18));
  renderer.setClearColor(night ? 0x15243e : 0x92cff2);
  scene.fog.color.set(night ? "#192444" : "#c4e5ea");
  light.intensity = night ? 1.15 : 2.55;
  sky.intensity = night ? 1.46 : 1.62;
  sky.color.set(night ? "#879cfc" : "#fff8ea");
  for (let l of glows) l.intensity = night ? 33 : 0;
  light.color.set(night ? "#afaaff" : "#fff3de");
  dirty = true;
}
function size() {
  if (!renderer) return;
  renderer.setSize(innerWidth, innerHeight);
  let width = Math.max(36, (44 * innerWidth) / innerHeight) / zoom,
    height = (width * innerHeight) / innerWidth;
  cam3.aspect = innerWidth / innerHeight;
  cam3.updateProjectionMatrix();
  Object.assign(cam2, {
    left: -width / 2,
    right: width / 2,
    top: height / 2,
    bottom: -height / 2,
  });
  cam2.updateProjectionMatrix();
  dirty = true;
}
function init() {
  scene = new T.Scene();
  scene.background = null;
  scene.fog = new T.Fog("#c4e5ea", 36, 114);
  cam3 = new T.PerspectiveCamera(60, innerWidth / innerHeight, 0.12, 220);
  camera = cam2 = new T.OrthographicCamera(-20, 20, 12, -12, 0.1, 380);
  renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x92cff2);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.35));
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  world.append(renderer.domElement);
  sky = new T.HemisphereLight("#fff9ef", "#efddda", 1.8);
  light = new T.DirectionalLight("#fff3d8", 2);
  light.position.set(-19, 34, 16);
  light.castShadow = true;
  Object.assign(light.shadow.camera, {
    left: -78,
    right: 78,
    top: 78,
    bottom: -78,
    far: 190,
  });
  light.shadow.mapSize.set(1536, 1536);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.025;
  scene.add(sky, light);
  size();
  build();
  let drag;
  let canvas = renderer.domElement;
  canvas.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY, angle, tilt];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (drag) {
      angle = drag[2] - (e.clientX - drag[0]) * 0.009;
      tilt = Math.max(
        -0.9,
        Math.min(0.7, drag[3] + (e.clientY - drag[1]) * 0.005),
      );
      dirty = true;
    }
  };
  canvas.onpointerup = (e) => {
    if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 6) {
      let ray = new T.Raycaster();
      ray.setFromCamera(
        {
          x: (e.clientX / innerWidth) * 2 - 1,
          y: 1 - (e.clientY / innerHeight) * 2,
        },
        camera,
      );
      let v = new T.Vector3();
      ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), v);
      if (streetView) {
        v.set(
          hero.position.x - 5 * Math.sin(angle),
          0,
          hero.position.z - 5 * Math.cos(angle),
        );
      }
      cancelWalk();
      goal = v;
    }
    drag = null;
  };
  canvas.onpointercancel = () => (drag = null);
  canvas.onwheel = (e) => scale(e.deltaY < 0 ? 1.12 : 0.89);
  canvas.addEventListener("webglcontextlost", fallback);
  requestAnimationFrame(loop);
}
function scale(n) {
  if (streetView) {
    cam3.fov = Math.min(88, Math.max(38, cam3.fov / n));
    cam3.updateProjectionMatrix();
    dirty = true;
    return;
  }
  zoom = Math.min(2.3, Math.max(0.72, zoom * n));
  size();
}
function loop(ms) {
  if (!renderer) return;
  if (ms - tick < 30 && !dirty) return requestAnimationFrame(loop);
  let dt = Math.min(0.1, (ms - tick) / 1000);
  tick = ms;
  if (keys.q || keys.r) {
    angle += (keys.q ? 1 : -1) * dt * 1.8;
    dirty = true;
  }
  let p = hero.position,
    dx =
      (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0),
    dz = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0),
    c = Math.cos(angle),
    s = Math.sin(angle),
    x = c * dx + s * dz,
    z = c * dz - s * dx;
  if (dx || dz) cancelWalk();
  if (tour) {
    if (!moving && !dirty) {
      requestAnimationFrame(loop);
      return;
    }
    film(dt);
    dirty = false;
    if (moving) {
      animateLife(dt);
      moveTransit();
    }
    renderer.autoClear = true;
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
    return;
  }
  guide();
  if (goal) {
    x = goal.x - p.x;
    z = goal.z - p.z;
    if (Math.hypot(x, z) < 0.22) {
      x = z = 0;
      goal = null;
    }
  }
  if ((x || z) && veil.hidden) {
    if (sitting) stand();
    walkSpeed = keys.shift ? 7 : 3.4;
    let n = Math.hypot(x, z),
      step = Math.min(goal ? n : Infinity, dt * (keys.shift ? 7 : 3.4)) / n,
      valid = (a, b) =>
        zone
          ? Math.abs(a) < (zone === 1 ? 59 : 10.31) &&
            Math.abs(b) < (zone === 1 ? 57 : 9.45) &&
            !obstacle(a, b)
          : cells.some((cell) => within([a, b], cell, 0)) && !solid([a, b]);
    let old = p.clone();
    if (valid(p.x + x * step, p.z)) p.x += x * step;
    if (valid(p.x, p.z + z * step)) p.z += z * step;
    if (old.equals(p)) {
      goal = null;
      if (auto && ++auto.stuck > 6) {
        cancelWalk();
        toast("Path blocked. Try again from the pavement.");
      }
    } else if (auto) auto.stuck = 0;
    hero.rotation.y = Math.atan2(x, z);
    trip += dt * (keys.shift ? 14 : 9);
    gait(hero, trip, 0.56);
    hero.position.y = Math.abs(Math.sin(trip)) * 0.05;
    dirty = true;
  } else {
    walkSpeed = 0;
    if (p.y && !sitting) {
      p.y = 0;
      gait(hero, 0, 0);
      dirty = true;
    }
  }
  if (!zone && dirty && dist(xy(), origin) > 38) {
    let g = goal;
    build(xy());
    goal = g;
    return requestAnimationFrame(loop);
  }
  if (!zone && dirty && online && !waiting && ms - lastMap > 3500) {
    lastMap = ms;
    for (let [x, z] of [
      [90, 0],
      [-90, 0],
      [0, 90],
      [0, -90],
    ]) {
      let a = [p.x + x, p.z + z];
      if (!cells.some((cell) => within(a, cell, 0))) {
        extend(a);
        break;
      }
    }
  }
  let live = moving && veil.hidden && !document.hidden;
  if (live) {
    animateLife(dt);
    moveTransit();
  }
  if (live) buddy.position.y = 0.75 + Math.sin(sim * 2.5) * 0.095;
  if (dirty) {
    buddy.position.set(p.x + 1.08 * c, 0.75, p.z - 1.08 * s);
    buddy.rotation.y = angle;
    camera = streetView ? cam3 : cam2;
    scene.fog.near = streetView ? 36 : 138;
    scene.fog.far = streetView ? 114 : 210;
    hero.visible = buddy.visible = !streetView || chase;
    if (streetView && chase) {
      let back = 5.2;
      for (let n = 0.6; n < 5.2; n += 0.23)
        if (
          zone
            ? (zone > 1 &&
                (Math.abs(p.x + n * s) > 10.25 ||
                  Math.abs(p.z + n * c) > 9.47)) ||
              obstacle(p.x + n * s, p.z + n * c)
            : solid([p.x + n * s, p.z + n * c])
        ) {
          back = n - 0.22;
          break;
        }
      camera.position.set(
        p.x + back * s,
        1.75 + back * (0.21 - tilt * 0.5),
        p.z + back * c,
      );
      camera.lookAt(p.x - 3 * s, 1.72 + tilt * 2, p.z - 3 * c);
    } else if (streetView) {
      camera.position.set(p.x, 1.84 + p.y * 0.3, p.z);
      camera.lookAt(p.x - s, 1.84 + tilt, p.z - c);
    } else {
      camera.position.set(p.x + 54 * s, 86, p.z + 54 * c);
      camera.lookAt(p.x, 1.9, p.z);
    }
    camera.updateMatrixWorld();
    redraw();
    let rects = [];
    for (let a of [...points].reverse()) {
      let v = new T.Vector3(
          ...(a.el.textContent === "You" ? [p.x, 3.3, p.z] : [a.x, a.y, a.z]),
        ).project(camera),
        u = ((1 + v.x) * innerWidth) / 2,
        y = ((1 - v.y) * innerHeight) / 2;
      let shop = a.el.classList.contains("shop");
      if (shop && streetView) {
        v = new T.Vector3(a.x, 3.7, a.z).project(camera);
        u = ((1 + v.x) * innerWidth) / 2;
        y = ((1 - v.y) * innerHeight) / 2;
      }
      let hide =
        (zone && a.el.textContent === "You") ||
        (streetView &&
          (a.el.textContent.includes("Builder Club") ||
            Math.hypot(a.x - p.x, a.z - p.z) > 30)) ||
        v.z > 1 ||
        v.z < -1 ||
        ((streetView || dist(xy(), spawn) < 3) && a.el.textContent === "You") ||
        (shop &&
          (Math.hypot(a.x - p.x, a.z - p.z) > (streetView ? 48 : 65 / zoom) ||
            u < 74 ||
            u > innerWidth - 74)) ||
        y < 102 ||
        y > innerHeight - 93 ||
        u < 28 ||
        u > innerWidth - 28 ||
        rects.some(
          ([l, h]) =>
            Math.abs(l - u) < (shop ? 162 : 101) && Math.abs(h - y) < 33,
        );
      if (!hide) rects.push([u, y]);
      Object.assign(a.el.style, {
        left: u + "px",
        top: y + "px",
        display: hide ? "none" : "inline-flex",
      });
    }
  }
  let netDraw = updatePeers(dt);
  spot = findNear(p);
  paintFocus();
  if ((spot?.act || "") !== near) {
    near = spot?.act || "";
    hud();
  }
  if (live || dirty || netDraw) {
    renderer.autoClear = true;
    renderer.render(scene, camera);
    if (!streetView || chase) {
      renderer.autoClear = false;
      if (!streetView) renderer.clearDepth();
      let layer = camera.layers.mask;
      camera.layers.set(1);
      renderer.render(scene, camera);
      camera.layers.mask = layer;
    }
    dirty = false;
  }
  requestAnimationFrame(loop);
}
function fallback() {
  if (!base) readDistrict();
  renderer = hero = null;
  world.querySelector("canvas")?.remove();
  tags.innerHTML = "";
  $("#flat").hidden = false;
  $("#flat").innerHTML +=
    '<button class="glass" data-a="Club">Builder Club</button><button class="glass" data-a="People">Nearby people</button>';
  hud();
}
const icons = {
  Explore: "M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20 M16 8l-2 6-6 2 2-6z",
  People:
    "M9 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8 M2 21v-2q0-4 7-4t7 4v2 M16 5q6 3 0 6 M18 15q5 1 4 6",
  Club: "M3 21h18 M5 21V10h14v11 M2 10l10-8 10 8z M10 21v-6h4v6",
  Events: "M3 5h18v16H3z M7 3v4M17 3v4M3 10h18 M8 15h3",
  Travel: "M2 9l8 2 9-8q4-2 2 2l-8 9 2 8-3-1-3-5-5 2 2-5z",
  pin: "M12 22S4 14 4 9a8 8 0 1 1 16 0q0 5-8 13 M15 9a3 3 0 1 0-6 0 3 3 0 1 0 6 0",
  down: "M6 9l6 6 6-6",
  plus: "M4 12h16M12 4v16",
  minus: "M4 12h16",
  reset: "M3 10a9 9 0 1 1 2 8M3 4v6h6",
  close: "M5 5l14 14M19 5L5 19",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M20 4l-2 2M6 18l-2 2",
};
const icon = (k) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[k] +
  '"/></svg>';
const logo =
  '<svg viewBox="0 0 36 36"><path fill="#1c392b" d="M1 9L18 0l17 9v18l-17 9L1 27z"/><path fill="#b8f95b" d="M4 10l14-7 14 7-14 7zm0 3 13 7v12L4 25z"/><path fill="#70b958" d="M20 20l12-7v5l-12 7zm0 8 12-7v4l-12 7z"/></svg>';
const bot =
  '<svg viewBox="0 0 40 40"><rect x="2" y="7" width="36" height="29" rx="12" fill="#c5afff"/><rect x="7" y="13" width="26" height="17" rx="8" fill="#352951"/><path d="M15 20v4m10-4v4" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="20" cy="5" r="3" fill="#c5afff"/></svg>';
const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (a) => "&#" + a.charCodeAt(0) + ";"),
  btn = (a, l, k = "") =>
    '<button type=button data-a="' +
    a +
    '" class="' +
    k +
    '">' +
    l +
    "</button>",
  face = (n, c) =>
    '<span class=face style="--t:' +
    c +
    '">' +
    esc(n[0].toUpperCase()) +
    "</span>";
function hud() {
  ui.innerHTML =
    '<div class=top><div class=row><div class="glass row brand">' +
    logo +
    "<b>BuildPark</b></div><div class=glass>" +
    btn(
      "Travel",
      icon("pin") +
        "<span>" +
        (zone ? venueNames[zone] : cities[d.city]) +
        "<small>Bengaluru · " +
        clock(d.city) +
        "</small></span>" +
        icon("down"),
      "city",
    ) +
    '</div></div><div class="glass row"><span class=demo id=statusLive>Local</span>' +
    btn("light", icon("sun")) +
    btn("Help", "?", "help") +
    btn(
      "Profile",
      face(d.name, d.color) +
        "<span class=profiletext>" +
        esc(d.name.slice(0, 12)) +
        "</span>" +
        icon("down"),
    ) +
    "</div></div>" +
    "<div class=tools>" +
    btn(
      "Tour",
      "<span class=play>▶</span> Park tour <kbd>T</kbd>",
      "glass tourBtn",
    ) +
    btn("Places", icon("pin") + "Places <kbd>B</kbd>", "glass viewbtn") +
    (zone > 1 ? btn("outside", "Exit venue", "glass primary") : "") +
    "</div>" +
    "<div class=loc>" +
    btn(
      "Map",
      "<canvas id=mini width=250 height=250></canvas><span><small>MAP &nbsp; M</small><b id=roadname></b></span>",
      "glass mapbtn",
    ) +
    "</div>" +
    (!zone
      ? '<div class=credit><a target=_blank href="https://openfreemap.org/">OpenFreeMap</a> · <a target=_blank href="https://openmaptiles.org/">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target=_blank>© OpenStreetMap</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/" target=_blank>ODbL</a></div>'
      : "") +
    (near
      ? "<div class=near>" +
        btn(
          near,
          "<kbd>E</kbd>" + esc(spot?.label || near),
          "glass guideAction",
        ) +
        "</div>"
      : "") +
    '<div class=bottom><div class="glass guide">' +
    (renderer
      ? "<kbd>WASD</kbd> Move &nbsp; <kbd>Shift</kbd> Run &nbsp; Drag to orbit"
      : "Directory mode") +
    '</div><div class="row">' +
    voiceButton() +
    btn("Nova", bot + "<span>Ask Nova <em>AI</em></span>", "glass buddy") +
    "</div></div>" +
    "<div class=lens>" +
    btn(
      "View",
      streetView ? (chase ? "First person" : "Aerial view") : "Follow camera",
      "glass viewbtn",
    ) +
    btn("Motion", moving ? "Ⅱ Pause" : "▶ Resume", "glass viewbtn") +
    '<div class="glass stack">' +
    ["plus", "minus", "reset"].map((k) => btn(k, icon(k))).join("") +
    "</div></div>" +
    "<nav class=glass>" +
    ["Explore", "People", "Club", "Events", "Travel"]
      .map((k) => btn(k, icon(k) + k, k === mode ? "active" : ""))
      .join("") +
    "</nav>";

  if (auto)
    ui.insertAdjacentHTML(
      "beforeend",
      '<div id=routeHud class="glass row">→ ' +
        esc(auto.name) +
        " <small id=remaining></small>" +
        btn("cancelWalk", "Stop ×", "dark") +
        "</div>",
    );
  if (renderer && hero) redraw();
  for (let b of ui.querySelectorAll("button"))
    b.title =
      {
        light: "Toggle day and night",
        plus: "Zoom in",
        minus: "Zoom out",
        reset: "Recenter",
        Profile: "Your profile",
        voiceKey: "Voice (C)",
        Voice: "Voice settings",
      }[b.dataset.a] || b.dataset.a;
}
function toast(msg) {
  clearTimeout(timer);
  $(".toast")?.remove();
  let el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  el.role = "status";
  ui.append(el);
  timer = setTimeout(() => el.remove(), 3800);
}
function save() {
  try {
    deviceStore().setItem(deviceKey, JSON.stringify(d));
  } catch {
    alert(
      "Local storage is full or unavailable. Changes may only last this session.",
    );
  }
}
function panel(title, html) {
  if (auto) cancelWalk();
  keys = {};
  goal = null;
  N.end();
  veil.hidden = false;
  aside.innerHTML =
    "<header><h2>" +
    title +
    '</h2><button aria-label="Close" data-a="close">' +
    icon("close") +
    "</button></header><article><span class=pill>BuildPark · Bengaluru</span>" +
    html +
    "</article>";
  aside.scrollTop = 0;
  aside.querySelector("button").focus();
}
function close() {
  veil.hidden = true;
  mode = "Explore";
  hud();
}
const projects = () => seeds.concat(d.projects),
  input = (n, l, v = "", type = "text", opt = "required") =>
    "<label>" +
    l +
    '<input name="' +
    n +
    '" type="' +
    type +
    '" value="' +
    esc(v) +
    '" maxlength="180" ' +
    opt +
    "></label>",
  submit = (l) => "<button class=primary>" + l + "</button>",
  card = (h) => "<div class=card>" + h + "</div>";
let chat = {},
  invite = null;
function record(msg) {
  d.events.unshift({ city: d.city, time: clock(d.city), msg, at: Date.now() });
  d.events = d.events.slice(0, 40);
  save();
}
function recent() {
  return (
    d.events
      .filter((e) => e.city === d.city)
      .slice(0, 4)
      .map((e) => e.time + " · " + e.msg)
      .join(" / ") || "No public activity recorded here yet."
  );
}
function member(i) {
  let [n, r, g, c] = people[i];
  return (
    "<div class=row>" +
    face(n, c) +
    "<div><h3>" +
    n +
    " " +
    (i > 2 ? "<em>AI agent</em>" : "<em>Sample project</em>") +
    "</h3><small>" +
    r +
    "</small></div></div><p>" +
    g +
    "</p>"
  );
}
function need(a) {
  if (d.profile) return false;
  invite = a;
  go("Profile");
  return true;
}
function act(a) {
  return +a.match(/\d+$/)?.[0];
}
function go(a) {
  if (a !== "Profile" && a !== "close" && sessionReview) {
    sessionReview = null;
    invite = null;
  }
  let i = act(a),
    p = people[i],
    q = projects()[i];
  if (notice && (notice.a === a || a === "dismiss")) {
    notice = null;
    drawAlerts();
  }
  if (a === "dismiss") return;
  if (a === "Studio") return discussions();
  if (a === "openTopic") {
    if (need(a)) return;
    return panel(
      "Ask the room",
      "<form id=postTopic>" +
        input("question", "What problem are you tackling?") +
        submit("Post question") +
        "</form>",
    );
  }
  if (a.startsWith("topic")) return topicPage(i);
  if (a === "Match") return matchPanel();
  if (a === "Office")
    return panel(
      "Startup Row",
      "<p>Recognizable office façades are meeting points. Company names do not imply affiliation, vacancies or verified employees.</p>" +
        btn("Studio", "Founder discussions") +
        btn("Match", "Match by skill or goal", "primary") +
        btn("Club", "See what people are building") +
        btn("walk4", "Walk to International Tech Park") +
        btn("walk3", "Walk to Startup Row") +
        btn("walk5", "Walk to Founders Club"),
    );
  if (a.startsWith("peer-")) return peerPage(a.slice(5));
  if (a.startsWith("invite-")) {
    if (need(a)) return;
    let to = a.slice(7);
    return push("contact", { to }, () => peerPage(to));
  }
  if (a.startsWith("dm-")) return thread(a.slice(3));
  if (a.startsWith("talk-")) return talkTo(a.slice(5));
  if (a === "talkMic") return N.listen();
  if (a === "talkEnd") return N.end();
  if (a === "talkSound") {
    d.quietNPCs = !d.quietNPCs;
    save();
    return drawTalk(N.current());
  }
  if (N.current() && /^(walk|room|shared|Events)/.test(a)) N.end();
  if (a === "Voice") return voicePanel();
  if (a.startsWith("voice") || a.startsWith("hush-") || a.startsWith("block-") || a.startsWith("unblock-") || a.startsWith("stage") || a === "pickup" || a === "hangup")
    return voiceDo(a);
  if (a.startsWith("crew")) return crewRoom(i);
  if (a.startsWith("mark-")) return visitLandmark(...a.split("-").slice(1).map(Number));
  if (a.startsWith("shared")) return sharedProject(i);
  if (a.startsWith("apply")) {
    if (need(a)) return;
    return push("join", { idx: i }, () => sharedProject(i));
  }
  if (/^(approve|decline)-/.test(a))
    return push(
      "decide",
      {
        idx: i,
        to: a.split("-")[1],
        status: a.startsWith("approve") ? "accepted" : "declined",
      },
      () => (a.startsWith("approve") ? crewRoom(i) : sharedProject(i)),
    );
  if (a === "host") {
    if (need(a)) return;
    return panel(
      "Host a hackathon",
      "<form id=challenge>" +
        input("title", "Event name") +
        input("date", "Deadline", "", "date") +
        input("needs", "What skills are you looking for?") +
        submit("Post to the park") +
        "</form>",
    );
  }
  if (["Explore", "People", "Club", "Events", "Travel"].includes(a)) {
    mode = a;
    hud();
  }
  if (!renderer && (a.startsWith("dest") || a.startsWith("room")))
    return toast("3D requires WebGL 2");
  if (a === "Places" || (a === "Map" && zone)) return parkMap();
  if (a === "Help")
    return panel(
      "How to play",
      card(
        "<h3>Bring an idea. Find your team.</h3><p>Set your goal in Profile, visit a stand in the Builder Club and send a team request. Turn on voice to talk with people nearby, and walk up to any AI character to talk with them.</p>",
      ) +
        [
          "WASD / arrows · Move",
          "Shift · Run",
          "Drag / Q and R · Look around",
          "Scroll · Zoom",
          "C · Turn on voice, then mute or unmute",
          "V · Switch camera",
          "E · Interact / sit / stand",
          "M · Nearby map",
          "B · Park map",
          "T · Park tour",
          "P · Pause street life",
          "Esc · Close or cancel route",
        ]
          .map((t) => "<b>" + t + "</b>")
          .join("") +
        btn("Tour", "Take the tour", "primary") +
        btn("Profile", "My profile"),
    );
  if (a === "Tour") return tourStop(0);
  if (a === "finish") return exitTour();
  if (a === "continue") return tour.j === 7 ? exitTour() : tourStop(tour.j + 1);
  if (a === "previous") return tourStop(tour.j - 1);
  if (a === "tourLand") return land(tour.j);
  if (a === "cancelWalk") return cancelWalk();
  if (a.startsWith("walk")) return walk(i);
  if (a.startsWith("land")) return land(i);
  if (a === "dest9") {
    zoneJump(1, [-4, 6], 0);
    return;
  }
  if (a.startsWith("dest")) {
    let [, x, z, r] = destinations[i];
    zoneJump(1, [x, z], r);
    return;
  }
  if (a.startsWith("room"))
    return zoneJump(
      i,
      [onServer ? (parseInt(myself.slice(-2), 16) / 255 - 0.5) * 3.4 : 0, 6],
      0,
    );
  if (a === "outside") {
    let [x, z] = doors[zone - 2] || (zone === 8 ? [30, -42] : [1, -41]);
    return zoneJump(1, [x, z + 2.3], Math.PI);
  }
  if (a === "stand") return stand();
  if (a.startsWith("sit")) return sit(i);
  if (a === "wave") {
    wave = Date.now() + 3500;
    close();
    broadcast();
    return toast("Waved to nearby players");
  }
  if (a === "Map") return mapUI();
  if (a === "Motion") {
    moving = !moving;
    dirty = true;
    hud();
    return;
  }
  if (a === "View") {
    if (!renderer) return toast("3D rendering needs WebGL");
    if (!streetView) {
      streetView = true;
      chase = true;
    } else if (chase) chase = false;
    else streetView = false;
    tilt = 0;
    dirty = true;
    hud();
    return;
  }
  if (a === "extend") {
    online = !online;
    return mapUI();
  }
  if (a === "home") {
    angle = focusAngle;
    if (renderer) build(spawn);
    close();
    return;
  }
  if (a.startsWith("road")) return jump(nearest(xy(), [streets[i]]).point);
  if (a.startsWith("visit")) return jump(places[i].point);
  if (a.startsWith("poi")) {
    let o = places[i],
      r = nearest(o.point, streets),
      [lat, lon] = geo(o.point);
    return panel(
      esc(o.name),
      card(
        "<span class=pill>" +
          esc(o.type) +
          "</span><h3>" +
          esc(r?.a.c || cities[d.city]) +
          "</h3><p>Nearest mapped street · " +
          Math.round(dist(xy(), o.point)) +
          ' m straight-line distance</p><p>Map snapshot only. Shop status, entrance and exterior may differ.</p><a href="https://www.openstreetmap.org/?mlat=' +
          lat +
          "&mlon=" +
          lon +
          "#map=19/" +
          lat +
          "/" +
          lon +
          '" target=_blank rel=noopener>View map source ↗</a>',
      ) +
        btn("visit" + i, "Jump to nearby street", "primary") +
        btn("Map", "Browse district"),
    );
  }
  if (a === "close" || a === "Explore") {
    sessionReview = null;
    invite = null;
    close();
    return;
  }
  if (a === "plus" || a === "minus") return scale(a === "plus" ? 1.17 : 0.85);
  if (a === "reset" && !renderer) return;
  if (a === "reset" && zone) return zoneJump(zone, [0, zone === 1 ? 8 : 6]);
  if (a === "reset") {
    angle = focusAngle;
    zoom = 1;
    goal = null;
    streetView = true;
    chase = true;
    tilt = 0;
    cam3.fov = 60;
    build(spawn);
    size();
    hud();
    return;
  }
  if (a === "light") {
    d.night = !d.night;
    d.day = true;
    save();
    applyLight();
    hud();
    return;
  }
  if (a === "Travel")
    return panel(
      "Travel",
      "<p>Founder Square is the social hub. Take a break on a mapped Bengaluru street, then return here to meet your team.</p><p><b>In all of BuildPark: " + live("*") + "</b></p>" +
        cityMap() +
        btn("dest0", "<span>Founder Square<small>Meeting place, made for BuildPark</small></span>" + live("1"), "primary between") +
        btn("Places", "Offices, venues & courts") +
        btn("Tour", "Take the park tour") +
        cities
          .map((n, j) =>
            btn(
              "city" + j,
              "<span>" +
                n +
                "<small>" +
                names[j] +
                "</small></span>" +
                live("street" + j),
              !zone && j === d.city ? "between primary" : "between",
            ) +
            "<div class=landmarks>" + landmarks[j].map((m, k) => btn("mark-" + j + "-" + k, esc(m.split(" - ")[0].split(",")[0]))).join("") + "</div>",
          )
          .join("") +
        btn("lightView", d.day ? "Use local daylight" : "Use daytime preview"),
    );
  if (a === "lightView") {
    d.day = !d.day;
    d.night = false;
    save();
    applyLight();
    return go("Travel");
  }
  if (a.startsWith("city")) {
    if (!renderer) return toast("Requires WebGL 2.");
    zone = 0;
    d.city = i;
    streetView = chase = true;
    cam3.fov = 60;
    tilt = 0;
    anchor = null;
    record("A visitor arrived at " + names[i]);
    angle = 0.45;
    zoom = 1;
    size();
    build();
    close();
    return toast("Welcome to " + names[i] + " · " + cities[i]);
  }
  if (a === "Profile")
    return panel(
      "Your builder profile",
      "<p>" +
        (onServer
          ? "Your name, role, goal, color and optional LinkedIn are visible to everyone in the park, and NPCs can mention them."
          : "This preview saves your profile on this browser. Local tabs may see your profile.") +
        " Use a nickname and share only details you want others to see.</p><form id=profile>" +
        input(
          "name",
          "Display name",
          d.profile ? d.name : "",
          "text",
          "required",
        ) +
        input("role", "Role or skills", d.role, "text", "") +
        input("goal", "What do you want to build?", d.goal) +
        input(
          "link",
          "LinkedIn profile (optional)",
          d.link,
          "url",
          'pattern="https://(www[.])?linkedin[.]com/in/.+"',
        ) +
        "<label>Avatar color<select name=color>" +
        ["Lime", "Coral", "Ocean", "Lavender"]
          .map((n, j) => {
            let c = ["#bbf568", "#ff8666", "#77cafa", "#c1a1ff"][j];
            return (
              '<option value="' +
              c +
              '" ' +
              (c === d.color ? "selected" : "") +
              ">" +
              n +
              "</option>"
            );
          })
          .join("") +
        "</select></label>" +
        submit(d.profile ? "Save profile" : "Join as a builder") +
        "</form>" +
        btn("Progress", "My progress →") +
        btn("Memory", "Nova’s memory") +
        btn("Reset", "Reset this device"),
    );
  if (a === "Reset") {
    if (
      confirm(
        "Clear this device’s profile and local data? Projects you published stay in the park.",
      )
    ) {
      deviceStore().removeItem(deviceKey);
      if (onServer) {
        deviceStore().removeItem("buildpark_builder");
        deviceStore().removeItem("buildpark_proof");
      }
      location.reload();
    }
    return;
  }
  if (a === "Progress")
    return panel(
      "My progress",
      card(
        "<h3>" +
          (d.projects.length +
            roomState.posts.filter((p) => p.by === myself).length) +
          " projects · " +
          (Object.keys(d.feedback).length +
            roomState.posts.filter((p) => p.ratings[myself]).length) +
          " reviews</h3><p>" +
          Object.values(roomState.edges).filter((s) => s === "friends").length +
          " connections · " +
          d.saved.length +
          " saved events</p>",
      ) +
        roomState.posts
          .map((p, j) =>
            p.by === myself || p.team[myself]
              ? btn(
                  "shared" + j,
                  esc(p.title) +
                    " · " +
                    (p.team[myself]?.status ||
                      Object.keys(p.team).length + " requests"),
                )
              : "",
          )
          .join("") +
        btn("Club", "Visit Builder Club"),
    );
  if (a === "People") return livePanel();
  if (a.startsWith("person"))
    return panel(
      "Sample project",
      member(i) + btn("People", "View connected players"),
    );
  if (a === "Nova" || a.startsWith("chat") || a.startsWith("guide-")) {
    let guide = a.startsWith("guide-"),
      nova = a === "Nova",
      best = peers().find((v) => v.match),
      intro =
        (nova
          ? "Hi " +
            d.name +
            "! " +
            (d.memory ? "Your goal is " + d.memory + ". " : "")
          : i === 3
            ? "I curate the club. "
            : "I guide builders around the park. ") +
        roomCounts() +
        ". " +
        bulletin();
    return panel(
      nova
        ? "Nova · AI companion"
        : guide
          ? esc(a.slice(6)) + " · AI agent"
          : p[0],
      (nova || guide ? "" : member(i)) +
        "<small>" +
        "AI agent · quick answers from the park noticeboard" +
        '</small><div class="card purple">' +
        esc(intro) +
        "</div>" +
        (nova && (onServer || web) ? btn("talk-nova", "🎙 Talk with Nova", "primary") : "") +
        (best ? peerCard(best) : "") +
        (chat[a] || [])
          .map(
            ([m, r]) =>
              card("<b>You</b><p>" + esc(m) + "</p>") +
              '<div class="card soft">' +
              esc(r) +
              "</div>",
          )
          .join("") +
        '<form id=talk data-key="' +
        a +
        '">' +
        input("msg", "Ask about projects, builders or places") +
        submit("Send") +
        '</form><div class="row wrap">' +
        (nova ? btn("Memory", "Memory") : "") +
        btn("walk0", "Walk to club") +
        btn("Match", "Find a teammate") +
        btn("Places", "Park map") +
        "</div>",
    );
  }

  if (a === "Memory")
    return panel(
      "Companion memory",
      "<p>Only this note is remembered by Nova, on this device. It is sent with your message when you ask Nova something, never saved on the server and never shown to other NPCs.</p><form id=memory>" +
        input("memo", "Remember this goal", d.memory) +
        submit("Remember locally") +
        "</form>" +
        btn("forget", "Delete memory") +
        btn("Nova", "Back to Nova"),
    );
  if (a === "forget") {
    d.memory = "";
    save();
    return go("Nova");
  }
  if (a === "Club")
    return panel(
      "Builder Club",
      '<div class="card soft"><h3>Show your work</h3><p>Put a prototype on a stand and ask for one specific piece of feedback.</p>' +
        btn("New", "＋ Showcase a project", "dark") +
        "</div>" +
        btn("Studio", "Founder Studio · questions & lessons") +
        btn("Events", "Hackathon wall →") +
        btn("Match", "Find a teammate") +
        btn("walk0", "Walk to the club") +
        Object.keys(roomState.crews).map((j) => btn("crew" + j, "Team room · " + esc(roomState.posts[j]?.title || "Project"), "primary")).join("") +
        roomState.posts.map(showPost).join("") +
        "<h3>Examples & local stands</h3>" +
        projects()
          .map((o, j) =>
            d.blocked.includes(o.owner)
              ? ""
              : card(
                  "<span class=pill>Stand " +
                    (j + 1) +
                    " · " +
                    (o.owner === -1 ? "You" : people[o.owner][0]) +
                    "</span><h3>" +
                    esc(o.title) +
                    "</h3><p>" +
                    esc(o.desc) +
                    "</p>" +
                    btn("project" + j, "Visit stand →"),
                ),
          )
          .join(""),
    );
  if (a === "New") {
    if (need(a)) return;
    return panel(
      "Showcase a project",
      "<form id=new>" +
        input("title", "Project name") +
        input("desc", "One-line description") +
        input("ask", "One question for visitors") +
        input("needs", "Looking for (optional)", "", "text", "") +
        input(
          "link",
          "Demo URL (optional)",
          "",
          "url",
          'pattern="https://.+"',
        ) +
        '<label>Screenshot (optional, under 500 KB)<input type=file accept="image/png,image/jpeg,image/webp" name=photo></label>' +
        submit(onServer ? "Publish to the park" : "Publish to local club") +
        "</form>",
    );
  }
  if (a.startsWith("project")) {
    let f = d.feedback[i];
    return panel(
      esc(q.title),
      card(
        (q.photo
          ? '<img alt="Project screenshot" src="' + q.photo + '">'
          : "") +
          "<p>" +
          esc(q.desc) +
          "</p><h3>" +
          esc(q.ask) +
          "</h3>" +
          (q.link
            ? '<a target=_blank rel="noopener noreferrer" href="' +
              esc(q.link) +
              '">Open demo ↗</a>'
            : ""),
      ) +
        (q.owner === -1
          ? "<p>This is your stand. Owners cannot review their own work.</p>"
          : (f
              ? card(
                  "<b>Your review</b><p>Usefulness " +
                    f.u +
                    " · Design " +
                    f.d +
                    " · Originality " +
                    f.o +
                    "</p><p>" +
                    esc(f.note) +
                    "</p>",
                )
              : '<form class=card id=review data-id="' +
                i +
                '">' +
                ["Usefulness", "Design", "Originality"]
                  .map(
                    (n) =>
                      "<label>" +
                      n +
                      "<select name=" +
                      n[0].toLowerCase() +
                      ' required><option value="">Rate out of 5</option>' +
                      [1, 2, 3, 4, 5]
                        .map(
                          (v) =>
                            "<option value=" + v + ">" + v + " / 5</option>",
                        )
                        .join("") +
                      "</select></label>",
                  )
                  .join("") +
                input("note", "What could improve?") +
                submit("Submit review") +
                "</form>") +
            (d.requests.includes(i)
              ? "<b>Team request saved locally ✓</b>"
              : btn("join" + i, "Build with me", "dark")) +
            btn("person" + i, "Meet " + people[i][0])) +
        btn("Club", "Back to club"),
    );
  }
  if (a.startsWith("join")) {
    if (need(a)) return;
    if (!d.requests.includes(i)) d.requests.push(i);
    save();
    return go("project" + i);
  }
  if (a === "Events") return eventBoard();
  if (a.startsWith("save")) {
    d.saved = d.saved.includes(i)
      ? d.saved.filter((j) => j !== i)
      : [...d.saved, i];
    save();
    return go("Events");
  }
}

function answer(msg, k) {
  let i = act(k),
    s = msg.toLowerCase();
  if (/how.*day|happen|recent|activity/.test(s)) return bulletin();
  if (k.startsWith("guide-") && /coffee|chai|snack|drink/.test(s))
    return "Try Filter Coffee by the Builder Club or the chai cart in Founder Square.";
  if (/how.*start|what.*do|help/.test(s))
    return "Try B for the map, walk to Builder Club, then press E. Show a project or post a question in Founder Studio.";
  if (i < 3)
    return (
      "Thanks for reaching out! I’d love your feedback on " +
      seeds[i].title +
      ". Try the project stand in the club."
    );
  if (zone && /nearby|shops|restaurant|cafe|cafés|where/.test(s))
    return "Try Filter Coffee, the Builder Club or the sports grounds. Use Places for quick travel.";
  if (/nearby|shops|restaurant|cafe|cafés/.test(s))
    return (
      "Nearby map listings: " +
      places
        .slice()
        .sort((a, b) => dist(a.point, xy()) - dist(b.point, xy()))
        .slice(0, 4)
        .map((a) => a.name)
        .join(", ") +
      ". Tap the map to explore. Opening status unknown."
    );
  if (/news|headline/.test(s)) return "I can’t verify live headlines offline.";
  if (/today|day|happen|recent|activity/.test(s)) return bulletin();
  if (/time|city|where/.test(s))
    return (
      names[d.city] +
      ", " +
      cities[d.city] +
      " · " +
      clock(d.city) +
      ". Travel opens the city portals."
    );
  if (/team|people|builder|meet|design|health|voice|who/.test(s))
    return (
      [...remote.values()]
        .filter((a) => a.zone === room())
        .map((v) => v.name)
        .join(", ") || "No other players are here yet."
    );
  if (/project|club|show/.test(s))
    return (
      roomState.posts
        .concat(projects())
        .filter((o) => !d.blocked.includes(o.owner))
        .map((o) => o.title)
        .join(", ") + ". Visit the club to review one."
    );
  if (/hello|hi\b/.test(s)) return "Hi! Ask me what happened today.";
  return "I don’t know that in the offline demo. Try “Who is here?” or “What happened today?”";
}
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  let f = e.target,
    v = Object.fromEntries(new FormData(f)),
    i = +f.dataset.id;
  for (let k in v)
    if (typeof v[k] === "string") {
      if (v[k] && !v[k].trim()) return alert("Please enter a non-empty value.");
      v[k] = v[k].trim();
    }
  if (f.id === "say") {
    f.reset();
    return N.ask(v.msg);
  }
  if (f.id === "coords") {
    let parts = v.ll.split(",");
    let [lat, lon] = parts.map(Number);
    if (
      parts.length !== 2 ||
      parts.some((x) => !x.trim()) ||
      !Number.isFinite(lat + lon) ||
      Math.abs(lat) > 85 ||
      Math.abs(lon) > 180
    )
      return alert("Enter latitude, longitude as decimal degrees.");
    let uv = merc([lat, lon]),
      q = uv.map((v, i) => (v - base[i]) * units);
    if (Math.hypot(...q) > 30000)
      return alert(
        "Select a closer city first. This preview supports 30 km around each starting district.",
      );
    close();
    extend(q, true);
    return;
  }
  if (f.id === "postTopic") {
    if (onServer) return push("topic", v, discussions);
    (d.topics ??= []).push({ ...v, name: d.name, answers: [] });
    save();
    return discussions();
  }
  if (f.id === "reply") {
    if (onServer) return push("reply", { ...v, idx: i }, () => topicPage(i));
    d.topics[i].answers.push({ ...v, name: d.name });
    save();
    return topicPage(i);
  }
  if (f.id === "direct") {
    let to = f.dataset.peer;
    return push("dm", { to, text: v.msg }, () => {
      (messages[to] ??= []).push(["You", v.msg]);
      f.reset();
      redrawThread(to);
      f.elements.msg.focus();
    });
  }
  if (["crewsay", "crewrepo", "crewgithub"].includes(f.id)) {
    let k = f.id.slice(4);
    return push("crew-" + k, { idx: Number(f.dataset.id), ...v }, () => {
      if (k === "say") {
        f.reset();
        f.elements.text.focus();
        $("#crewchat").scrollTop = 1e6;
      } else toast("Saved for the team");
    });
  }
  if (f.id === "challenge") return push("event", v, () => go("Events"));
  if (f.id === "rating")
    return push("rate", { idx: i, ...v }, () => sharedProject(i));
  if (f.id === "profile") {
    if (v.name.length > 24)
      return alert("Use 24 characters or fewer for your name.");
    Object.assign(d, v, { profile: true });
    save();
    if (renderer) build();
    await broadcast();
    let dest = invite;
    invite = null;
    close();
    if (sessionReview) {
      let { i, v } = sessionReview;
      sessionReview = null;
      go("project" + i);
      let form = $("#review");
      for (let k in v) form.elements[k].value = v[k];
      form.querySelector("button").textContent = "Confirm review as " + d.name;
    } else if (dest) go(dest);
    else go("Nova");
  }
  if (f.id === "memory") {
    d.memory = v.memo;
    save();
    go("Nova");
  }
  if (f.id === "new") {
    if (
      v.photo.size > 500000 ||
      (v.photo.size &&
        !["image/png", "image/jpeg", "image/webp"].includes(v.photo.type))
    )
      return alert("Choose a PNG, JPEG or WebP under 500 KB.");
    v.photo = v.photo.size
      ? await new Promise((resolve) => {
          let r = new FileReader();
          r.onload = () => resolve(r.result);
          r.readAsDataURL(v.photo);
        })
      : "";
    if (onServer) {
      if (sharing) return;
      sharing = true;
      await push("publish", v, () => sharedProject(roomState.posts.length - 1));
      sharing = false;
      return;
    }
    v.owner = -1;
    d.projects.push(v);
    if ([3, 6].includes(zone)) refreshStands();
    record("New project: " + v.title);
    go("project" + (projects().length - 1));
  }
  if (f.id === "review") {
    if (!d.profile) {
      sessionReview = { i, v };
      return need("project" + i);
    }
    review(i, v);
  }
  if (f.id === "talk") {
    let k = f.dataset.key,
      r = answer(v.msg, k);
    if (onServer && k === "Nova")
      try {
        r = "";
        for await (let line of npcReply({ id: "nova" }, v.msg, false))
          if (line.text) r += (r ? " " : "") + line.text;
      } catch (e) {
        r = e.message;
      }
    (chat[k] ??= []).push([v.msg, r]);
    if (!f.isConnected || veil.hidden) return;
    go(k);
    aside.scrollTop = aside.scrollHeight;
    $("#talk input").focus();
  }
});
let sessionReview;
function review(i, v) {
  if (d.profile && !d.feedback[i] && projects()[i].owner !== -1) {
    d.feedback[i] = v;
    record("A visitor reviewed " + projects()[i].title);
  }
  go("project" + i);
}
document.addEventListener("input", (e) => {
  if (e.target.id === "search") {
    let n = 0;
    aside.querySelectorAll(".card").forEach((c) => {
      let show = c.textContent
        .toLowerCase()
        .includes(e.target.value.toLowerCase());
      c.classList.toggle("hide", !show);
      if (show) n++;
    });
    $("#empty").hidden = !!n;
  }
});
document.addEventListener("click", (e) => {
  let a = e.target.closest("[data-a]")?.dataset.a;
  if (e.target === veil) a = "close";
  if (a) {
    if (a === "close") sessionReview = null;
    go(a);
  }
});
onkeydown = (e) => {
  if (e.target.matches?.("input,textarea,select")) {
    if (e.key === "Escape") N.current() ? N.end() : go("close");
    return;
  }
  if (tour) {
    e.preventDefault();
    if (e.key === "Escape") exitTour();
    if (e.key === " " || e.key === "ArrowRight") go("continue");
    if (e.key === "ArrowLeft" && tour.j) go("previous");
    if (e.key === "Enter") go("tourLand");
    return;
  }
  if (
    e.repeat &&
    ["t", "b", "v", "m", "p", "e"].includes(e.key.toLowerCase()) &&
    veil.hidden
  )
    return;
  if (veil.hidden && e.key.toLowerCase() === "t") return go("Tour");
  if (veil.hidden && auto && e.key === "Escape") return cancelWalk();
  if (e.key.toLowerCase() === "b" && veil.hidden) return go("Places");
  if (e.key.toLowerCase() === "p" && veil.hidden) return go("Motion");
  if (e.key.toLowerCase() === "v" && veil.hidden) return go("View");
  if (e.key.toLowerCase() === "m" && veil.hidden) return go("Map");
  if (e.key === "Escape" && N.current()) return N.end();
  if (veil.hidden && !e.repeat && e.key.toLowerCase() === "c" && !e.ctrlKey && !e.metaKey) return go("voiceKey");
  if (e.key === "Escape") {
    sessionReview = null;
    go("close");
    return;
  }
  if (!veil.hidden) return;
  if (e.key.toLowerCase() === "e" && near) return go(near);
  keys[e.key.toLowerCase()] = true;
};
onkeyup = (e) => (keys[e.key.toLowerCase()] = false);
onblur = () => (keys = {});
onresize = size;
onpagehide = () => {
  N.end();
  V.dropAll();
  V.closeMic();
};
async function start() {
  try {
    await document.fonts.load("bold 22px Kannada");
  } catch {}
  try {
    init();
    network();
  } catch (e) {
    console.warn(e);
    fallback();
    network();
  }
  hud();
  setInterval(() => {
    applyLight();
    hud();
  }, 60000);
}
start();
// For the automated checks in ../tests, and handy in the browser console.
window.buildpark = {
  id: myself,
  go,
  at: (z, x, y, r = 0) => zoneJump(z, [x, y], r),
  levels: V.levels,
  people: () => [...remote.values()],
  voice: V.voice,
  npc: () => N.current(),
  npcState: () => npcState,
  spot: (id) => spotOf({ id, actor: actors.find((a) => ["police", "delivery"].includes(a.type) && walkerId(a) === id) }),
};
