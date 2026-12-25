// Runs the real sketch against simulated hardware: four geared steppers with backlash, cam drums, magnets seen by
// Hall sensors with hysteresis, Wi-Fi and time. The program knows nothing of the drums' true angles; these tests do.
// Run with: sh tests/run.sh   (needs g++)
#include "mock/Arduino.h"
namespace sim {
uint64_t us = 0; double epoch = 0; std::string log, input; std::map<std::string, std::string> nvs; bool wifiUp = false; int ntpAsked = 0;
time_t now(time_t *) { return (time_t)epoch; }
int set(const struct timeval *v) { epoch = v->tv_sec; return 0; }
}
SerialMock Serial;
#include "../firmware/flip_clock/flip_clock.ino"
WiFiMock WiFi;

struct Rig {
  double rev = 4075.7728;   // half-steps a turn
  double angle = 100;       // the drum's true angle in degrees; digit d faces out at 36 d
  double slack = 0, backlash = 3;  // degrees of play in the gears
  double magnetAt = 0, half = 16, hysteresis = 3;
  int wired = 1;            // -1 turns the other way
  bool jammed = false, noSensor = false, stuckOn = false;
  int loseEvery = 0;        // loses one step in this many
  int phase = 0, mask = 0;
  long steps = 0;
  bool seen = false;
  void energise(int m) {
    static const int P[8] = {1, 3, 2, 6, 4, 12, 8, 9};
    mask = m;
    int p = -1;
    for (int i = 0; i < 8; i++) if (P[i] == m) p = i;
    if (p < 0) return;
    int d = ((p - phase + 12) & 7) - 4;
    if (d == -4) return;   // straight opposite: the rotor doesn't move
    phase = p;
    if (!d) return;
    steps += abs(d);
    if (jammed || (loseEvery && steps % loseEvery == 0)) return;
    double a = d * wired * 360.0 / rev;
    double s = slack + a;
    if (s > backlash) { angle += s - backlash; s = backlash; }
    if (s < 0) { angle += s; s = 0; }
    slack = s;
  }
  double off(double at) const { return remainder(angle - at, 360); }
  bool magnet() {
    if (noSensor) return false;
    if (stuckOn) return true;
    seen = fabs(off(magnetAt)) < half + (seen ? hysteresis : 0) / 2;
    return seen;
  }
  bool shows(int d, double within = 2.5) const { return fabs(off(36 * d)) < within; }
};
static Rig rig[4];
static bool pins[40];
void pinMode(int, int) {}
void digitalWrite(int pin, int v) { pins[pin] = v; }
int digitalRead(int pin) {
  for (int n = 0; n < 4; n++) if (SENSOR_PINS[n] == pin) return !rig[n].magnet();
  abort();
}

static int passed = 0, failed = 0, mostMoving = 0;
static void check(const char *name, bool ok) {
  if (ok) { passed++; return; }
  failed++;
  printf("FAIL %s\n", name);
  for (auto &r : rig) printf("  angle %.2f\n", fmod(r.angle + 3600, 360));
  printf("  last output: %s\n", sim::log.substr(sim::log.size() > 400 ? sim::log.size() - 400 : 0).c_str());
}
static void turn() {  // one pass of the loop, 100 us
  loop();
  int moving = 0;
  for (int n = 0; n < 4; n++) {
    int m = 0;
    for (int i = 0; i < 4; i++) m |= pins[COIL_PINS[n][i]] << i;
    // pins change one at a time, so the motor is only looked at once all four are set
    if (m != rig[n].mask) rig[n].energise(m);
    moving += m != 0;
  }
  if (moving > mostMoving) mostMoving = moving;
  sim::us += 100;
  sim::epoch += 1e-4;
  if (WiFi.status() == WL_CONNECTED && sim::ntpAsked && sim::epoch < 1e9) sim::epoch += 1780000000;
}
static void run(double seconds) { for (long i = 0; i < seconds * 1e4; i++) turn(); }
static void type(const char *s) { sim::input += s; sim::input += "\n"; turn(); }
static bool said(const char *s) { return sim::log.find(s) != std::string::npos; }
static bool idle() { for (bool p : pins) if (p) return false; return true; }
static bool shows(const char *four, double within = 2.5) {
  for (int n = 0; n < 4; n++) if (!rig[n].shows(four[n] - '0', within)) return false;
  return true;
}
// Switch off and on again. The drums and the saved settings stay; everything else starts afresh.
static void power(bool forget = false) {
  if (forget) sim::nvs.clear();
  for (auto &p : pins) p = false;
  for (auto &r : rig) r.mask = 0;
  sim::log.clear(); sim::input.clear(); sim::epoch = 0; sim::ntpAsked = 0; mostMoving = 0;
  WiFi = WiFiMock();
  for (int n = 0; n < DIGITS; n++) { drums[n].~Drum(); new (&drums[n]) Drum(io[n]); tries[n] = 0; failedAt[n] = 0; was[n] = DrumState::Unhomed; }
  timeSet = saidNoTime = wifiStarted = wasOnline = cycling = measuring = reportArrival = watching = false;
  chosen = 0; shownMinute = -1;
  setup();
}
static void fresh() { for (auto &r : rig) r = Rig(); sim::wifiUp = false; power(true); }
static void setTime(int y, int mo, int d, int h, int m, int s, int summer = -1) {  // in the clock's zone
  struct tm t = {}; t.tm_year = y - 1900; t.tm_mon = mo - 1; t.tm_mday = d; t.tm_hour = h; t.tm_min = m; t.tm_sec = s; t.tm_isdst = summer;
  sim::epoch = (double)mktime(&t);
}

