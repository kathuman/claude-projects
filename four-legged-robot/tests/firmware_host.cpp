// Runs firmware/walker/gait.h on a computer. Reads "drive S T", "dance 0|1", "stop", "reset" and "run SECONDS" lines,
// and prints the 12 joint targets of every 20 ms tick. "pulse J DEG" prints that servo's pulse.
#include <iostream>
#include <string>
#include "../firmware/walker/gait.h"
int main() {
  gait::Walker w; gait::Calibration cal; std::string c;
  while (std::cin >> c) {
    float a = 0, b = 0;
    if (c == "drive") { std::cin >> a >> b; w.drive(a, b); }
    else if (c == "dance") { std::cin >> a; w.dance(a > 0); }
    else if (c == "stop") w.stop();
    else if (c == "reset") w.reset();
    else if (c == "pulse") { std::cin >> a >> b; std::cout << gait::pulseUs(cal, (int)a, b) << "\n"; }
    else if (c == "run") {
      std::cin >> a;
      for (int i = 0; i < (int)(a / 0.02f + 0.5f); i++) {
        w.update(0.02f);
        for (int j = 0; j < gait::JOINTS; j++) std::cout << (j ? " " : "") << w.deg[j];
        std::cout << "\n";
      }
    }
  }
}
