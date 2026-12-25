// One digit: a 28BYJ-48 stepper turning a drum of seven cams, and a Hall sensor that sees a magnet at digit 0.
// It has no Arduino calls, so the tests can run it on a computer.
//
// Positions are in half-steps. 0 is the middle of the sensor's window, and forward is 0, 1, 2 ... 9, 0.
// The drum only goes forward, so gear backlash is always taken up on the same side.
#pragma once
#include <math.h>
#include <stdint.h>

struct DrumIO {
  virtual void coils(uint8_t mask) = 0;  // bit 0 is IN1
  virtual bool magnet() = 0;
  virtual ~DrumIO() {}
};

enum class DrumState : uint8_t { Unhomed, Homing, Ready, Fault };
enum class DrumFault : uint8_t { None, NoMagnet, SensorStuck, BadWindow, Slipping };

inline const char *faultText(DrumFault f) {
  switch (f) {
    case DrumFault::NoMagnet: return "the sensor never saw the magnet";
    case DrumFault::SensorStuck: return "the sensor saw a magnet all the way round";
    case DrumFault::BadWindow: return "the sensor's signal is too short or too long for one magnet";
    case DrumFault::Slipping: return "zero keeps moving, so the motor is losing steps";
    default: return "none";
  }
}

class Drum {
 public:
  // The usual gearbox is 63.684:1. Some are 64:1, which gives 4096; "measure" finds out.
  static constexpr float NOMINAL_REV = 4075.77f;

  explicit Drum(DrumIO &io) : io_(io) {}

  float rev = NOMINAL_REV;  // half-steps per turn
  float zero = 0;           // half-steps from the middle of the sensor's window to a true 0
  int8_t dir = 1;           // -1 if this motor turns the drum the wrong way
  float speed = 400;

  DrumState state() const { return state_; }
  DrumFault fault() const { return fault_; }
  int digit() const { return digit_; }
  float position() const { return pos_; }
  bool energised() const { return energised_; }
  bool busy() const { return energised_ || wantsMove(); }
  bool arrived() const { return state_ == DrumState::Ready && !busy(); }
  // For reports: how far zero had moved at the last pass, the largest since clearStats, and the last measured turn
  float lastError = 0, maxError = 0, measuredRev = 0, window = 0;
  uint32_t passes = 0;
  void clearStats() { lastError = maxError = measuredRev = 0; passes = 0; }

  void home() {
    state_ = DrumState::Homing;
    fault_ = DrumFault::None;
    seen_ = io_.magnet();
    sawClear_ = !seen_;
    haveRise_ = false;
    differs_ = 0;
    sinceCentre_ = 0;
    slips_ = 0;
    reverse_ = 0;
  }

  // Show a digit, homing first if needed
  void show(int d) {
    digit_ = ((d % 10) + 10) % 10;
    if (state_ == DrumState::Unhomed) home();
    if (state_ == DrumState::Ready) aim();
  }

  // Small move for lining up the bars. Going back overshoots and returns, to take up the backlash.
  void jog(int steps) {
    if (state_ != DrumState::Ready) return;
    target_ += steps;
    if (steps < 0) reverse_ = (int)ceilf(pos_ - target_) + BACKLASH;
    if (reverse_ < 0) reverse_ = 0;
    if (reverse_) { haveRise_ = false; sinceCentre_ = 0; }
  }

  // The digit looks right as it stands now: remember that as its true place
  bool setZeroHere() {
    if (!arrived()) return false;
    float z = pos_ - digit_ * rev / 10;
    z -= rev * roundf(z / rev);
    if (fabsf(z) > rev / 20) return false;  // more than half a digit is a wrong digit, not a trim
    zero = z;
    aim();
    return true;
  }

  void stop() {  // current off, place forgotten
    release();
    state_ = DrumState::Unhomed;
    reverse_ = 0;
  }

