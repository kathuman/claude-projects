// Flip-segment clock: four cam drums, an ESP32, and the time from the internet.
// It starts in test mode, where nothing moves until you ask. Open the Serial Monitor at 115200 baud, with line endings
// set to "Newline", and type "help".
#include <Arduino.h>
#include <Preferences.h>
#include <WiFi.h>
#include <sys/time.h>
#include <time.h>
#include "config.h"
#include "drum.h"

struct PinIO : DrumIO {
  int n;
  explicit PinIO(int n) : n(n) {}
  void coils(uint8_t mask) override {
    for (int i = 0; i < 4; i++) digitalWrite(COIL_PINS[n][i], (mask >> i) & 1);
  }
  bool magnet() override { return digitalRead(SENSOR_PINS[n]) == SENSOR_ACTIVE; }
};

static PinIO io[DIGITS] = {PinIO(0), PinIO(1), PinIO(2), PinIO(3)};
static Drum drums[DIGITS] = {Drum(io[0]), Drum(io[1]), Drum(io[2]), Drum(io[3])};
static Preferences prefs;

static bool clockMode = false, twelveHour = false, timeSet = false, saidNoTime = false;
static String wifiName, wifiPassword, timeZone;
static int chosen = 0;  // the digit that test commands move
static int tries[DIGITS] = {};
static uint32_t failedAt[DIGITS] = {};
static DrumState was[DIGITS] = {};
static int shownMinute = -1;
static uint32_t wifiAskedAt = 0;
static bool wifiStarted = false, wasOnline = false;

// A test that runs by itself: "cycle" and "measure"
static int cycleLeft = 0;
static bool cycling = false, measuring = false;
static uint32_t cyclePause = 0, arrivedAt = 0;
static bool reportArrival = false, watching = false, watched = false;

static String key(const char *name, int n) { return String(name) + String(n); }

static void saveDrum(int n) {
  prefs.putFloat(key("zero", n).c_str(), drums[n].zero);
  prefs.putFloat(key("rev", n).c_str(), drums[n].rev);
  prefs.putChar(key("dir", n).c_str(), drums[n].dir);
}

static void loadSettings() {
  prefs.begin("flipclock", false);
  clockMode = prefs.getBool("clock", false);
  twelveHour = prefs.getBool("twelve", false);
  wifiName = prefs.getString("ssid", "");
  wifiPassword = prefs.getString("pass", "");
  timeZone = prefs.getString("tz", "");
  float speed = prefs.getFloat("speed", DEFAULT_SPEED);
  for (int n = 0; n < DIGITS; n++) {
    drums[n].zero = prefs.getFloat(key("zero", n).c_str(), 0);
    drums[n].rev = prefs.getFloat(key("rev", n).c_str(), Drum::NOMINAL_REV);
    drums[n].dir = prefs.getChar(key("dir", n).c_str(), 1);
    drums[n].speed = speed;
  }
}

static float degrees_(const Drum &d, float steps) { return steps * 360 / d.rev; }

static bool anyBusy() {
  for (auto &d : drums) if (d.busy()) return true;
  return false;
}

static void applyTimeZone() {
  setenv("TZ", timeZone.length() ? timeZone.c_str() : "UTC0", 1);
  tzset();
  shownMinute = -1;
}

// ---- Clock ----

static void startClock() {
  for (int n = 0; n < DIGITS; n++) {
    tries[n] = 0;
    drums[n].stop();
    drums[n].show(0);
  }
  shownMinute = -1;
  saidNoTime = false;
  if (!wifiName.length()) Serial.println("No Wi-Fi name is set. Use: ssid NAME, then pass PASSWORD, then clock");
  if (!timeZone.length()) Serial.println("No time zone is set, so this shows UTC. Use: tz RULE");
}

static void runWifi() {
  if (!wifiName.length()) return;
  bool online = WiFi.status() == WL_CONNECTED;
  if (online && !wasOnline) {
    Serial.println("Wi-Fi connected.");
    // Asks for the time now, then again about every hour
    configTzTime(timeZone.length() ? timeZone.c_str() : "UTC0", "pool.ntp.org", "time.google.com");
  }
  if (!online && wasOnline) Serial.println("Wi-Fi lost. The clock keeps its own time until it is back.");
  wasOnline = online;
  // Joining can hold up the loop, so never do it while a motor turns
  if (online || anyBusy() || (wifiStarted && millis() - wifiAskedAt < 30000)) return;
  if (!wifiStarted) WiFi.mode(WIFI_STA);
  else WiFi.disconnect();
  wifiStarted = true;
  wifiAskedAt = millis();
  WiFi.begin(wifiName.c_str(), wifiPassword.c_str());
}

