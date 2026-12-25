#pragma once
#include "Arduino.h"
struct Preferences {
  bool begin(const char *, bool ro) { return !ro || !sim::nvs.empty(); }
  void end() {}
  size_t putBytes(const char *k, const void *p, size_t n) { sim::nvs[k] = std::string((const char *)p, n); return n; }
  size_t putFloat(const char *k, float v) { return putBytes(k, &v, 4); }
  size_t putBool(const char *k, bool v) { return putBytes(k, &v, 1); }
  bool getBool(const char *k, bool d) { return sim::nvs.count(k) ? sim::nvs[k][0] : d; }
  float getFloat(const char *k, float d) { if (sim::nvs.count(k)) memcpy(&d, sim::nvs[k].data(), 4); return d; }
  size_t getBytesLength(const char *k) { return sim::nvs.count(k) ? sim::nvs[k].size() : 0; }
  size_t getBytes(const char *k, void *p, size_t n) { memcpy(p, sim::nvs[k].data(), n); return n; }
};
