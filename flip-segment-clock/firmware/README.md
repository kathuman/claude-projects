# Flip-segment clock: firmware

The ESP32 program for a 3D-printed clock whose four 7-segment digits are black and white bars that turn over.
One 28BYJ-48 stepper per digit turns a drum of seven cams, and a Hall sensor finds a magnet at digit 0.

**Status:** tested against simulated motors, sensors and Wi-Fi. It has not run on a real clock yet.

## Load it

1. Install the [Arduino IDE](https://www.arduino.cc/en/software), open *Boards Manager*, and install **esp32 by Espressif Systems**, version 3.
2. Open `flip_clock/flip_clock.ino`. No extra libraries are needed.
3. Choose the board **ESP32 Dev Module** and its port, then *Upload*.
4. Open the *Serial Monitor* at **115200 baud**, set to **Newline**, and type `help`.

Keep the clock's own charger unplugged while the ESP32 is connected to a computer.

## First: one digit

It starts in test mode, and nothing moves until you ask. Before you connect the motor, turn the digit by hand and
check that no bar binds.

| Type | What should happen |
|---|---|
| `digit 1` | Chooses the hours tens driver and sensor. Use 1 to 4 for wherever you wired it. |
| `sensor` | Turn the drum by hand *before the motor is fitted*: it reports the magnet once a turn. Type it again to stop. |
| `home` | Up to two turns, about 20 s, then 0. |
| `next` | 1. **If you get 9, type `flip`, then `home`.** |
| `jog 10`, `jog -10` | Nudges the drum about 1 degree. Repeat until all seven bars sit flat, then type `zero` to save. |
| `measure` | Measures one full turn and saves it. Gearboxes differ by 0.5%. |
| `cycle 10` | Ten full turns, stopping at every digit, about 3 minutes. It reports lost steps. |

**Pass:** `cycle 10` ends with "The motor kept its place", and all seven bars were right at every digit. Watch them,
because the sensor only sees the drum and can't tell if a bar sticks. Then print the other three digits.

If it loses steps, find the bar or lever that binds. As a stopgap, `speed 200` gives the motor more torque.

`off` cuts all motor current at once.

## Then: the clock

```
ssid My network
pass my password
tz CET-1CEST,M3.5.0,M10.5.0/3
clock
```

Calibrate all four digits first (`digit 2`, `home`, `next`, …). The settings are stored on the ESP32, not in this
code, and the password is stored unencrypted. The ESP32 only uses 2.4 GHz Wi-Fi.

| Place | `tz` rule |
|---|---|
| Central Europe | `CET-1CEST,M3.5.0,M10.5.0/3` |
| UK, Ireland, Portugal | `GMT0BST,M3.5.0/1,M10.5.0` |
| US Eastern | `EST5EDT,M3.2.0,M11.1.0` |
| US Pacific | `PST8PDT,M3.2.0,M11.1.0` |

Summer time then changes by itself. `12h` and `24h` set the format; in 12-hour mode one o'clock shows as 01:00, since
a drum has no blank position. `time 14:05` sets the time without Wi-Fi, until the next power cut.

## What to expect

- At power-up all four digits find zero, which takes up to about 40 s. It shows 00:00 until it has the time.
- One digit takes about 1.1 s. 09:59 to 10:00 takes about 6 s, and midnight about 13 s, because the drums only go
  forward and pass through other digits.
- At most two motors run at once, to suit a computer's USB port. On a 2 A charger, set `MAX_MOVING` to 4 in `config.h`.
- `speed 900` halves these times, but these motors have little torque left there. Raise it only if `cycle 10` still passes.
- A digit whose sensor or drum fails stops, and gets three more tries a minute apart. The others carry on.

## How it finds zero

A Hall sensor trips well before the magnet is centered, about half a digit early. So the program notes where the signal
starts and ends, and takes the middle. It checks this again on every turn and corrects small drift.

## Pins

In `flip_clock/config.h`. They suit an ESP32 DevKit with a WROOM module. On WROVER boards pins 16 and 17 are
taken, so move those.

| Digit | IN1–IN4 | Sensor |
|---|---|---|
| Hours tens | 4, 5, 13, 14 | 34 |
| Hours ones | 16, 17, 18, 19 | 35 |
| Minutes tens | 21, 22, 23, 25 | 36 |
| Minutes ones | 26, 27, 32, 33 | 39 |

The sensors run on 5 V, but each output needs its 10 kΩ resistor to **3.3 V**, never to 5 V.

## Tests

```bash
sh flip-segment-clock/tests/run.sh
```

From the repository root, this runs the real sketch on a computer (it needs g++), against geared motors with backlash, sensors with hysteresis,
jams, lost steps, a dead sensor, clock changes and ten hours of running. CI also compiles it for the ESP32.
