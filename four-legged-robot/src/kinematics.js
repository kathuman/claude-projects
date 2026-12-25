// Leg kinematics, pure and tested. Millimetres and degrees, Z up, head toward -Y (the CAD model's axes).
// Joint data comes from models/robot.json: each joint's origin and axis with every joint at rest.
export const LEGS = ["front_left", "front_right", "rear_left", "rear_right"];
export const KINDS = ["swing", "hip", "knee"];
export const THIGH = 62, SHIN = 65;
const D = Math.PI / 180;

/** Rotates v about the unit axis k by deg (Rodrigues). */
export function rotate(v, k, deg) {
  const c = Math.cos(deg * D), s = Math.sin(deg * D), dot = (v[0] * k[0] + v[1] * k[1] + v[2] * k[2]) * (1 - c);
  return [
    v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * dot,
    v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * dot,
    v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * dot,
  ];
}

export const restPose = (robot) => Object.fromEntries(robot.joints.map((j) => [j.name, j.rest]));
export const clampPose = (robot, pose) =>
  Object.fromEntries(robot.joints.map((j) => [j.name, Math.min(j.max, Math.max(j.min, pose[j.name] ?? j.rest))]));

/** Centre of each rubber foot for a pose { "front_left.swing": deg, … }, with the trunk held still. */
export function feet(robot, pose) {
  const at = new Map(robot.joints.map((j) => [j.name, j]));
  return Object.fromEntries(LEGS.map((leg) => {
    let p = robot.feet[leg];
    for (const kind of [...KINDS].reverse()) {       // knee first: each joint also carries the ones after it
      const j = at.get(`${leg}.${kind}`), o = j.origin;
      const r = rotate([p[0] - o[0], p[1] - o[1], p[2] - o[2]], j.axis, (pose[j.name] ?? j.rest) - j.rest);
      p = [r[0] + o[0], r[1] + o[1], r[2] + o[2]];
    }
    return [leg, p];
  }));
}

/** Hip and knee angles that put the foot `back` mm behind the hip and `down` mm below it, in the leg's own plane. */
export function legAngles(back, down) {
  const cos = (back * back + down * down - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN);
  const knee = Math.acos(Math.max(-1, Math.min(1, cos)));
  const hip = Math.atan2(back, down) + Math.atan2(SHIN * Math.sin(knee), THIGH + SHIN * Math.cos(knee));
  return { hip: hip / D, knee: knee / D };
}
