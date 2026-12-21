// node tools/shoot-studio.mjs: the studio at rest, without composer or label, for the shapes to push off from.
import { writeFileSync } from "node:fs"; import { open, ROOT } from "./host.mjs";
const { film, createCanvas } = await open(`${ROOT}/films/freedom`), c = createCanvas(1920, 1080); film.plate(c.getContext("2d"), 26.4); writeFileSync(`${ROOT}/cache/studio.png`, c.toBuffer("image/png"));
