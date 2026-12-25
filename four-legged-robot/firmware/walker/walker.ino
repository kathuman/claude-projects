// Four-Legged Robot: standing, walking, turning and dancing on an ESP32 with a PCA9685 servo board.
// Needs the library "Adafruit PWM Servo Driver Library". Board: "ESP32 Dev Module". Serial Monitor: 115200, new line.
//
// NEVER connect USB while the battery is on: the controller may have only one power source. Load the program over USB with
// the battery out, then use your phone.
//
// A task of its own moves the legs 50 times a second. The phone only sends it requests, so a slow connection can't make
// a leg hang in mid-step. The servos stay off until you ask it to stand, and it won't walk before it's calibrated.
// The program is in robot.cpp, the walking in gait.h, and the settings in config.h.
void robotSetup();
void robotLoop();

void setup() { robotSetup(); }
void loop() { robotLoop(); }
