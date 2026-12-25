/* What the supplies of the tube give in the seconds that follow the switch, one way and the other.
   The heater takes its time and the three guns do not wake together; the circuit that sets their
   level hunts for it, and the picture flashes, sinks and breathes until it has found it. Blanking
   needs its voltage too: while that is missing the beam lights the whole raster, whatever the
   signal says, and leaves its way back up in sight. */
type Vec3 = [number, number, number];
export interface Supply {
  hv: number;
  /* the current of each gun, 1 once warm, and that of all of them */
  gun: Vec3;
  beam: number;
  /* size of the raster, and how much wider the spot is */
  hs: number;
  vs: number;
  defoc: number;
  /* how far its edges melt away, from 0, a sharp frame, to 1, a glow with no edge at all: it moves
     while the beam draws it, and nothing holds the focus */
  melt: number;
  /* light of the raster itself, and of the beam on its way back */
  glow: Vec3;
  back: number;
  /* a step of the hunt that makes the high voltage crack; 0 for none */
  snap: number;
}
export interface Switch {
  /* how strong the flicker is, and whether whole-screen flashes must stay rare */
  k: number;
  safe: boolean;
  /* no two starts are alike */
  seed: number;
}

const sst = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/* a number from 0 to 1 that stays the same for the same n */
export const dice = (n: number, seed: number): number => {
  const v = Math.sin((n + 1) * 127.1 + seed * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/* the hunt goes by steps of this many a second */
const STEPS = 17;

/* t seconds after the switch. The heat goes from 0 to 1 in the time the tube takes to warm up,
   and starts at left when it had not cooled down. */
export function rising(t: number, warm: number, left: number, { k, safe, seed }: Switch): Supply {
  const u = left + t / warm,
    lo = Math.exp(-t / (0.12 * warm + 0.05)),
    gun = [-0.05, 0, 0.07].map((late) => {
      const h = sst(0.28 + late * k, 1 + 1.6 * late * k, u);
      return h * h;
    }) as Vec3,
    /* how unsettled it still is: nothing at all once warm */
    loose = k * sst(0.2, 0.32, u) * (1 - sst(0.8, 1.3, u)),
    n = Math.floor(t * STEPS),
    d = dice(n, seed),
    /* Three flashes a second are the most that is safe for everyone when the whole screen takes
       part. The swing never goes faster than that; what is quicker stays under a tenth. */
    hunt = safe
      ? 0.62 * Math.sin(2 * Math.PI * (2.2 * t + 0.17 * Math.sin(4.4 * t)) + seed) +
        0.16 * (d - 0.5)
      : d < 0.3
        ? -0.9
        : d > 0.78
          ? 1
          : d - 0.55,
    level = Math.max(0.03, 1 + loose * hunt),
    /* the raster shows before the picture does, and goes when blanking works */
    bare = k * sst(0.16, 0.3, u) * (1 - sst(0.5, 0.95, u)) * level,
    /* a tube still warm lights at once, before the deflection has opened */
    early = k * sst(0.25, 0.8, left) * Math.exp(-t / 0.07),
    melt = k > 0 ? 1 - sst(0.03, 0.16, t) : 0,
    size = 1 + 0.1 * lo + 0.05 * (1 - sst(0.28, 1, u)) + 0.03 * loose * hunt;
  return {
    hv: 1 - lo,
    gun: gun.map((v) => v * level) as Vec3,
    beam: gun[1] * level,
    hs: size * (1 - Math.exp(-t / 0.018)),
    /* the frame springs open, a little too far at first */
    vs: size * (1 - Math.exp(-t / 0.05) * Math.cos(t * 24)),
    defoc: 1 + 2.2 * (1 - sst(0.28, 1, u)),
    melt,
    glow: [1.15, 1, 0.8].map((v) => v * (0.06 * bare + 0.2 * early)) as Vec3,
    back: 1.1 * bare * (1 - melt),
    snap: loose > 0.12 && d > 0.88 && t - n / STEPS < 0.03 ? loose : 0,
  };
}

/* The same after it was switched off. Deflection goes first, down before across; the high voltage
   is still there and the cathodes still hot, so all the light that is left falls on a line, then
   on a dot, which lingers. */
export function falling(
  t: number,
  was: { hv: number; beam: number },
  { k, safe, seed }: Switch,
): Supply {
  const beam = t < 4 ? was.beam * (0.92 * Math.exp(-t / 0.16) + 0.3 * Math.exp(-t / 0.7)) : 0,
    /* the last of the charge comes in fits; by then the light is too small to dazzle */
    fit =
      1 +
      1.5 * k * (dice(Math.floor(t * 23), seed) - 0.45) * sst(0.12, 0.25, t) * Math.exp(-t / 1.6),
    flash = (safe ? 0.08 : 0.2) * (1 - Math.exp(-t / 0.02)) * Math.exp(-t / 0.12),
    dot = 0.55 * Math.exp(-t / 0.75) * sst(7, 3, t),
    /* the same current on less and less glass: dim over the whole screen, blinding on a line */
    melt = k > 0 ? sst(-0.03, 0.02, t) : 0,
    /* what has melted looks smaller than it is; not while the picture can still be read */
    late = melt * sst(0.03, 0.1, t),
    glow = k * was.beam * (flash + dot) * fit * (1 - Math.exp(-t / 0.05)) ** 2;
  return {
    hv: was.hv * Math.exp(-t / 0.22),
    gun: [beam, beam, beam],
    beam,
    /* a line right across for an instant, then it runs in from both ends */
    hs: (Math.exp(-((t / 0.16) ** 2)) + 0.022 + 0.05 * Math.exp(-t / 0.2)) * (1 + 0.5 * late),
    vs: (Math.exp(-t / 0.032) + 0.008) * (1 + 0.3 * late),
    defoc: 1 + 1.4 * (1 - Math.exp(-t / 0.2)),
    melt,
    /* the red gun cools first */
    glow: [Math.exp(-t * 0.8), Math.exp(-t * 0.3), 1].map((v) => v * glow) as Vec3,
    back: 0,
    snap: 0,
  };
}
