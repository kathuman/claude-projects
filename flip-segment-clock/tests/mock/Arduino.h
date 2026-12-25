// Just enough of the ESP32's Arduino to run the sketch on a computer, with simulated time, motors and sensors.
#pragma once
#include <ctype.h>
#include <math.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>
#include <map>
#include <string>
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
namespace sim {
extern uint64_t us;
extern double epoch;  // the ESP32's own clock, in seconds
extern std::string log, input;
extern std::map<std::string, std::string> nvs;
extern bool wifiUp;
extern int ntpAsked;
time_t now(time_t *);
int set(const struct timeval *v);
}
#define time(x) sim::now(x)
#define settimeofday(v, z) sim::set(v)
struct String : std::string {
  String(const char *s = "") : std::string(s) {}
  String(const std::string &s) : std::string(s) {}
  explicit String(int n) : std::string(std::to_string(n)) {}
  void remove(size_t i) { erase(i); }
  int indexOf(char c) const { size_t p = find(c); return p == npos ? -1 : (int)p; }
  String substring(size_t a, size_t b = npos) const { return String(substr(a, b == npos ? npos : b - a)); }
  void toLowerCase() { for (auto &c : *this) c = tolower(c); }
};
inline String operator+(const String &a, const String &b) { return String((const std::string &)a + (const std::string &)b); }
struct SerialMock {
  void begin(int) {}
  int available() { return (int)sim::input.size(); }
  int read() { char c = sim::input[0]; sim::input.erase(0, 1); return c; }
  void println(const char *s) { sim::log += s; sim::log += "\n"; }
  __attribute__((format(printf, 2, 3))) void printf(const char *f, ...) {
    char b[400]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); sim::log += b;
  }
};
extern SerialMock Serial;
inline unsigned long millis() { return (uint32_t)(sim::us / 1000); }
inline unsigned long micros() { return (uint32_t)sim::us; }
void pinMode(int pin, int mode);
void digitalWrite(int pin, int v);
int digitalRead(int pin);
inline void configTzTime(const char *tz, const char *, const char *) { setenv("TZ", tz, 1); tzset(); sim::ntpAsked++; }
