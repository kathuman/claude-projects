#pragma once
#include "Arduino.h"
enum { WIFI_OFF, WIFI_AP };
struct IP { String toString() { return "192.168.4.1"; } };
struct WiFiMock { int m = WIFI_OFF; void mode(int x) { m = x; } int getMode() { return m; } bool softAP(const char *, const char *, int, int, int) { return true; } IP softAPIP() { return {}; } };
extern WiFiMock WiFi;
