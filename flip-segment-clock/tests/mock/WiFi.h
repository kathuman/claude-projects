#pragma once
#include "Arduino.h"
enum { WIFI_STA = 1, WL_CONNECTED = 3 };
struct WiFiMock {
  bool begun = false; int begins = 0;
  void persistent(bool) {}
  void mode(int) {}
  void begin(const char *, const char *) { begun = true; begins++; }
  void disconnect() { begun = false; }
  int status() { return begun && sim::wifiUp ? WL_CONNECTED : 6; }
};
extern WiFiMock WiFi;
