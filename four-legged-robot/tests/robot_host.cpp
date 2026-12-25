// Runs the robot's whole program (robot.cpp) against a simulated clock, distance sensor and servo board, and checks
// what the servos are told, above all when something goes wrong.
#include <ucontext.h>
#include "mock/Arduino.h"
#include "mock/WebServer.h"
#include "mock/WiFi.h"
#include "mock/Wire.h"
#include "../firmware/walker/gait.h"
#include "../firmware/walker/config.h"
void robotSetup(); void robotLoop();

namespace sim {
double ms = 0; bool echoPin = false, sensorFitted = true, boardFitted = true; float gapCm = 200; void (*isr)() = nullptr;
std::string log, input; int pulse[16]; uint8_t prescale = 0; std::map<std::string, std::string> nvs;
ucontext_t mainCtx, taskCtx; void (*task)(void *); char stack[1 << 18];
void yield() { swapcontext(&taskCtx, &mainCtx); }
void entry() { task(nullptr); }
void tick() { ms += 20; swapcontext(&mainCtx, &taskCtx); }
}
WebServer *WebServer::last = nullptr;
void delay(int t) { if (sim::task) for (; t >= 20; t -= 20) sim::tick(); }
SerialMock Serial; WireMock Wire; WiFiMock WiFi;
void xTaskCreatePinnedToCore(void (*f)(void *), const char *, int, void *, int, void *, int) {
  sim::task = f; getcontext(&sim::taskCtx);
  sim::taskCtx.uc_stack.ss_sp = sim::stack; sim::taskCtx.uc_stack.ss_size = sizeof sim::stack; sim::taskCtx.uc_link = nullptr;
  makecontext(&sim::taskCtx, sim::entry, 0);
  swapcontext(&sim::mainCtx, &sim::taskCtx);
}
void digitalWrite(int pin, int v) {                                    // a trigger pulse: play the echo back
  if (pin != PIN_TRIG || v != HIGH || !sim::sensorFitted || !sim::isr) return;
  const double t = sim::ms;
  sim::echoPin = true; sim::isr(); sim::ms += sim::gapCm * 58 / 1000; sim::echoPin = false; sim::isr(); sim::ms = t;
}

int passed = 0, failed = 0;
void check(const char *name, bool ok) { if (ok) passed++; else { failed++; printf("FAIL %s\n--- log\n%s---\n", name, sim::log.c_str()); } }
void run(double s) { for (int i = 0; i < s * 50 + 0.5; i++) { robotLoop(); sim::tick(); } }
void say(const char *line) { sim::input += line; sim::input += "\n"; robotLoop(); }
int on() { int n = 0; for (int i = 0; i < 16; i++) n += sim::pulse[i] != 0; return n; }
bool moves(double s) {                                                 // do any targets change over the next s seconds?
  int was[16]; memcpy(was, sim::pulse, sizeof was); bool m = false;
  for (int i = 0; i < s * 50; i++) { run(0.02); m |= memcmp(was, sim::pulse, sizeof was) != 0; }
  return m;
}
bool heard(const char *t) { const bool h = sim::log.find(t) != std::string::npos; if (h) sim::log.clear(); return h; }