static void testMode() {
  fresh();
  run(5);
  check("nothing moves until asked", idle() && !rig[0].steps && said("nothing moves until you ask"));
  type("show 7"); run(30);
  check("show homes first, then shows the digit", rig[0].shows(7) && said("Showing 7."));
  check("only the chosen digit moved", !rig[1].steps && !rig[2].steps && !rig[3].steps);
  check("the motor is off once there", idle());
  bool all = true;
  for (int k = 8; k < 28; k++) { type("next"); run(2); all &= rig[0].shows(k % 10); }
  check("next steps through every digit twice", all);
  long before = rig[0].steps;
  type("show 9"); run(3); type("next"); run(3);
  check("9 to 0 is one step onward", rig[0].shows(0) && rig[0].steps - before < 4076 * 0.35);
  for (int a = 0; a < 360; a += 15) {
    fresh(); rig[0].angle = a; type("home"); run(25);
    if (!rig[0].shows(0, 2)) { check("homes from any starting angle", false); return; }
  }
  check("homes from any starting angle", true);

  fresh(); rig[0].wired = -1;
  type("home"); run(25); type("next"); run(2);
  check("a reversed motor goes to 9 first", rig[0].shows(9, 6));
  type("flip"); type("home"); run(25); type("next"); run(2);
  check("flip puts it right", rig[0].shows(1));
  power(); type("show 3"); run(30);
  check("flip is remembered", rig[0].shows(3));

  fresh(); rig[0].magnetAt = 7;   // the sensor or magnet glued a little off
  type("home"); run(25);
  check("an off-centre magnet shifts the digits", !rig[0].shows(0, 5));
  type("jog -79"); run(3); type("zero"); run(1); type("show 6"); run(12);
  check("jog and zero correct it, backlash included", rig[0].shows(6, 1));
  power(); type("show 4"); run(30);
  check("the correction is remembered", rig[0].shows(4, 1));
  type("jog 200"); run(2); type("jog 100"); run(2); type("zero");
  check("a wrong digit can't be saved as zero", said("Not saved"));

  fresh(); rig[0].rev = 4096;     // the other common gearbox
  type("measure"); run(45);
  check("measure finds a 64:1 gearbox", said("Saved.") && fabs(drums[0].rev - 4096) < 4);
  sim::log.clear(); type("cycle 3"); run(90);
  check("cycle passes a good motor", said("The motor kept its place."));
  fresh(); rig[0].loseEvery = 40;
  type("cycle 3"); run(90);
  check("cycle catches lost steps", said("More than 3 degrees") || said("losing steps"));
  type("off"); run(0.1);
  check("off stops everything", idle());
  fresh(); type("home"); run(3); type("off"); run(0.1);
  check("off stops a digit that is homing", idle());

  sim::log.clear();
  for (auto s : {"show 12", "show", "digit 5", "jog", "jog x", "speed 5000", "cycle -3", "time 25:00", "time 12:3x", "banana", "", "SHOW 2"}) type(s);
  run(30);
  check("bad commands move nothing, and case doesn't matter", rig[0].shows(2) && said("Unknown command"));
}