  // Call often. mayStart is false while too many other motors are running.
  void tick(uint32_t nowUs, bool mayStart) {
    if (!wantsMove()) {
      if (energised_ && nowUs - last_ >= SETTLE_US) release();
      return;
    }
    if (!energised_) {
      if (!mayStart) return;
      energised_ = true;
      ramp_ = 0;
      io_.coils(PHASES[phase_]);
      last_ = nowUs;
      interval_ = WAKE_US;
      return;
    }
    if (nowUs - last_ < interval_) return;
    last_ = nowUs;
    float v = START_SPEED + ramp_ * RAMP_PER_STEP;
    if (v < speed) ramp_++;
    else v = speed;
    interval_ = (uint32_t)(1e6f / v);

    if (reverse_ > 0) {
      step(-1);
      if (--reverse_ == 0) { seen_ = io_.magnet(); differs_ = 0; ramp_ = 0; }
      return;
    }
    sense();
    if (wantsMove()) {
      step(1);
      if (++sinceCentre_ > 1.3f * rev) {
        if (state_ == DrumState::Homing && !sawClear_) fail(DrumFault::SensorStuck);
        else fail(DrumFault::NoMagnet);
      }
    }
  }

 private:
  static constexpr uint8_t PHASES[8] = {0b0001, 0b0011, 0b0010, 0b0110, 0b0100, 0b1100, 0b1000, 0b1001};
  static constexpr float START_SPEED = 200, RAMP_PER_STEP = 4;
  static constexpr uint32_t WAKE_US = 10000, SETTLE_US = 60000;
  static constexpr int BACKLASH = 60;   // about 5 degrees
  static constexpr int CONFIRM = 3;     // steps that must agree before the sensor's change counts
  static constexpr float NEAR = 28;     // about 2.5 degrees: past the target by less is there already

  DrumIO &io_;
  DrumState state_ = DrumState::Unhomed;
  DrumFault fault_ = DrumFault::None;
  float pos_ = 0, target_ = 0, rise_ = 0, change_ = 0;
  uint32_t last_ = 0, interval_ = 0;
  int digit_ = 0, phase_ = 0, ramp_ = 0, reverse_ = 0, differs_ = 0, slips_ = 0;
  float sinceCentre_ = 0;
  bool energised_ = false, seen_ = false, haveRise_ = false, sawClear_ = false;

  bool wantsMove() const {
    if (state_ == DrumState::Homing) return true;
    return state_ == DrumState::Ready && (reverse_ > 0 || pos_ < target_ - 0.5f);
  }
  void step(int way) {
    phase_ = (phase_ + way * dir + 8) & 7;
    pos_ += way;
    io_.coils(PHASES[phase_]);
  }
  void release() {
    if (energised_) io_.coils(0);
    energised_ = false;
  }
  void fail(DrumFault f) {
    release();
    state_ = DrumState::Fault;
    fault_ = f;
  }
  void aim() {
    target_ = zero + digit_ * rev / 10;
    target_ += rev * ceilf((pos_ - NEAR - target_) / rev);
  }
  // Watch for the magnet's two edges. Its middle is zero, since either edge alone is well over 10 degrees out.
  void sense() {
    bool now = io_.magnet();
    if (now == seen_) { differs_ = 0; return; }
    if (differs_++ == 0) change_ = pos_;
    if (differs_ < CONFIRM) return;
    seen_ = now;
    differs_ = 0;
    if (now) { rise_ = change_; haveRise_ = true; return; }
    sawClear_ = true;
    if (!haveRise_) return;  // it started inside the window
    haveRise_ = false;
    window = change_ - rise_;
    if (window < rev * 3 / 360 || window > rev * 70 / 360) { fail(DrumFault::BadWindow); return; }
    centred((change_ + rise_) / 2);
  }
  void centred(float centre) {
    sinceCentre_ = 0;
    if (state_ == DrumState::Homing) {
      pos_ -= centre;
      state_ = DrumState::Ready;
      aim();
      return;
    }
    float turns = roundf(centre / rev);
    lastError = centre - turns * rev;
    if (fabsf(lastError) > fabsf(maxError)) maxError = lastError;
    if (turns == 1) measuredRev = centre;
    passes++;
    pos_ -= centre;
    slips_ = fabsf(lastError) > rev / 40 ? slips_ + 1 : 0;  // 9 degrees, a quarter of a digit
    if (slips_ >= 3) { fail(DrumFault::Slipping); return; }
    aim();
  }
};
