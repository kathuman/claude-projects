#pragma once
#include "Arduino.h"
struct Adafruit_PWMServoDriver {
  explicit Adafruit_PWMServoDriver(int) {}
  bool begin() { return sim::boardFitted; }
  void setPWMFreq(int) { sim::prescale = 121; }
  uint8_t readPrescale() { return sim::boardFitted ? sim::prescale : 0; }
  uint8_t setPWM(int ch, int, int off) { if (!sim::boardFitted) return 1; if (off == 4096) sim::pulse[ch] = 0; return 0; }
  void writeMicroseconds(int ch, int us) { if (sim::boardFitted) sim::pulse[ch] = us; }
};
