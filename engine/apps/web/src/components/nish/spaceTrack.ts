/**
 * The effort track: slanted bars, ivory on the first level, then deep space that gets busier with
 * every level. Fast stretches the stars, Ultracode turns the sky red. Painted on one canvas, only
 * while the sheet is open.
 */

type Rgb = readonly [number, number, number];
type Sky = {
  stars: number;
  speed: number;
  nebula: number;
  streak: number;
  shoot: number;
  left: Rgb;
  right: Rgb;
  cloudA: Rgb;
  cloudB: Rgb;
};

const rgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

const sky = (
  stars: number,
  speed: number,
  nebula: number,
  streak: number,
  shoot: number,
  left: string,
  right: string,
  cloudA: string,
  cloudB: string,
): Sky => ({
  stars,
  speed,
  nebula,
  streak,
  shoot,
  left: rgb(left),
  right: rgb(right),
  cloudA: rgb(cloudA),
  cloudB: rgb(cloudB),
});

const LEVELS: readonly Sky[] = [
  sky(0, 0, 0, 0, 0, "#070b1c", "#0b1230", "#000000", "#000000"),
  sky(95, 0.32, 0.25, 0, 0, "#08123a", "#0c2158", "#10406e", "#0a2a55"),
  sky(160, 0.55, 0.75, 0.25, 0, "#160a3c", "#141c5c", "#4a1c8c", "#1c3a9a"),
  sky(250, 0.85, 0.95, 0.6, 1, "#2a0a44", "#22125e", "#7c1f86", "#3c24b0"),
  sky(380, 1.35, 1.15, 0.8, 1, "#3a0c52", "#1c1668", "#a02a9a", "#5a34e0"),
];

const RED = {
  left: rgb("#3a0508"),
  right: rgb("#2a040c"),
  cloudA: rgb("#c41a24"),
  cloudB: rgb("#8c0f2e"),
};

const BLUE_STARS: readonly Rgb[] = [
  [185, 205, 240],
  [215, 232, 255],
  [255, 255, 255],
];
const RED_STARS: readonly Rgb[] = [
  [230, 60, 70],
  [255, 105, 110],
  [255, 190, 185],
];

const IVORY = "#f4f1e9";
const UNLIT = "#26231e";
const WIDTH = 372;

