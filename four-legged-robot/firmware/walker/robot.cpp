// The robot's program on the ESP32: servos, sensor, calibration, USB commands and Wi-Fi remote. See walker.ino.
#include <Arduino.h>
#include <Adafruit_PWMServoDriver.h>
#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>
#include <Wire.h>
#include "config.h"
#include "gait.h"
#include "remote_page.h"

enum Kind : uint8_t { LIMP, STAND, STOP, DRIVE, DANCE, TEST, DIR, FLIP, TRIM_US, SCALE, SAVE };
struct Request { Kind kind; float a, b; unsigned long ms; };
enum Mode : uint8_t { OFF, STANDING_UP, READY, TESTING };
struct Status { Mode mode; float cm; bool sensorOk, blocked, boardOk, calibrated; };

Adafruit_PWMServoDriver board(0x40);
WebServer server(80);
QueueHandle_t requests;
gait::Calibration cal;                   // changed only by the control task once it runs
volatile bool calibrated = false;
Status status = {OFF, 0, false, false, false, false};
portMUX_TYPE statusLock = portMUX_INITIALIZER_UNLOCKED, echoLock = portMUX_INITIALIZER_UNLOCKED;

const char *LEG_NAMES[] = {"front left", "front right", "rear left", "rear right"};
const char *KIND_NAMES[] = {"swing", "hip", "knee"};

// ---------- messages, for the USB port and the phone's Setup box ----------
char heard[1600] = "";
size_t heardLength = 0;
portMUX_TYPE heardLock = portMUX_INITIALIZER_UNLOCKED;
void tell(const char *format, ...) __attribute__((format(printf, 1, 2)));
void tell(const char *format, ...) {
  char text[900];
  va_list args;
  va_start(args, format);
  vsnprintf(text, sizeof text, format, args);
  va_end(args);
  Serial.print(text);
  const size_t n = strlen(text);
  portENTER_CRITICAL(&heardLock);
  if (heardLength + n >= sizeof heard) heardLength = 0;               // nobody is reading: keep the newest
  memcpy(heard + heardLength, text, n + 1);
  heardLength += n;
  portEXIT_CRITICAL(&heardLock);
}
String takeMessages() {
  static char copy[sizeof heard];
  portENTER_CRITICAL(&heardLock);
  memcpy(copy, heard, heardLength + 1);
  heardLength = 0; heard[0] = 0;
  portEXIT_CRITICAL(&heardLock);
  return String(copy);
}

// ---------- distance sensor: the echo is timed by an interrupt, so nothing waits for it ----------
volatile uint32_t echoRise = 0, echoWidth = 0;
volatile bool echoSeen = false, echoDone = false;
void IRAM_ATTR onEcho() {
  const uint32_t now = micros();
  portENTER_CRITICAL_ISR(&echoLock);
  if (digitalRead(PIN_ECHO)) { echoRise = now; echoSeen = true; }
  else if (echoSeen) { echoWidth = now - echoRise; echoDone = true; }
  portEXIT_CRITICAL_ISR(&echoLock);
}

struct Eyes {
  float cm = 0;
  bool ok = false, blocked = false;
  int misses = 0;
  /** Call every 60 ms or more: reads the last ping, then sends the next. */
  void ping() {
    portENTER_CRITICAL(&echoLock);
    const bool done = echoDone; const uint32_t width = echoWidth;
    echoSeen = false; echoDone = false;
    portEXIT_CRITICAL(&echoLock);
    if (done) { misses = 0; ok = true; cm = width / 58.0f; }          // nothing in range gives a very long echo
    else if (++misses >= 8) ok = false;                               // no echo pulse at all: unplugged or broken
    if (done) blocked = cm < (blocked ? CLEAR_CM : STOP_CM);
    digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10); digitalWrite(PIN_TRIG, LOW);
  }
};

// ---------- control task: the only code that touches the servos ----------
bool allOff() {
  bool ok = true;
  for (int ch = 0; ch < 16; ch++) ok &= board.setPWM(ch, 0, 4096) == 0;   // 4096 = no pulse at all
  return ok;
}

bool startBoard() {
  if (!board.begin()) return false;
  board.setPWMFreq(SERVO_HZ);
  return allOff();
}

