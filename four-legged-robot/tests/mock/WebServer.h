#pragma once
#include "Arduino.h"
#include <functional>
enum { HTTP_GET, HTTP_POST };
struct WebServer {
  explicit WebServer(int) { last = this; }
  static WebServer *last;
  std::map<std::string, std::function<void()>> routes; std::string body, value;
  void on(const char *u, int, std::function<void()> f) { routes[u] = f; }
  std::string post(const char *u, const char *v) { value = v; routes[u](); return body; }
  void begin() {} void handleClient() {}
  void send(int, const char *, const String &s) { body = s; }
  void send_P(int, const char *, const char *) {}
  String arg(const char *) { return value; }
};
