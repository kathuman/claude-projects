// Settings you may want to change. Joint calibration isn't here: it's done from your phone and saved on the robot.
#pragma once

// Wi-Fi remote. Choose your own password of at least 8 characters. Left empty, the robot's Wi-Fi stays off,
// and then you can't calibrate it, since USB and the battery must never power the controller together.
#define WIFI_NAME "Four-Legged Robot"
#define WIFI_PASSWORD ""

// Wiring, as in BUILD.md
constexpr int PIN_SDA = 21, PIN_SCL = 22, PIN_TRIG = 5, PIN_ECHO = 18;
constexpr int SERVO_HZ = 50;

// It stops walking forward when something is closer than this, and may go on once it's farther than CLEAR_CM.
constexpr float STOP_CM = 17, CLEAR_CM = 22;

// A movement ends by itself if the remote goes quiet for this long, and a typed "walk" after this many seconds.
constexpr unsigned long REMOTE_TIMEOUT_MS = 600;
constexpr float TYPED_MAX_SECONDS = 10;
constexpr unsigned long DANCE_MS = 10000;