static void runClock() {
  runWifi();
  // A stuck digit gets three more tries, a minute apart, then stays off so the motor doesn't overheat
  for (int n = 0; n < DIGITS; n++) {
    if (tries[n] && drums[n].arrived() && millis() - failedAt[n] > 3600000) tries[n] = 0;  // an hour without trouble
    if (drums[n].state() == DrumState::Fault && tries[n] < 3 && millis() - failedAt[n] > 60000) {
      tries[n]++;
      Serial.printf("Trying %s again (%d of 3).\n", DIGIT_NAMES[n], tries[n]);
      drums[n].home();
    }
  }
  time_t now = time(nullptr);
  if (now < 1735689600) {  // before 2025: not set yet
    if (!saidNoTime) Serial.println("Waiting for the time. The clock shows 00:00 until then.");
    saidNoTime = true;
    return;
  }
  if (!timeSet) Serial.println("The time is set.");
  timeSet = true;
  struct tm t;
  localtime_r(&now, &t);
  int minute = t.tm_hour * 60 + t.tm_min;
  if (minute == shownMinute) return;
  shownMinute = minute;
  int hour = twelveHour ? (t.tm_hour + 11) % 12 + 1 : t.tm_hour;
  int want[DIGITS] = {hour / 10, hour % 10, t.tm_min / 10, t.tm_min % 10};
  for (int n = 0; n < DIGITS; n++) drums[n].show(want[n]);
}

// ---- Test mode ----

static void startCycle(int turns, uint32_t pauseMs, bool measure) {
  Drum &d = drums[chosen];
  d.clearStats();
  if (d.state() == DrumState::Fault) d.stop();
  d.show(d.digit());
  // "measure" needs whole turns from the magnet to the magnet, so it runs one more
  cycleLeft = (turns + (measure ? 1 : 0)) * 10;
  cyclePause = pauseMs;
  cycling = true;
  measuring = measure;
  arrivedAt = 0;
}

static void runTest() {
  Drum &d = drums[chosen];
  if (watching) {
    bool m = io[chosen].magnet();
    if (m != watched) Serial.println(m ? "sensor: magnet" : "sensor: clear");
    watched = m;
  }
  if (d.state() == DrumState::Fault) { cycling = reportArrival = false; return; }
  if (!d.arrived()) { arrivedAt = 0; return; }
  if (reportArrival && !cycling) {
    Serial.printf("Showing %d.\n", d.digit());
    reportArrival = false;
  }
  if (!cycling) return;
  if (!arrivedAt) arrivedAt = millis() | 1;
  if (millis() - arrivedAt < cyclePause) return;
  arrivedAt = 0;
  if (cycleLeft > 0) {
    cycleLeft--;
    d.show(d.digit() + 1);
    return;
  }
  cycling = false;
  if (measuring) {
    if (d.measuredRev < 3900 || d.measuredRev > 4300) {
      Serial.printf("One turn measured %.0f half-steps, which can't be right. Nothing was changed.\n", d.measuredRev);
      return;
    }
    d.rev = d.measuredRev;
    saveDrum(chosen);
    d.show(d.digit());
    Serial.printf("One turn is %.1f half-steps. Saved.\n", d.rev);
    return;
  }
  Serial.printf("Done: %lu passes of zero, which moved by up to %.1f degrees.\n", (unsigned long)d.passes,
                fabsf(degrees_(d, d.maxError)));
  Serial.println(fabsf(degrees_(d, d.maxError)) < 3 ? "The motor kept its place." :
                 "More than 3 degrees. Run measure, then cycle again. If it stays, look for a bar or lever that binds.");
}

static void printStatus() {
  Serial.printf("Mode: %s\n", clockMode ? "clock" : "test");
  for (int n = 0; n < DIGITS; n++) {
    Drum &d = drums[n];
    const char *s[] = {"not homed", "finding zero", "ready", "stopped"};
    Serial.printf("%s%d %-12s %-12s digit %d  sensor %-6s zero %+.0f  turn %.1f  direction %+d\n",
                  !clockMode && n == chosen ? "*" : " ", n + 1, DIGIT_NAMES[n], s[(int)d.state()], d.digit(),
                  io[n].magnet() ? "magnet" : "clear", d.zero, d.rev, d.dir);
    if (d.state() == DrumState::Fault) Serial.printf("   Stopped because %s.\n", faultText(d.fault()));
  }
  Serial.printf("Speed: %.0f half-steps per second\n", drums[0].speed);
  Serial.printf("Wi-Fi: %s, %s\n", wifiName.length() ? wifiName.c_str() : "not set",
                WiFi.status() == WL_CONNECTED ? "connected" : "not connected");
  time_t now = time(nullptr);
  if (now < 1735689600) { Serial.println("Time: not set"); return; }
  struct tm t;
  localtime_r(&now, &t);
  Serial.printf("Time: %02d:%02d:%02d, zone %s, %s\n", t.tm_hour, t.tm_min, t.tm_sec,
                timeZone.length() ? timeZone.c_str() : "UTC (not set)", twelveHour ? "12-hour" : "24-hour");
}

