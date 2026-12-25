// The robot's movement: leg geometry, joint limits, walking and dancing. Plain C++ with no Arduino in it, so
// tests/firmware.test.js runs this very file on a computer.
// Millimetres and degrees. Legs in channel order: front left, front right, rear left, rear right; joints: swing, hip, knee.
#pragma once
#include <math.h>

namespace gait {

constexpr int LEGS = 4, KINDS = 3, JOINTS = LEGS * KINDS;
constexpr float THIGH = 62, SHIN = 65, RAD = 57.29577951f, PI_F = 3.14159265f;

// The trot. These values were tuned in the design's physics simulation; see README.md.
constexpr float HEIGHT = 105, STRIDE = 44, LIFT = 16, DUTY = 0.55f, PERIOD = 0.3f, TRIM = 0, LEAN = 12;
constexpr float MAX_TURN = 0.6f;         // turning harder than this made the simulated robot rock and strain its servos
constexpr float RAMP = 0.2f;             // seconds that steps take to grow and fade
constexpr float SERVO_SPEED = 450;       // deg/s, the most that a target may move
constexpr float DIP = 13, SWAY = 7;      // the dance

inline bool isRear(int leg) { return leg >= 2; }
inline bool isLeft(int leg) { return leg % 2 == 0; }
inline float clampf(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }

// The pose that a 1500 us pulse gives: the one the legs are assembled in.
inline float restDeg(int j) { return j % 3 == 0 ? (isRear(j / 3) ? -12.f : 12.f) : j % 3 == 1 ? 37.5f : 73.f; }
inline float minDeg(int j) { return j % 3 == 0 ? (isRear(j / 3) ? -32.f : -20.f) : j % 3 == 1 ? -10.f : 20.f; }
inline float maxDeg(int j) { return j % 3 == 0 ? (isRear(j / 3) ? 20.f : 32.f) : j % 3 == 1 ? 55.f : 115.f; }

/** Hip and knee angles that put the foot `back` behind the hip and `down` below it, in the leg's own plane. */
inline void legAngles(float back, float down, float &hip, float &knee) {
  float c = (back * back + down * down - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN);
  float k = acosf(clampf(c, -1, 1));
  hip = (atan2f(back, down) + atan2f(SHIN * sinf(k), THIGH + SHIN * cosf(k))) * RAD;
  knee = k * RAD;
}

struct Calibration {
  // Sign and trim of each servo. The default signs assume a servo that turns counterclockwise, seen from its shaft,
  // as the pulse gets longer. Right legs mirror left ones. Check them on your robot with "test".
  int dir[JOINTS] = {1, 1, 1, -1, -1, -1, 1, 1, 1, -1, -1, -1};
  int trimUs[JOINTS] = {0};
  float usPerDeg = 11.1f;
};

inline int pulseUs(const Calibration &c, int j, float deg) {
  float us = 1500 + c.trimUs[j] + c.dir[j] * (clampf(deg, minDeg(j), maxDeg(j)) - restDeg(j)) * c.usPerDeg;
  return (int)lroundf(clampf(us, 800, 2200));
}

class Walker {
 public:
  float deg[JOINTS];                     // targets for the servos, always inside the joint limits
  Walker() { reset(); }

  void reset() {
    phase = left = right = steps = dancing = danceTime = 0; goLeft = goRight = 0; wantDance = false;
    for (int j = 0; j < JOINTS; j++) deg[j] = restDeg(j);
  }
  /** speed: -1 back ... 1 forward. turn: -1 left ... 1 right. */
  void drive(float speed, float turn) {
    if (!(speed == speed) || !(turn == turn)) speed = turn = 0;      // not a number
    speed = clampf(speed, -1, 1); turn = clampf(turn, -1, 1) * MAX_TURN;
    goLeft = clampf(speed + turn, -1, 1); goRight = clampf(speed - turn, -1, 1);
    if (moving()) wantDance = false;
  }
  void dance(bool on) { if (on) goLeft = goRight = 0; wantDance = on; }
  void stop() { goLeft = goRight = 0; wantDance = false; }
  bool moving() const { return goLeft != 0 || goRight != 0; }
  bool forward() const { return goLeft + goRight > 0; }
  bool settled() const { return steps < 0.02f && dancing < 0.02f; }

  /** Moves the targets on by dt seconds. */
  void update(float dt) {
    dt = clampf(dt, 0, 0.05f);
    const float a = 1 - expf(-dt / (RAMP / 2));
    // a dance waits until the steps have faded, and steps wait for the dance
    const bool walk = moving() && dancing < 0.05f, jig = wantDance && steps < 0.05f;
    steps += ((walk ? 1.f : 0.f) - steps) * a;
    left += ((walk ? goLeft : 0.f) - left) * a;
    right += ((walk ? goRight : 0.f) - right) * a;
    dancing += ((jig ? 1.f : 0.f) - dancing) * a;
    if (steps > 0.05f) phase = fmodf(phase + dt / PERIOD, 1);
    danceTime = dancing > 0.01f ? fmodf(danceTime + dt, 1.8f) : 0;

    for (int leg = 0; leg < LEGS; leg++) {
      const bool second = leg == 1 || leg == 2;                      // diagonal pairs step together
      const float u = fmodf(phase + (second ? 0.5f : 0), 1), air = (u - DUTY) / (1 - DUTY);
      const float reach = u < DUTY ? u / DUTY - 0.5f : 0.5f - (1 - cosf(air * PI_F)) / 2;
      const float raise = u < DUTY ? 0 : sinf(air * PI_F);
      const float beat = danceTime / 0.9f * 2 * PI_F;
      const float back = TRIM + STRIDE * (isLeft(leg) ? left : right) * reach;
      const float down = HEIGHT - LIFT * steps * raise - DIP * dancing * (1 + sinf(beat + (isRear(leg) ? PI_F : 0)));
      float want[KINDS];
      want[0] = (isRear(leg) ? -LEAN : LEAN) + (second ? -1 : 1) * SWAY * dancing * sinf(beat / 2);
      legAngles(back, down, want[1], want[2]);
      for (int k = 0; k < KINDS; k++) {
        const int j = leg * KINDS + k;
        const float step = SERVO_SPEED * dt;
        deg[j] += clampf(clampf(want[k], minDeg(j), maxDeg(j)) - deg[j], -step, step);
      }
    }
  }

 private:
  float phase, left, right, steps, dancing, danceTime, goLeft, goRight;
  bool wantDance;
};

}  // namespace gait
