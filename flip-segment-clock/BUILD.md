# Flip-segment Clock: build guide

> **Nobody has built this yet.** Have someone qualified check the design and the wiring before you power it, and don't leave a first clock running unattended.

## Before you print four digits

1. **Print `print/test-digit.3mf` only.** It holds the whole of one digit, about 83 g.
2. Build it (steps 1 to 13), try it by hand, then with its motor and the [firmware](firmware/README.md)'s test mode.
3. Print the rest once it passes both. The test digit counts as one of the four, so you need only three quarters of the parts on plates 3 to 6.
4. **Measure your circuit boards.** The back cover's posts fit 29 × 26 mm on the motor drivers and 26 × 66 mm on the perfboard. Hole spacing varies by maker.

## Print

PLA or PETG, 0.2 mm layers, in white and black. The plates are laid out for a 256 mm bed, such as the Bambu Lab A1's.
About 618 g white and 8 g black, plus color-change waste. Check the preview for supports in your slicer.

| Part | Walls | Infill | Number | Plate |
|---|---|---|---|---|
| Case | 3 | 15% | 1 | 1 |
| Back cover | 3 | 20% | 1 | 2 |
| Front carrier plate | 3 | 40% | 4 | 3 |
| Rear plate | 3 | 40% | 4 | 3 |
| Lever G | 3 | 100% | 4 | 3, 5 |
| Cam A | 2 | 30% | 4 | 4 |
| Cam C | 2 | 30% | 4 | 4 |
| Cam D | 2 | 30% | 4 | 4 |
| Cam F | 2 | 30% | 4 | 4 |
| Cam G | 2 | 30% | 4 | 4 |
| Bar, black face | 2 | 100% | 28 | 4, 5, 6 |
| Bar, white body | 2 | 100% | 28 | 4, 5, 6 |
| Cam B | 2 | 30% | 4 | 5 |
| Cam E | 2 | 30% | 4 | 5 |
| Cam spindle | 3 | 100% | 4 | 5 |
| Lever A | 3 | 100% | 4 | 5 |
| Lever B | 3 | 100% | 4 | 5 |
| Lever C | 3 | 100% | 4 | 5 |
| Lever D | 3 | 100% | 4 | 5 |
| Lever E | 3 | 100% | 4 | 5 |
| Lever F | 3 | 100% | 4 | 5 |
| Colon stud | 3 | 100% | 2 | 7 |

## Buy

| Part | Number |
|---|---|
| 28BYJ-48 stepper motor, 5 V, with ULN2003 driver board | 4 |
| ESP32 DevKit with pins, 52 × 28 mm, WROOM module | 1 |
| A3144 Hall sensor, or similar, TO-92 case | 4 |
| Neodymium cylinder magnet, 4 × 4 mm | 4 |
| Perfboard, 30 × 70 mm | 1 |
| M3 × 10 mm screw, pan head, for plastic | 38 |
| M3 × 4 mm screw, pan head, for plastic | 8 |
| Steel rod, 2 mm: cut 28 axles of 22 mm | 1 m |
| Steel rod, 3 mm: cut 16 posts of 44.5 mm, 4 pins of 18 mm and 4 pins of 4.8 mm | 1 m |
| Panel-mount USB-C power socket. Two screw ears 17 mm apart, wires attached, with its two 5.1 kΩ CC resistors built in. Without them many chargers give no power. | 1 |
| USB-C charger, 5 V, 2 A or more, and cable. A certified one from a known maker. | 1 |
| M2.5 × 6 mm screw, for plastic. Holds the circuit boards. | 20 |
| M3 × 8 mm screw and nut. Holds the USB-C socket. | 2 |
| Female jumper leads, 20 cm. Cut off one end to solder to the perfboard. | 24 |
| Hookup wire, 26 AWG, and thin heat-shrink tube | — |
| Female header strip, 19 pins, 8.5 mm tall. The ESP32 plugs into these. | 2 |
| 10 kΩ resistor, 1/4 W | 4 |
| Super glue gel, PTFE grease and double-sided foam tape | — |

**Tools:** Hacksaw, 32 teeth per inch; vise; fine file; Phillips screwdriver with a shaft over 80 mm; soldering iron; wire strippers; multimeter; compass; eye protection.

File every rod end smooth: a burr makes a lever or bar stick. Wear eye protection when you cut. Write each lever's letter on it as it leaves the plate, and trim any strings from its pin and fork.

## Put it together

### 1. Solder and seat the Hall sensor

- Solder three thin leads to the legs and cover each joint with heat-shrink.
- Feed the leads through the slot.
- Glue the sensor in its pocket, printed face toward you.