void saveCalibration() {
  Preferences p;
  bool ok = p.begin("walker", false);
  ok = ok && p.putBytes("dir", cal.dir, sizeof cal.dir) && p.putBytes("trim", cal.trimUs, sizeof cal.trimUs) &&
       p.putFloat("scale", cal.usPerDeg) && p.putBool("done", true);
  p.end();
  calibrated = ok;
  tell("%s\n", ok ? "Saved. Walking is unlocked." : "Could NOT save the calibration.");
}

void loadCalibration() {
  Preferences p;
  if (!p.begin("walker", true)) return;
  if (p.getBool("done", false) && p.getBytesLength("dir") == sizeof cal.dir && p.getBytesLength("trim") == sizeof cal.trimUs) {
    p.getBytes("dir", cal.dir, sizeof cal.dir);
    p.getBytes("trim", cal.trimUs, sizeof cal.trimUs);
    cal.usPerDeg = p.getFloat("scale", cal.usPerDeg);
    calibrated = true;
  }
  p.end();
}

void control(void *) {
  gait::Walker walker;
  Eyes eyes;
  Mode mode = OFF;
  bool boardOk = startBoard(), driving = false, dancing = false, saidBlocked = false;
  int legsOn = 0, testJoint = 0;
  float testDeg = 0, speed = 0, turn = 0;
  unsigned long since = 0, moveUntil = 0, lastPing = 0, lastLook = 0;
  const uint8_t prescale = boardOk ? board.readPrescale() : 0;
  if (!boardOk) tell("The servo board doesn't answer. Check SDA, SCL, VCC and GND, then restart.\n");
  TickType_t wake = xTaskGetTickCount();

  for (;;) {
    vTaskDelayUntil(&wake, pdMS_TO_TICKS(1000 / SERVO_HZ));
    const unsigned long now = millis();
    if (now - lastPing >= 60) { lastPing = now; eyes.ping(); }
    if (boardOk && now - lastLook >= 500) {
      // a loose wire or a dip in the supply resets the servo board, which then sends no pulses
      lastLook = now;
      if (board.readPrescale() != prescale) {
        tell("The servo board dropped out, so everything is off. Check its wires and the battery, then restart.\n");
        allOff(); mode = OFF; driving = dancing = boardOk = false;
      }
    }

    Request r;
    while (xQueueReceive(requests, &r, 0) == pdTRUE) {
      const int j = (int)r.a;
      if (r.kind >= DIR && mode != OFF) { tell("Not changed. Send limp first, or wait for the test to end.\n"); continue; }
      switch (r.kind) {
        case LIMP: allOff(); walker.reset(); mode = OFF; driving = false; break;
        case STAND:
          if (!boardOk) tell("No servo board, so it can't stand.\n");
          else if (mode == OFF || mode == TESTING) { allOff(); walker.reset(); mode = STANDING_UP; legsOn = 0; since = now; driving = false; }
          break;
        case STOP: walker.stop(); driving = dancing = false; break;
        case DRIVE:
          if (mode != READY) tell("Stand up first.\n");
          else if (!calibrated) tell("Calibrate first: see the build guide.\n");
          else { speed = r.a; turn = r.b; driving = true; dancing = false; moveUntil = now + r.ms; }
          break;
        case DANCE:
          if (mode != READY || !calibrated) tell("Calibrate and stand up first.\n");
          else { driving = false; dancing = true; walker.dance(true); moveUntil = now + DANCE_MS; }
          break;
        case TEST:                                                    // one servo at a time, all the others off
          if (!boardOk) break;
          allOff(); walker.reset(); driving = false; mode = TESTING; testJoint = j; testDeg = r.b; since = now;
          break;
        case DIR: cal.dir[j] = -cal.dir[j]; calibrated = false; break;
        case FLIP: for (int &d : cal.dir) d = -d; calibrated = false; break;
        case TRIM_US: cal.trimUs[j] = (int)r.b; calibrated = false; break;
        case SCALE: cal.usPerDeg = r.a; calibrated = false; break;
        case SAVE: saveCalibration(); break;
      }
      if (!calibrated) { walker.stop(); driving = false; }
    }

    if (mode == STANDING_UP) {
      // one leg at a time, so that twelve servos don't start at once
      if (legsOn < gait::LEGS && now - since >= 400UL * legsOn) legsOn++;
      for (int i = 0; i < legsOn * gait::KINDS; i++) board.writeMicroseconds(i, gait::pulseUs(cal, i, walker.deg[i]));
      if (now - since > 2200) mode = READY;
    } else if (mode == READY) {
      if ((driving || dancing) && (long)(now - moveUntil) >= 0) { driving = dancing = false; walker.stop(); }
      if (driving) {
        // Forward needs a working sensor and a clear way. Backing off and turning on the spot don't.
        const bool halt = speed > 0 && (!eyes.ok || eyes.blocked);
        walker.drive(halt ? 0 : speed, halt ? 0 : turn);
        if (halt && !saidBlocked) tell("%s\n", eyes.ok ? "Something is in the way." : "The distance sensor doesn't answer, so it won't walk forward.");
        saidBlocked = halt;
      }
      walker.update(1.0f / SERVO_HZ);
      for (int i = 0; i < gait::JOINTS; i++) board.writeMicroseconds(i, gait::pulseUs(cal, i, walker.deg[i]));
    } else if (mode == TESTING) {
      const float t = (now - since) / 1000.0f;                        // 1 s in the middle, 2 s there, 1 s back, off
      const float k = t < 1 ? 0 : t < 1.5f ? (t - 1) * 2 : t < 3.5f ? 1 : t < 4 ? (4 - t) * 2 : 0;
      board.writeMicroseconds(testJoint, gait::pulseUs(cal, testJoint, gait::restDeg(testJoint) + k * testDeg));
      if (t > 5) { allOff(); mode = OFF; }
    }

    portENTER_CRITICAL(&statusLock);
    status = {mode, eyes.cm, eyes.ok, eyes.blocked, boardOk, calibrated};
    portEXIT_CRITICAL(&statusLock);
  }
}

