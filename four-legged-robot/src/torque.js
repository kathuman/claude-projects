// Can the servos lift the robot? A hand calculation of steady lifting, with each foot under its hip. Pure and tested.
// SI units: metres, kilograms, newton metres. Angles in degrees. The same formulas as the CAD project's "Check torque".
export const STALL = 0.32;                 // MG92B at 6 V. Sellers quote 0.30 to 0.34
export const MASS = 0.678;                 // the whole robot, calculated
const THIGH = 0.062, SHIN = 0.065, LEAN = 12, OFFSET = 0.004, G = 9.80665, D = Math.PI / 180;

export function torque(bend, feet = 2, load = 0) {
  const b = bend * D, weight = (MASS + load) * G, upright = Math.cos(LEAN * D);
  const reach = Math.sqrt(THIGH ** 2 + SHIN ** 2 + 2 * THIGH * SHIN * Math.cos(b));      // hip to foot
  const lever = THIGH * SHIN * Math.sin(b) / reach;                                      // knee to the line from hip to foot
  const knee = weight / feet * upright * lever;
  const side = weight / feet * (reach * Math.sin(LEAN * D) + OFFSET);
  return {
    knee, side, margin: STALL / Math.max(knee, side),
    spare: Math.max(0, STALL / 2 / (upright * lever) * feet / G - MASS),                 // load that leaves the knees 2×
    hip: Math.atan2(SHIN * Math.sin(b), THIGH + SHIN * Math.cos(b)) / D,                 // keeps the foot under the hip
  };
}