/** Small seeded noise, so the same stars come back every time. */
const noise = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const STARS = Array.from({ length: 420 }, (_, i) => {
  const pick = noise(i * 4 + 2);
  return {
    x: noise(i * 4) * WIDTH,
    y: noise(i * 4 + 1),
    depth: pick < 0.62 ? 0 : pick < 0.92 ? 1 : 2,
    seed: noise(i * 4 + 3),
  };
});

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const css = (c: Rgb, alpha = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;

export interface TrackState {
  /** How many bars the model has. */
  readonly count: number;
  /** The chosen bar, 0 based. */
  readonly index: number;
  readonly fast: boolean;
  readonly red: boolean;
  /** The sky of the real level when the bars show only part of a longer scale. */
  readonly sky?: number;
}

/** Which of the five skies a bar shows: the first is ivory, the last one the busiest. */
export function skyLevel(index: number, count: number): number {
  if (index <= 0) return 0;
  if (index >= count - 1) return 4;
  return Math.min(3, 1 + Math.round(((index - 1) * 2) / Math.max(1, count - 3)));
}

export function paintTrack(
  canvas: HTMLCanvasElement,
  read: () => TrackState,
  still: boolean,
): () => void {
  const context = canvas.getContext("2d");
  if (!context) return () => {};
  const first = read();
  const now: Sky = { ...LEVELS[first.sky ?? skyLevel(first.index, first.count)]! };
  let boost = first.fast ? 2.1 : 1;
  let redness = first.red ? 1 : 0;
  // 0 while the first bar is plain ivory, 1 once space has swept across it.
  let swept = (first.sky ?? first.index) > 0 ? 1 : 0;
  let travelled = 4;
  let last = 0;
  let frame = 0;

  const draw = (time: number) => {
    const dt = last ? Math.min(0.05, (time - last) / 1000) : 1 / 60;
    last = time;
    const state = read();
    const level = state.sky ?? skyLevel(state.index, state.count);
    const target = LEVELS[level]!;
    const ease = still ? 1 : 1 - Math.pow(1 - 0.065, dt * 30);
    for (const key of ["stars", "speed", "nebula", "streak", "shoot"] as const) {
      now[key] = mix(now[key], target[key], ease);
    }
    for (const key of ["left", "right", "cloudA", "cloudB"] as const) {
      now[key] = mixRgb(now[key], target[key], ease);
    }
    boost = mix(boost, state.fast ? 2.1 : 1, ease);
    redness = mix(redness, state.red ? 1 : 0, ease);
    swept = still
      ? Number(level > 0)
      : Math.max(0, Math.min(1, swept + (level > 0 ? dt : -dt) / 1.3));
    travelled += now.speed * boost * dt;

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const gap = 4;
    const slant = 14;
    const bar = (width - gap * (state.count - 1)) / state.count;
    // The first level sits on the right, and everything flies out of the right edge.
    const shape = (i: number) => {
      const x = width - (i + 1) * bar - i * gap;
      context.moveTo(x + slant, 0);
      context.lineTo(x + bar, 0);
      context.lineTo(x + bar - slant, height);
      context.lineTo(x, height);
      context.closePath();
    };
    context.beginPath();
    for (let i = 0; i < state.count; i++) if (i > state.index) shape(i);
    context.fillStyle = UNLIT;
    context.fill();

    context.save();
    context.beginPath();
    for (let i = 0; i <= state.index; i++) shape(i);
    context.clip();
    if (swept < 1) {
      context.fillStyle = IVORY;
      context.fillRect(0, 0, width, height);
    }
    if (swept > 0) {
      context.save();
      if (swept < 1) {
        context.beginPath();
        context.rect(width * (1 - swept), 0, width * swept, height);
        context.clip();
      }
      const left = mixRgb(now.left, RED.left, redness);
      const right = mixRgb(now.right, RED.right, redness);
      const back = context.createLinearGradient(0, 0, width, 0);
      back.addColorStop(0, css(right));
      back.addColorStop(1, css(left));
      context.fillStyle = back;
      context.fillRect(0, 0, width, height);

      context.globalCompositeOperation = "lighter";
      const clouds = [
        { colour: mixRgb(now.cloudA, RED.cloudA, redness), at: 0.28, drift: 0.035, ry: 34, ph: 0 },
        { colour: mixRgb(now.cloudB, RED.cloudB, redness), at: 0.72, drift: -0.03, ry: 30, ph: 2 },
      ];
      for (const cloud of clouds) {
        const along = (((cloud.at + travelled * cloud.drift) % 1.2) + 1.2) % 1.2;
        const cx = (along - 0.1) * width;
        const cy = height * 0.5 + Math.sin((time / 1000) * 1.4 + cloud.ph) * 12;
        context.save();
        context.translate(cx, cy);
        context.scale(1, cloud.ry / 78);
        const glow = context.createRadialGradient(0, 0, 0, 0, 0, 110);
        glow.addColorStop(0, css(cloud.colour, Math.min(1, now.nebula * 0.8)));
        glow.addColorStop(1, css(cloud.colour, 0));
        context.fillStyle = glow;
        context.fillRect(-110, -110, 220, 220);
        context.restore();
      }

      const scale = width / WIDTH;
      for (let i = 0; i < Math.min(STARS.length, Math.ceil(now.stars)); i++) {
        const star = STARS[i]!;
        const x =
          ((((star.x - travelled * [16, 38, 85][star.depth]!) % WIDTH) + WIDTH) % WIDTH) * scale;
        const y = star.y * height;
        const twinkle =
          0.55 + 0.45 * Math.sin((time / 1000) * (1.1 + star.seed * 2.4) + star.seed * 30);
        const colour = mixRgb(BLUE_STARS[star.depth]!, RED_STARS[star.depth]!, redness);
        const radius = 0.55 + star.depth * 0.5 + star.seed * 0.35;
        const length =
          ([0, 1.5, 7][star.depth]! * now.streak + (boost - 1) * [2.5, 7, 16][star.depth]!) *
          (0.6 + star.seed);
        const alpha = Math.min(1, (now.stars - i) / 18) * (0.4 + 0.6 * twinkle);
        if (length > 2) {
          // Three pieces, each thinner and fainter, so the trail tapers away from the star.
          context.lineCap = "round";
          for (let piece = 2; piece >= 0; piece--) {
            context.strokeStyle = css(colour, alpha * (1 - piece * 0.33));
            context.lineWidth = radius * (1.3 - piece * 0.4);
            context.beginPath();
            context.moveTo(x + (length * piece) / 3, y);
            context.lineTo(x + (length * (piece + 1)) / 3, y);
            context.stroke();
          }
        } else {
          context.fillStyle = css(colour, alpha);
          context.beginPath();
          context.arc(x, y, radius, 0, Math.PI * 2);
          context.fill();
        }
      }
      // Shooting stars cross at the angle of the NISH mark.
      for (let j = 0; j < Math.round(now.shoot * 2); j++) {
        const phase = ((time / 1000) * (0.3 + 0.08 * j) + j * 0.37) % 1;
        const hx = width * (1.15 - 1.3 * phase) + j * 40;
        const hy = -10 + (height + 20) * phase;
        for (let q = 0; q < 14; q++) {
          const fade = 1 - q / 14;
          context.fillStyle = css(mixRgb([240, 225, 255], RED_STARS[2]!, redness), fade);
          context.beginPath();
          context.arc(hx + q * 5, hy - q * 3.1, Math.max(0.3, 2 * fade), 0, Math.PI * 2);
          context.fill();
        }
      }
      context.restore();
    }
    context.restore();
    if (!still) frame = requestAnimationFrame(draw);
  };

  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
