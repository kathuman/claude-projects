#pragma once
#include "Arduino.h"
struct Preferences {
  template <class T> void put(const char *k, T v) { if (strlen(k) > 15) abort(); sim::nvs[k] = std::string((char *)&v, sizeof v); }
  template <class T> T get(const char *k, T d) { if (sim::nvs.count(k)) memcpy(&d, sim::nvs[k].data(), sizeof d); return d; }
  bool begin(const char *, bool) { return true; }
  void putFloat(const char *k, float v) { put(k, v); }
  void putBool(const char *k, bool v) { put(k, v); }
  void putChar(const char *k, int8_t v) { put(k, v); }
  void putString(const char *k, const String &v) { sim::nvs[k] = v; }
  float getFloat(const char *k, float d) { return get(k, d); }
  bool getBool(const char *k, bool d) { return get(k, d); }
  int8_t getChar(const char *k, int8_t d) { return get(k, d); }
  String getString(const char *k, const char *d) { return sim::nvs.count(k) ? String(sim::nvs[k]) : String(d); }
};
