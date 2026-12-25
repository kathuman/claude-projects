// Just enough of the ESP32's Arduino to run robot.cpp on a computer, with a simulated clock, sensor and servo board.
#pragma once
#include <math.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <deque>
#include <string>
#include <vector>
#include <map>
#define IRAM_ATTR
#define PROGMEM
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define CHANGE 3
#define RISING 1
using std::isnan;

namespace sim {
extern double ms; extern bool echoPin, sensorFitted, boardFitted; extern float gapCm; extern void (*isr)();
extern std::string log, input; extern int pulse[16]; extern uint8_t prescale; extern std::map<std::string, std::string> nvs;
void yield(); void tick();
}
struct String : std::string {
  String() {} String(const char *s) : std::string(s) {} String(const std::string &s) : std::string(s) {}
  String(float v, int d) { char b[32]; snprintf(b, sizeof b, "%.*f", d, v); assign(b); }
};
struct SerialMock {
  void begin(int) {}
  int available() { return (int)sim::input.size(); }
  int read() { char c = sim::input[0]; sim::input.erase(0, 1); return c; }
  void print(const char *s) { sim::log += s; }
};
extern SerialMock Serial;
inline unsigned long millis() { return (unsigned long)sim::ms; }
inline uint32_t micros() { return (uint32_t)(sim::ms * 1000); }
void delay(int ms); 
inline void delayMicroseconds(int) {} inline void pinMode(int, int) {}
inline int digitalRead(int) { return sim::echoPin; }
inline int digitalPinToInterrupt(int p) { return p; }
inline void attachInterrupt(int, void (*f)(), int) { sim::isr = f; }
void digitalWrite(int pin, int v);

typedef int portMUX_TYPE;
#define portMUX_INITIALIZER_UNLOCKED 0
#define portENTER_CRITICAL(x) (void)(x)
#define portEXIT_CRITICAL(x) (void)(x)
#define portENTER_CRITICAL_ISR(x) (void)(x)
#define portEXIT_CRITICAL_ISR(x) (void)(x)
typedef unsigned TickType_t;
#define pdMS_TO_TICKS(x) (x)
#define pdTRUE 1
struct Queue { size_t len, size; std::deque<std::vector<char>> q; };
typedef Queue *QueueHandle_t;
inline QueueHandle_t xQueueCreate(int n, int size) { return new Queue{(size_t)n, (size_t)size, {}}; }
inline int xQueueSend(QueueHandle_t h, const void *p, int) { if (h->q.size() >= h->len) return 0; h->q.emplace_back((const char *)p, (const char *)p + h->size); return 1; }
inline int xQueueReceive(QueueHandle_t h, void *p, int) { if (h->q.empty()) return 0; memcpy(p, h->q[0].data(), h->size); h->q.pop_front(); return 1; }
inline void xQueueReset(QueueHandle_t h) { h->q.clear(); }
inline TickType_t xTaskGetTickCount() { return 0; }
inline void vTaskDelayUntil(TickType_t *, int) { sim::yield(); }
void xTaskCreatePinnedToCore(void (*f)(void *), const char *, int, void *, int, void *, int);