static void printHelp() {
  Serial.println(
      "Test one digit (nothing moves until you ask):\n"
      "  digit N     choose 1 hours tens, 2 hours ones, 3 minutes tens, 4 minutes ones\n"
      "  sensor      report the magnet as you turn the drum by hand; again to stop\n"
      "  home        find zero, then show 0\n"
      "  show N      show 0 to 9\n"
      "  next        show the next digit\n"
      "  flip        reverse the motor, if next goes from 0 to 9\n"
      "  jog N       nudge by N half-steps, such as 10 or -10, to line up the bars\n"
      "  zero        save the place you jogged to\n"
      "  measure     measure one full turn and save it\n"
      "  cycle N     run N full turns with a pause at each digit, and report lost steps\n"
      "  speed N     half-steps per second, 50 to 900 (all digits)\n"
      "  off         stop, with all motors unpowered\n"
      "Set up the clock:\n"
      "  ssid NAME / pass PASSWORD / tz RULE    Wi-Fi and time zone, all remembered\n"
      "  24h / 12h\n"
      "  time HH:MM  set the time by hand, until the next power cut\n"
      "  clock       run as a clock, now and after every power-up\n"
      "  test        go back to test mode\n"
      "  status / help");
}

static void allOff() {
  for (auto &d : drums) d.stop();
  cycling = watching = reportArrival = false;
}

static bool wholeNumber(const String &s, long &out) {
  char *end;
  out = strtol(s.c_str(), &end, 10);
  return s.length() > 0 && *end == 0;
}