Status readStatus() {
  portENTER_CRITICAL(&statusLock);
  const Status s = status;
  portEXIT_CRITICAL(&statusLock);
  return s;
}

String describe() {
  const Status s = readStatus();
  if (!s.boardOk) return "The servo board doesn't answer";
  String t = s.mode == OFF ? "Limp" : s.mode == STANDING_UP ? "Standing up" : s.mode == TESTING ? "Testing a servo" : "Standing by";
  if (!s.calibrated) t += ". Not calibrated yet";
  if (!s.sensorOk) t += ". No distance sensor, so it won't walk forward";
  else if (s.blocked) t += ". Something is " + String(s.cm, 0) + " cm ahead";
  return t;
}

void ask(Kind kind, float a = 0, float b = 0, unsigned long ms = 0) {
  const Request r = {kind, a, b, ms};
  if (kind == LIMP || kind == STOP) xQueueReset(requests);            // nothing asked for earlier may run after a stop
  if (xQueueSend(requests, &r, 0) != pdTRUE) tell("Too busy. Send that again.\n");
}

// ---------- Wi-Fi remote ----------
void command(const char *line);
void startRemote() {
  if (strlen(WIFI_PASSWORD) < 8) { tell("Wi-Fi is off. Set a password of 8 or more characters in config.h to use the phone remote.\n"); return; }
  WiFi.mode(WIFI_AP);
  if (!WiFi.softAP(WIFI_NAME, WIFI_PASSWORD, 1, 0, 1)) { tell("Wi-Fi didn't start.\n"); return; }   // one phone at a time
  server.on("/", HTTP_GET, [] { server.send_P(200, "text/html", REMOTE_PAGE); });
  server.on("/status", HTTP_POST, [] { server.send(200, "text/plain", describe()); });
  server.on("/drive", HTTP_POST, [] {
    float s = 0, t = 0;
    if (sscanf(server.arg("d").c_str(), "%f,%f", &s, &t) != 2) { server.send(400, "text/plain", "Bad request"); return; }
    ask(DRIVE, s, t, REMOTE_TIMEOUT_MS);
    server.send(200, "text/plain", describe());
  });
  server.on("/do", HTTP_POST, [] {
    const String c = server.arg("c");
    if (c == "stop") ask(STOP); else if (c == "limp") ask(LIMP); else if (c == "stand") ask(STAND); else if (c == "dance") ask(DANCE);
    else { server.send(400, "text/plain", "Bad request"); return; }
    server.send(200, "text/plain", describe());
  });
  server.on("/setup", HTTP_POST, [] {
    takeMessages();
    command(server.arg("q").c_str());
    delay(60);                                                        // let the control task answer
    server.send(200, "text/plain", takeMessages());
  });
  server.begin();
  tell("Remote: join the Wi-Fi \"%s\", then open http://%s\n", WIFI_NAME, WiFi.softAPIP().toString().c_str());
}

