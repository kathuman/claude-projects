// Pins and motion limits. The pins match the wiring steps of the 3D model's "Build it" tab.
// Wi-Fi name, password and time zone are not here: set them over USB, and the ESP32 remembers them.
#pragma once
#include <stdint.h>

constexpr int DIGITS = 4;
static const char *const DIGIT_NAMES[DIGITS] = {"hours tens", "hours ones", "minutes tens", "minutes ones"};

// IN1..IN4 of each ULN2003 driver
static const uint8_t COIL_PINS[DIGITS][4] = {{4, 5, 13, 14}, {16, 17, 18, 19}, {21, 22, 23, 25}, {26, 27, 32, 33}};
// Hall sensor outputs, each with a 10k resistor to 3.3 V. These pins have no pull-up of their own.
static const uint8_t SENSOR_PINS[DIGITS] = {34, 35, 36, 39};
constexpr int SENSOR_ACTIVE = 0;  // an A3144 pulls its output low at the magnet

// Motors allowed to run at the same time. Two should suit a computer's USB port.
// With the clock on its own 2 A charger, 4 makes big changes quicker.
constexpr int MAX_MOVING = 2;

constexpr float DEFAULT_SPEED = 400;  // half-steps per second, about 1 s per digit. Torque falls as this rises.
constexpr float MIN_SPEED = 50, MAX_SPEED = 900;