int main() {
  robotSetup(); run(1);
  check("servos are off after power-on", on() == 0);
  const bool remote = strlen(WIFI_PASSWORD) >= 8;
  check("Wi-Fi needs a password", heard("Wi-Fi is off") != remote);
  say("walk 1 0 2"); run(0.1);
  check("won't walk while limp", heard("Stand up first") && on() == 0);

  say("stand"); run(0.1);
  check("stands up one leg at a time", on() == 3);
  run(3);
  check("all 12 servos hold", on() == 12);
  say("walk 1 0 2"); run(0.5);
  check("won't walk before calibration", heard("Calibrate first") && !moves(0.5));
  say("trim 4 50"); run(0.1);
  check("calibration can't change while standing", heard("Not changed"));

  say("limp"); run(0.1);
  check("limp turns every servo off", on() == 0);
  say("test 4 10"); run(0.5);
  check("test drives one servo only", on() == 1 && sim::pulse[4] == 1500);
  run(1.5);
  check("test turns it by +10 degrees, mirrored on the right", sim::pulse[4] == 1500 - 111);
  run(4);
  check("test ends with the servo off", on() == 0);
  say("dir 4"); say("trim 4 50"); say("scale 10"); say("trim 4 900"); say("test 12"); say("scale 50"); run(0.1);
  say("test 4 10"); run(2);
  check("direction, trim and scale apply, and wild values don't", sim::pulse[4] == 1500 + 50 + 100);
  run(4); say("save"); run(0.1);
  check("saving unlocks walking", heard("Walking is unlocked") && sim::nvs.size() == 4);

  say("stand"); run(3); say("walk 1 0 2"); run(0.5);
  check("walks", moves(0.2));
  run(2.5);
  check("stops after the time asked", !moves(0.5));
  say("walk 1 0 10"); run(1); say("walk 1 0 10"); say("stop"); run(1.2);
  check("stop beats a walk that is still waiting", !moves(0.5));
  say("walk 1 0 999"); run(9.5);
  const bool still = moves(0.2); run(1.8);
  check("typed walks end after 10 s at most", still && !moves(0.5));
  say("walk 5 0 1"); say("walk nan 0 1"); say("walk"); run(0.1);
  check("nonsense is refused", heard("doesn't look right") && !moves(0.3));

  sim::gapCm = 12; run(0.3); say("walk 1 0 5"); run(0.5);
  check("won't walk into something close", heard("in the way") && !moves(0.5));
  say("walk -1 0 5"); run(0.3);
  check("may still back away", moves(0.2));
  say("walk 0 1 5"); run(0.3);
  check("may still turn on the spot", moves(0.2));
  say("stop"); sim::gapCm = 200; run(1); say("walk 1 0 10"); run(1); sim::gapCm = 15; run(1.2);
  check("stops for something that appears", !moves(0.4));
  sim::gapCm = 20; run(0.3);
  check("waits until it's well clear", !moves(0.3));
  sim::gapCm = 60; run(0.5);
  check("then walks on", moves(0.2));
  sim::sensorFitted = false; run(1.8);
  check("stops if the sensor fails", heard("sensor doesn't answer") && !moves(0.4));
  say("stop"); sim::sensorFitted = true; run(1);

  if (remote) {
    auto post = [](const char *u, const char *v) { return WebServer::last->post(u, v); };
    post("/drive", "1,0"); run(0.4); post("/drive", "1,0"); run(0.4);
    check("the phone keeps it walking", moves(0.1));
    run(1.8);
    check("it stops when the phone goes quiet", !moves(0.5));
    check("bad requests are refused", post("/drive", "x") == "Bad request" && post("/do", "x") == "Bad request" && !moves(0.3));
    check("the phone's Setup box gets the answers", post("/setup", "show").find("rear right") != std::string::npos);
    check("including those of the control task", post("/setup", "trim 1 5").find("Not changed") != std::string::npos);
    check("a very long command does no harm", post("/setup", std::string(4000, 'x').c_str()).find("stand") != std::string::npos);
  }

  say("dance"); run(1);
  check("dances", moves(0.2));
  run(10.5);
  check("a dance ends by itself", !moves(0.5));

  say("walk 1 0 10"); run(1); say("limp"); run(0.02);
  check("limp works in mid-step", on() == 0 && !moves(1));
  say("stand"); run(3); sim::prescale = 30; run(0.6);
  check("everything goes off if the servo board resets", heard("dropped out") && on() == 0);
  say("stand"); run(1);
  check("and stays off until a restart", on() == 0);

  sim::log.clear(); robotSetup(); run(0.1); say("show"); 
  check("calibration survives a restart", heard("trim +50"));
  printf("robot: %d passed, %d failed\n", passed, failed);
  return failed ? 1 : 0;
}