### 2. Glue in the four lever posts

- A small drop in each hole.
- Set the front plate on the posts to hold them square, and lift it off once the glue sets.

### 3. Fit the pin and stand the spindle

- Press the 18 mm pin into the narrow end, with 5.6 mm showing.
- Stand the wide foot over the hole in the rear plate. It stays loose.

### 4. Glue the magnet into cam E

- Its south pole must face out of the cam. That is the face that pulls a compass needle's north end.
- It stands 2 mm proud, close to the sensor.
- Cam E has seven small holes.

### 5. Stack lever E, then cam E

- Dab grease on the lever's pin.
- Lever E goes on the top left post.
- Turn the cam's groove down, line up the flat, and lower it over the pin.

### 6. Stack levers and cams B, C, F

- Always the lever first, then its cam, groove down.
- B: bottom right post, six holes.
- C: top right post, five holes.
- F: bottom left post, four holes.

### 7. Stack levers and cams D and A

- D: bottom right post, three holes.
- A: top left post, two holes.
- Turn the stack a little after each one. It should never bind.

### 8. Add cam G and lever G

- Cam G has one hole and goes groove up.
- Press the 4.8 mm pin into lever G.
- Put the lever on the top right post, with that pin in the groove.

### 9. Slide an axle into each bar

- Put a tiny drop of glue in the bore's far end, then push the 22 mm rod in flush.
- Keep glue out of the two notches.

### 10. Snap seven bars onto the front plate

- Black faces out.
- The thin pin at one end of each bar sits over the window.
- Press until both clips hold the axle, then check that the bar flips freely.

### 11. Set the stack to 8 and close it

- Turn the spindle until its flat points just past 2 o'clock.
- Turn every bar black side out.
- Lower the front plate so all seven forks catch their pins. Never force it.
- Drive in four 10 mm screws.

### 12. Try all ten digits by hand

- Push the edge of the cams around with a finger.
- You should see 0 to 9, a tenth of a turn apart.
- If it sticks, find the lever that binds and clean its pin or groove.

### 13. Fit the motor last

- Turn the cams until the motor's flat shaft slides in. Don't twist the motor shaft by hand, as that can strip its gears.
- Use the two 4 mm screws. Stop when snug.

### 14. Glue the colon into the case

- Two black studs, pushed in from the front.

### 15. Screw the first digit into the case

- Lay the case face down on a soft cloth.
- Lower the digit until its bars sit in their openings.
- Four 10 mm screws go in past the top and bottom of the rear plate.

### 16. Build and fit the other three

- Make three more digits the same way. All four are identical.
- Check that every bar still flips in its opening.

### 17. Build the perfboard

- Solder the two header strips where your ESP32's pins fit.
- Above them, make a 5 V row, a ground row and a 3.3 V row.
- Join a 10 kΩ resistor from 3.3 V to each of four sensor rows.
- Check with the meter that no two rows touch.

### 18. Mount the boards on the back cover

- Four driver boards, with their white sockets up, and the perfboard with the ESP32 up.
- Open the perfboard's corner holes to 2.7 mm first.
- Use M2.5 screws.
- Bolt the USB-C socket into its slot.

### 19. Wire power, with the charger unplugged

- USB-C red to the 5 V row, black to ground.
- Run both rows to each driver's + and −, and to the ESP32's 5V and GND sockets.
- Join its 3V3 socket to the 3.3 V row.

### 20. Wire the drivers to the ESP32

- IN1 to IN4 on each driver go to these ESP32 pins, soldered beside their sockets.
- Hours tens: 4, 5, 13, 14.
- Hours ones: 16, 17, 18, 19.
- Minutes tens: 21, 22, 23, 25.
- Minutes ones: 26, 27, 32, 33.

### 21. Connect the sensors and motors

- Each sensor: supply leg to 5 V, middle leg to ground, output leg to its sensor row.
- Run the four rows to ESP32 pins 34, 35, 36 and 39.
- Plug each motor into the driver behind it.

### 22. Load the firmware and test

- Use the flip-segment clock firmware, which has these pins, with the charger unplugged.
- In its test mode, home each digit. If next goes from 0 to 9, type flip.
- Zero is the middle of the sensor's signal, not where it first trips. Jog the bars flat, then type zero.
- Run cycle 10 on each digit before you type clock.

### 23. Close the back

- Fold the leads into the space above the motors, clear of the cams.
- Fit six 10 mm screws and stop when snug.
- Plug in the charger.

Loading, testing and setting the clock is in the [firmware guide](firmware/README.md).