static void faults() {
  fresh(); rig[0].noSensor = true;
  type("home"); run(30);
  check("a dead sensor stops the motor", idle() && said("never saw the magnet"));
  fresh(); rig[0].stuckOn = true;
  type("home"); run(30);
  check("a stuck sensor stops the motor", idle() && said("all the way round"));
  fresh(); rig[0].jammed = true;
  type("home"); run(30);
  check("a jammed drum stops the motor", idle() && drums[0].state() == DrumState::Fault);
  fresh(); type("time 10:00"); type("clock"); run(60);
  rig[3].jammed = true; run(3600);
  long s = rig[3].steps; run(1200);
  check("a jam while running stays off after three more tries", idle() && rig[3].steps == s);
  check("the other digits carry on", rig[2].shows(2) && rig[1].shows(1) && rig[0].shows(1));
  fresh(); rig[0].jammed = true; type("time 10:00"); type("clock"); run(40);
  rig[0].jammed = false; run(100);
  check("a freed digit comes back by itself", rig[0].shows(1));
}

static void clockMode_() {
  fresh();
  type("tz CET-1CEST,M3.5.0,M10.5.0/3"); type("ssid My home net"); type("pass a b c "); type("clock");
  check("a password keeps its spaces", wifiPassword == "a b c " && wifiName == "My home net" && !said("a b c"));
  run(60);
  check("it shows 00:00 until it knows the time", shows("0000") && said("Waiting for the time"));
  sim::wifiUp = true; run(60);
  struct tm t; time_t now = sim::epoch; localtime_r(&now, &t); char want[8]; snprintf(want, sizeof want, "%02d%02d", t.tm_hour, t.tm_min);
  run(5);
  check("it gets the time over Wi-Fi", said("Wi-Fi connected.") && shows(want));
  check("no more than two motors ran at once", mostMoving == 2);

  struct { int y, mo, d, h, m; const char *next; } jumps[] = {
      {2026, 6, 1, 9, 59, "1000"}, {2026, 6, 1, 19, 59, "2000"}, {2026, 6, 1, 23, 59, "0000"}, {2026, 6, 1, 12, 34, "1235"},
      {2026, 3, 29, 1, 59, "0300"}, {2026, 10, 25, 2, 59, "0200"}};
  for (auto &j : jumps) {
    setTime(j.y, j.mo, j.d, j.h, j.m, 25, j.mo == 10 ? 1 : -1);  // in October, the first of the two 02:59s
    run(33);
    char b[8]; snprintf(b, sizeof b, "%02d%02d", j.h, j.m);
    bool a = shows(b);
    run(25);
    if (!a || !shows(j.next)) printf("  at %s, want %s\n", b, j.next);
    check(j.mo == 3 || j.mo == 10 ? "summer time changes by itself" : "the minute turns over", a && shows(j.next));
  }
  sim::wifiUp = false; run(5); setTime(2026, 6, 1, 14, 7, 0); run(200);
  check("it keeps time without Wi-Fi, and keeps asking for it", shows("1410") && WiFi.begins > 3);

  type("12h"); setTime(2026, 6, 1, 0, 30, 0); run(30);
  check("12-hour midnight is 12", shows("1230"));
  setTime(2026, 6, 1, 13, 5, 0); run(30);
  check("12-hour one o'clock is 01", shows("0105"));
  type("show 4"); check("tests are refused while the clock runs", said("Type test first"));

  sim::wifiUp = true; power(); run(70);
  now = sim::epoch; localtime_r(&now, &t);
  snprintf(want, sizeof want, "%02d%02d", (t.tm_hour + 11) % 12 + 1, t.tm_min);
  check("after a power cut it starts by itself", shows(want));

  // Ten hours, with different gearboxes and a motor that slips now and then
  fresh(); rig[3].rev = 4096; rig[2].wired = -1; drums[2].dir = -1; saveDrum(2); rig[3].loseEvery = 500;
  type("time 18:00"); type("clock"); run(55);
  int wrong = 0;
  for (int k = 0; k < 600; k++) {
    now = sim::epoch; localtime_r(&now, &t);
    snprintf(want, sizeof want, "%02d%02d", t.tm_hour, t.tm_min);
    wrong += !shows(want, 4);
    run(60);
  }
  check("ten hours without a wrong minute", wrong == 0);
}

int main(int argc, char **argv) {
  setenv("TZ", "UTC0", 1); tzset();
  const std::string which = argc > 1 ? argv[1] : "";
  if (which.empty() || which == "test") testMode();
  if (which.empty() || which == "faults") faults();
  if (which.empty() || which == "clock") clockMode_();
  printf("firmware %s: %d passed, %d failed\n", which.c_str(), passed, failed);
  return failed ? 1 : 0;
}