// ---------- typed commands, from the phone's Setup box or USB ----------
void help() {
  tell("%s\n", 
      "stand | stop | limp | dance | status\n"
      "walk SPEED TURN SECONDS    each from -1 to 1, such as: walk 1 0 3 (turn 1 is right)\n"
      "Calibration, with the robot on blocks and its legs hanging:\n"
      "  test N [DEGREES]   moves servo N (0-11) by +10 degrees and back, all others off\n"
      "  dir N              turns servo N's direction around; \"flip\" does all 12\n"
      "  trim N US          shifts servo N's middle, -200 to 200 microseconds\n"
      "  scale US           microseconds per degree, 7 to 13\n"
      "  show | save        walking stays locked until you save");
}

void show() {
  tell("scale %.2f us per degree, %s\n", cal.usPerDeg, calibrated ? "saved" : "NOT saved");
  for (int j = 0; j < gait::JOINTS; j++)
    tell("%2d  %-11s %-5s  dir %+d  trim %+d us\n", j, LEG_NAMES[j / 3], KIND_NAMES[j % 3], cal.dir[j], cal.trimUs[j]);
}

void command(const char *line) {
  char word[12] = "";
  float a = NAN, b = NAN, c = NAN;
  sscanf(line, "%11s %f %f %f", word, &a, &b, &c);
  const String w = word;
  const bool servo = a >= 0 && a < gait::JOINTS && a == floorf(a);
  bool ok = true;
  if (w == "stop" || w == "s") ask(STOP);
  else if (w == "limp") ask(LIMP);
  else if (w == "stand") ask(STAND);
  else if (w == "dance") ask(DANCE);
  else if (w == "walk") { ok = fabsf(a) <= 1 && fabsf(b) <= 1 && c > 0; if (ok) ask(DRIVE, a, b, (unsigned long)(gait::clampf(c, 0, TYPED_MAX_SECONDS) * 1000)); }
  else if (w == "test") {
    const float deg = isnan(b) ? 10 : b;
    ok = servo && fabsf(deg) <= 40;
    if (ok) {
      const int j = (int)a, k = j % 3;
      ask(TEST, a, deg);
      tell("%s %s, %+.0f degrees. A plus angle should %s.\n", LEG_NAMES[j / 3], KIND_NAMES[k], deg,
                    k == 0 ? (gait::isRear(j / 3) ? "swing the foot in, under the body" : "swing the foot out, away from the body")
                           : k == 1 ? "swing the knee toward the tail" : "fold the knee, bringing the foot forward and up");
    }
  }
  else if (w == "dir") { ok = servo; if (ok) ask(DIR, a); }
  else if (w == "flip") ask(FLIP);
  else if (w == "trim") { ok = servo && fabsf(b) <= 200; if (ok) ask(TRIM_US, a, b); }
  else if (w == "scale") { ok = a >= 7 && a <= 13; if (ok) ask(SCALE, a); }
  else if (w == "save") ask(SAVE);
  else if (w == "show") show();
  else if (w == "status") tell("%s\n", describe().c_str());
  else if (w != "") help();
  if (!ok) { tell("That doesn't look right.\n"); help(); }
}

void robotSetup() {
  Serial.begin(115200);
  pinMode(PIN_TRIG, OUTPUT); digitalWrite(PIN_TRIG, LOW);
  pinMode(PIN_ECHO, INPUT);
  Wire.begin(PIN_SDA, PIN_SCL);
  Wire.setClock(400000);
  loadCalibration();
  requests = xQueueCreate(16, sizeof(Request));
  attachInterrupt(digitalPinToInterrupt(PIN_ECHO), onEcho, CHANGE);
  xTaskCreatePinnedToCore(control, "control", 6144, nullptr, 3, nullptr, 1);
  delay(200);
  tell("\nFour-Legged Robot. The servos are off. Type help for the commands.\n");
  startRemote();
}

void robotLoop() {
  static char line[64];
  static size_t n = 0;
  while (Serial.available()) {
    const char ch = Serial.read();
    if (ch == '\n' || ch == '\r') { line[n] = 0; if (n) command(line); n = 0; }
    else if (n < sizeof line - 1) line[n++] = ch;
  }
  if (WiFi.getMode() == WIFI_AP) server.handleClient();
  delay(2);
}