static void command(String line) {
  // Keep spaces at the end of a password, but not the carriage return some monitors add
  while (line.length() && line[line.length() - 1] == '\r') line.remove(line.length() - 1);
  int space = line.indexOf(' ');
  String word = space < 0 ? line : line.substring(0, space);
  String rest = space < 0 ? String("") : line.substring(space + 1);
  word.toLowerCase();
  if (!word.length()) return;
  Drum &d = drums[chosen];
  long n = 0;
  bool number = wholeNumber(rest, n);

  if (word == "help") return printHelp();
  if (word == "status") return printStatus();
  if (word == "ssid" || word == "pass") {
    if (word == "ssid") { wifiName = rest; prefs.putString("ssid", rest); }
    else { wifiPassword = rest; prefs.putString("pass", rest); }
    wifiStarted = wasOnline = false;
    WiFi.disconnect();
    Serial.println(word == "ssid" ? "Wi-Fi name saved." : "Wi-Fi password saved.");
    return;
  }
  if (word == "tz") {
    timeZone = rest;
    prefs.putString("tz", rest);
    applyTimeZone();
    wasOnline = false;  // so the internet time is asked for again with the new zone
    Serial.println("Time zone saved. Check the time with status.");
    return;
  }
  if (word == "12h" || word == "24h") {
    twelveHour = word == "12h";
    prefs.putBool("twelve", twelveHour);
    shownMinute = -1;
    Serial.println("Saved.");
    return;
  }
  if (word == "time") {
    int h, m;
    char extra;
    if (sscanf(rest.c_str(), "%d:%d%c", &h, &m, &extra) != 2 || h < 0 || h > 23 || m < 0 || m > 59) {
      Serial.println("Use 24-hour time, such as: time 14:05");
      return;
    }
    time_t now = time(nullptr);
    struct tm t;
    localtime_r(&now, &t);
    if (now < 1735689600) { t.tm_year = 126; t.tm_mon = 0; t.tm_mday = 1; }
    t.tm_hour = h; t.tm_min = m; t.tm_sec = 0; t.tm_isdst = -1;
    struct timeval v = {mktime(&t), 0};
    settimeofday(&v, nullptr);
    shownMinute = -1;
    Serial.println("Time set.");
    return;
  }
  if (word == "speed") {
    if (!number || n < MIN_SPEED || n > MAX_SPEED) { Serial.println("Use 50 to 900, such as: speed 400"); return; }
    for (auto &x : drums) x.speed = n;
    prefs.putFloat("speed", n);
    Serial.println("Speed saved.");
    return;
  }
  if (word == "clock") {
    allOff();
    clockMode = true;
    prefs.putBool("clock", true);
    Serial.println("Clock mode. All four digits are finding zero.");
    startClock();
    return;
  }
  if (word == "test" || word == "off") {
    allOff();
    clockMode = false;
    prefs.putBool("clock", false);
    Serial.println("Test mode. All motors are off.");
    return;
  }

  const char *tests[] = {"digit", "sensor", "home", "show", "next", "flip", "jog", "zero", "measure", "cycle"};
  bool known = false;
  for (auto t : tests) known |= word == t;
  if (!known) { Serial.println("Unknown command. Type help."); return; }
  if (clockMode) { Serial.println("The clock is running. Type test first."); return; }
  cycling = false;

  if (word == "digit") {
    if (!number || n < 1 || n > DIGITS) { Serial.println("Use 1 to 4, such as: digit 1"); return; }
    allOff();
    chosen = n - 1;
    Serial.printf("Testing digit %ld, %s.\n", n, DIGIT_NAMES[chosen]);
  } else if (word == "sensor") {
    watching = !watching;
    watched = io[chosen].magnet();
    Serial.println(!watching ? "Stopped watching the sensor." : watched ? "sensor: magnet" : "sensor: clear");
  } else if (word == "home") {
    d.stop();
    d.show(0);
    reportArrival = true;
  } else if (word == "show" || word == "next") {
    if (word == "show" && (!number || n < 0 || n > 9)) { Serial.println("Use 0 to 9, such as: show 5"); return; }
    if (d.state() == DrumState::Fault) d.stop();
    d.show(word == "next" ? d.digit() + 1 : n);
    reportArrival = true;
  } else if (word == "flip") {
    d.stop();
    d.dir = -d.dir;
    saveDrum(chosen);
    Serial.println("Motor reversed and saved. Type home.");
  } else if (word == "jog") {
    if (!number || n < -200 || n > 200 || n == 0) { Serial.println("Use -200 to 200, such as: jog 10"); return; }
    if (!d.arrived()) { Serial.println("Type home first, and wait for it to stop."); return; }
    d.jog(n);
  } else if (word == "zero") {
    if (!d.setZeroHere()) { Serial.println("Not saved. Home it, then jog it by less than half a digit."); return; }
    saveDrum(chosen);
    Serial.printf("Saved: zero is %.1f degrees from the middle of the sensor.\n", degrees_(d, d.zero));
  } else if (word == "measure") {
    startCycle(1, 0, true);
    Serial.println("Measuring one turn.");
  } else if (word == "cycle") {
    if (rest.length() && (!number || n < 1 || n > 1000)) { Serial.println("Use 1 to 1000, such as: cycle 5"); return; }
    startCycle(number ? n : 1, 700, false);
    Serial.println("Cycling. Type off to stop.");
  }
}

static void readSerial() {
  static String line;
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') { String done = line; line = ""; command(done); }
    else if (line.length() < 120) line += c;
  }
}

void setup() {
  for (int n = 0; n < DIGITS; n++) {
    for (int i = 0; i < 4; i++) { pinMode(COIL_PINS[n][i], OUTPUT); digitalWrite(COIL_PINS[n][i], LOW); }
    pinMode(SENSOR_PINS[n], INPUT);
  }
  Serial.begin(115200);
  WiFi.persistent(false);
  loadSettings();
  applyTimeZone();
  Serial.println("\nFlip-segment clock.");
  if (clockMode) startClock();
  else Serial.println("Test mode: nothing moves until you ask. Type help.");
}

void loop() {
  readSerial();
  int moving = 0;
  for (auto &d : drums) moving += d.energised();
  for (auto &d : drums) {
    bool before = d.energised();
    d.tick(micros(), moving < MAX_MOVING);
    if (!before && d.energised()) moving++;
  }
  for (int n = 0; n < DIGITS; n++) {
    DrumState s = drums[n].state();
    if (s == DrumState::Fault && was[n] != s) {
      failedAt[n] = millis();
      Serial.printf("Stopped %s: %s.\n", DIGIT_NAMES[n], faultText(drums[n].fault()));
    }
    was[n] = s;
  }
  if (clockMode) runClock();
  else runTest();
}
