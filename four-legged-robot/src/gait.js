// The movements shown on the page: joint angles over time. These are the same foot paths that were run in the
// design's physics simulation, played here as an animation with no forces, friction or balance.
import { LEGS, legAngles } from "./kinematics.js?v=0.1.0";

export const TROT = { height: 102, stride: 50, lift: 16, duty: 0.55, period: 0.3, trim: -4, lean: 12 };
const PHASE = { front_left: 0, rear_right: 0, front_right: 0.5, rear_left: 0.5 };   // diagonal pairs step together
const lean = (leg) => (leg.startsWith("front") ? TROT.lean : -TROT.lean);

/** Trot. t in seconds; amount 0…1 fades the steps in and out. */
export function trot(t, amount = 1) {
  const { height, stride, lift, duty, period, trim } = TROT, pose = {};
  for (const leg of LEGS) {
    const u = (((t / period + PHASE[leg]) % 1) + 1) % 1, air = (u - duty) / (1 - duty);
    const y = amount * stride * (u < duty ? u / duty - 0.5 : 0.5 - (1 - Math.cos(air * Math.PI)) / 2) + trim;
    const z = height - amount * lift * (u < duty ? 0 : Math.sin(air * Math.PI));
    const a = legAngles(y, z);
    pose[`${leg}.swing`] = lean(leg); pose[`${leg}.hip`] = a.hip; pose[`${leg}.knee`] = a.knee;
  }
  return pose;
}

/** Sway and dip, using all 12 joints. */
export function dance(t, amount = 1) {
  const pose = {}, sway = 7 * amount * Math.sin(t / 1.8 * 2 * Math.PI);
  for (const leg of LEGS) {
    const rear = leg.startsWith("rear");
    const a = legAngles(TROT.trim, TROT.height - amount * 15 * (1 + Math.sin(t / 0.9 * 2 * Math.PI + (rear ? Math.PI : 0))));
    pose[`${leg}.swing`] = lean(leg) + (PHASE[leg] ? -sway : sway);
    pose[`${leg}.hip`] = a.hip; pose[`${leg}.knee`] = a.knee;
  }
  return pose;
}
