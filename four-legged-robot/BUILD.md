# Build guide

> **Nobody has built this robot yet.** The design has been simulated and calculated, not tested. It uses a lithium battery, which can catch fire if it is shorted, crushed, overcharged or run flat. Have someone qualified check the design and the wiring before you power it. It is not a toy for young children.

The electronics are modelled at typical sizes. **Buy and measure one servo and the boards before you print the trunk, cover and legs.**

**Drawings:** [all seven sheets as a PDF](drawings/four-legged-robot-drawings.pdf). Keep the [exploded view](drawings/2-exploded-view-and-parts-list.svg), [leg assembly](drawings/3-leg-assembly.svg), [wiring diagram](drawings/6-wiring-diagram.svg) and [build sequence](drawings/7-build-sequence.svg) beside you.

## Shopping list

| Qty | Part | Notes |
|---|---|---|
| About 369 g | PETG filament, mostly warm white, some orange | Orange is for the ears, hip caps, knee caps and battery door. Buy spare for test pieces |
| About 10 g | TPU 95A filament, any dark color | Feet and tail |
| 1 | HC-SR04P ultrasonic distance sensor, 3.3 V version (3 to 5.5 V), not the 5 V HC-SR04 | |
| 1 | 2S 7.4 V LiPo battery, 800 mAh, 25C or more, 56 x 30 x 16 mm | |
| 1 | 2S lithium protection board, 10 A continuous, cutoff near 3 V per cell, 34 x 16 x 4.5 mm | |
| 1 | 6 V step-down regulator, 10 A or more, open board 43 x 32 x 9 mm, such as Pololu D42V110F6 | |
| 1 | KCD1 rocker switch, 2 pins, 10 A, for a 19 x 13 mm opening | |
| 1 | Inline mini blade fuse holder with a 10 A fuse, 16 AWG leads | |
| 4 | Inline mini blade fuse holder with a 3 A fuse | |
| 1 | 1S to 8S LiPo low-voltage alarm, plugs into the balance lead | |
| 1 | PCA9685 16-channel servo driver board | |
| 1 | ESP32 DevKit board, 30 pins, 52 x 28 mm | |
| 12 | MG92B metal-gear digital micro servo, 180 deg, with horns | |
| 8 | M2 × 16 mm self-tapping screws | Two for each knee |
| 16 | M2 × 8 mm self-tapping screws | For the other servos. They often come in the servo bags |
| 24 | M2 × 4 mm self-tapping screws | Two for each servo horn |
| 4 | M1.7 × 5 mm self-tapping screws | For the distance sensor |
| 8 | M2.5 × 6 mm self-tapping screws | For the two circuit boards |
| 4 | M3 × 14 mm socket head screws | For the back cover |
| 3 | M3 × 10 mm socket head screws | Two for the neck, one for the battery door |
| 2 | M3 × 8 mm socket head screws | For the sides of the head |
| 1 | M3 hex nut | For the battery door |
| 12 | Servo extension leads, 15 cm | One for each servo. You cut the red wire in each |
| 1 | Servo tester with a neutral setting | Sets each servo to its middle. Run it from a 5 to 6 V supply |
| 10 | Female-to-female jumper wires, 20 cm | Buy a pack |
| 1 | Battery connector lead | To match your battery's plug, 16 AWG or thicker |
| 1 | 2S balance extension lead, JST-XH | About 15 cm |
| 1 | 1N5819 Schottky diode | Stops USB from feeding the servos. Get a spare |
| 1 | Cable tie, 2.5 mm wide | About 10 cm or longer, to hold the regulator |
| 1 | Balance charger for 2S LiPo | With a fire-resistant charging bag |
| 1 | Small supplies | 16 AWG and 22 AWG red and black wire, heat-shrink tube, double-sided foam tape and gel super glue |

**Tools:** 3D printer (sized for a Bambu Lab A1, 256 mm bed), Small Phillips screwdriver, 2.5 mm hex key, Small drill with a 2 mm bit, Side cutters, Soldering iron, Multimeter, Computer with a USB cable.

## Print

| File | Material | Contents |
|---|---|---|
| [`print/plate-1-petg.3mf`](print/plate-1-petg.3mf) | PETG | Trunk, back cover, head, neck, battery door, 1 thigh, 1 hip bracket, 1 hip cap |
| [`print/plate-2-petg.3mf`](print/plate-2-petg.3mf) | PETG | 3 thighs, 4 shins, 3 hip brackets, 3 hip caps, 4 knee caps, 2 ears |
| [`print/plate-3-tpu.3mf`](print/plate-3-tpu.3mf) | TPU | 4 feet and the tail |

The 3MF files carry each part's walls and infill. The thighs must be solid (100% infill). The head and neck need small supports. The files hold no colors, so move the orange parts to a plate of their own if you want them orange.

Single parts are in [`print/stl`](print/stl), already lying the right way up. STL files carry no settings:

| Part | Walls | Infill | Print |
|---|---|---|---|
| Trunk | 3 | 15% | 1 |
| Back cover | 3 | 15% | 1 |
| Neck | 3 | 15% | 1 |
| Head | 3 | 15% | 1 |
| Ear | 3 | 15% | 2 |
| Tail | 3 | 25% | 1 |
| Battery door | 4 | 40% | 1 |
| Hip bracket | 4 | 40% | 4 different ones |
| Hip cap | 3 | 15% | 2 left, 2 right |
| Knee cap | 3 | 15% | 2 left, 2 right |
| Thigh | 4 | **100%** | 2 left, 2 right |
| Shin | 4 | 40% | 2 left, 2 right |
| Foot | 3 | 25% | 2 left, 2 right |

**First print one hip bracket** ([`front_left_bracket.stl`](print/stl/front_left_bracket.stl)) and slide a servo into its window. If it is tight, raise `gap` in the bracket, thigh and trunk in [`cad/source`](cad/source) before you print the rest.

## Assemble

1. **Set all 12 servos to their middle**  
   Plug each servo into the tester and choose neutral.  
   Don't turn a shaft by hand after this.  
   Power the tester from a 5 to 6 V supply, never straight from the robot's battery, which gives up to 8.4 V.  

2. **Screw a horn into each joint**  
   Use the single-arm horns. Trim any that are too long for the pocket.  
   Open the two holes that line up with the pocket's to 2 mm.  
   Press each in with its hub facing you, then add two 4 mm screws.  
   Do the 4 hip brackets, 4 thighs and 4 shins.  

3. **Fit the knee servos and caps**  
   Slide a servo into each thigh from the inside, with its shaft at the knee end.  
   Lead its cable up the outside, along the cap's slot.  
   Hold the orange cap on and drive two 16 mm screws from the servo side.  

4. **Thread the knee cables inward**  
   Turn each plug flat and pass it through the slot in the thigh, from the outside in.  
   Leave a small loop, so that the knee can bend.  

5. **Put the shins on the knees**  
   Hold the leg in the standing pose (swing 12° outward, hip 37.5°, knee 73°) and push the horn onto the shaft.  
   The nearest tooth is close enough. You trim the rest in software later.  
   Fix it with the small screw from the servo's bag.  

6. **Push on the rubber feet**  
   Slide each foot up over the shin's tongue until it stops.  
   If one is loose, add a drop of super glue.  

7. **Fit the nut and the cutoff board**  
   Do this before the servos cover the space.  
   Press the M3 nut into the six-sided pocket at the head end, with a tiny dot of super glue on its rim.  
   Solder a 10 cm lead to each of the cutoff board's pads, then stick the board down with foam tape.  

8. **Screw four servos into the trunk**  
   Slide them in from the ends, with the shafts toward the outer sides.  
   Fix each with two 8 mm screws.  
   Stop when they're snug, since the plastic threads strip easily.  

9. **Put on the hip brackets**  
   Hold each bracket upright and push its horn onto the shaft.  
   Reach through the hole in the bracket to fit the servo's small center screw.  
   Do this now, as the next servo covers it.  

10. **Fit the four hip servos**  
   Slide each in from the outer side, with its shaft low.  
   Fix each with two 8 mm screws.  

11. **Hang the legs on the hips**  
   Hold each leg in the standing pose and push it onto the shaft.  
   All four knees point toward the tail.  
   Fit the small center screw through the hole in the thigh.  

12. **Add the hip caps**  
   Hold each with one tiny dot of super glue.  
   You'll have to pry it off to reach the screw later.  

13. **Make the 12 servo leads**  
   On each extension lead, cut only the red wire, close to the end that goes to the servo board.  
   Cover the short stub with heat-shrink.  
   For each leg, solder the three long red ends to one side of a 3 A fuse holder.  
   The servo board then carries only signals and ground, and each leg has its own fuse.  

14. **Bring the leg cables inside**  
   Pass the servo plugs one at a time through the opening in the middle of that end wall.  
   Plug each into the extension lead for its joint.  
   Leave a loose loop at every joint, so that nothing pulls when it bends.  
   Label all 12 leads, such as "front left knee".  

15. **Fit the power parts**  
   Drop the regulator into its four corner feet, parts up, and hold it with a cable tie through the two slots.  
   Put nothing on it or against it, since it needs the air.  
   Stick the main fuse holder to the floor, and the alarm and four leg fuses on top of the battery bay, with foam tape.  
   Then press the switch into the side until it clicks.  

16. **Wire the power circuit**  
   Leave the battery out while you solder, and cover every joint with heat-shrink.  
   Red: battery connector, 10 A fuse, switch, regulator input. Branch to the cutoff board's B+ after the fuse.  
   Black: battery connector to B-, then P- to the regulator input.  
   Pass the balance extension through the bay's side opening. Its middle wire goes to the board's middle pad and the alarm's second pin. Cut off and cover its other two.  
   Alarm pin 1 goes to P- and pin 3 to the fused red. The board then cuts the alarm off too.  

17. **Check the power before you go on**  
   Lay the battery beside the robot and plug it in.  
   Switch on. A multimeter should read 6 V at the regulator output, with red positive.  
   Switch off and unplug the battery.  
   If the cutoff board stays off, unplug and plug the battery in again.  

18. **Screw the neck to the cover**  
   Drive two M3 × 10 mm screws from inside the cover.  

19. **Mount the two circuit boards**  
   Turn the cover over.  
   Screw each board to its posts with four M2.5 screws.  

20. **Fit the sensor in the head**  
   Use the 3.3 V version, often sold as HC-SR04P. A 5 V one can harm the controller.  
   Push it in from behind, pins down, until its eyes show.  
   Fix it with four M1.7 screws.  

21. **Wire the sensor through the neck**  
   Pass four jumper wires up through the neck, one at a time, and push them onto the pins.  
   Vcc to 3V3, Gnd to GND, Trig to 5, Echo to 18.  

22. **Slide the head onto the neck**  
   Feed the slack back through the neck as you go.  
   Drive an M3 × 8 mm screw into each side.  

23. **Glue on the ears and tail**  
   Use super glue. Both ears sweep back.  
   Hold each part for a minute.  

24. **Wire the boards together**  
   Regulator red output to the free side of all four leg fuses. Black output to GND on the servo board's screw terminal.  
   Leave that terminal's V+ empty.  
   Solder the diode into a red wire from the regulator output to the controller's 5V pin, with its stripe toward the controller. It's meant to keep USB from feeding the servos.  
   Servo board to controller: VCC to 3V3, GND to GND, SDA to 21, SCL to 22.  

25. **Plug in the 12 servos**  
   Use channels 0 to 11: front left, front right, rear left, rear right.  
   Within each leg go side swing, hip, knee.  
   The brown or black wire goes to the GND row.  

26. **Load the program**  
   Take the battery out and keep it out. **Never have USB and the battery connected together**: the controller may only have one power source, and two can damage it or your computer.  
   In the Arduino IDE, install the "esp32" boards by Espressif and the library "Adafruit PWM Servo Driver Library".  
   Open [`firmware/walker/walker.ino`](firmware/walker/walker.ino). In `config.h`, choose your own `WIFI_PASSWORD` of 8 or more characters.  
   Connect USB, choose "ESP32 Dev Module" and upload. The Serial Monitor at 115200 should greet you and name the robot's Wi-Fi.  
   Unplug USB. The legs should have stayed limp throughout. If any moved, stop: the diode is backwards or V+ is connected.  

27. **Fit the battery and its door**  
   Switch off. Turn the robot on its back.  
   Bring the connector and the balance plug out of the bay and plug both into the battery.  
   Lay the battery in the tray against the tail end, with a thin strip of foam on top, and the plugs in front of the stop.  
   Hook the door's tongue in at the tail end, swing it shut and add the M3 × 10 mm screw. Don't force it over a wire.  

28. **Calibrate it off the ground**  
   Rest the trunk's edges on two blocks, with the legs hanging free and fingers clear. USB stays unplugged.  
   Switch on. The legs should stay limp. Switch off at once if a servo buzzes hard or anything gets hot.  
   Join the robot's Wi-Fi with your phone, open `http://192.168.4.1` and open Setup. Type `help` for the commands.  
   **Direction:** send `test 0`. That servo goes to its middle, then turns 10 degrees and back, and the text says which way it should go. If it goes the other way, send `dir 0`. Repeat for 0 to 11. If every one is wrong, send `flip` instead.  
   **Scale:** hold an angle gauge to a thigh, then compare its middle with `test 1 -30`. If it turns by some angle A instead of 30, send `scale` with the old value (11.1) times 30, divided by A. If it turns too far, the number gets smaller. Repeat the test.  
   **Middle:** test each joint again and shift it with `trim`, such as `trim 5 40`, until its middle matches the standing pose (swing 12° outward, hip 37.5°, knee 73°).  
   Send `show` to see the values, then `save`. Walking stays locked until you do.  
   Send `stand`, then hold Forward and watch the legs step in the air. Pull each leg's fuse with the power off, and check that only that leg goes limp.  

29. **Close the back**  
   Switch off. Lead the cables over the battery bay's roof, clear of the regulator and the servos.  
   Lower the cover by hand first. If it doesn't sit down freely, stop and move the cable that's in the way.  
   Drive four M3 × 14 mm screws down the wells in the cover.  

30. **Check the heat with the back on**  
   Let it stand and shift its weight for 10 minutes on a hard floor, while you watch.  
   Switch off, take off the back and feel the regulator, fuses and battery.  
   If any is too hot to keep a finger on, or the battery is more than warm, stop and find out why.  
   Keep the slots in the belly, side and back clear.  

31. **Let it walk**  
   Set it on a hard floor with a clear 1 m around it, never on a table. Hold it lightly by the trunk and tap Stand up, since the legs jump to their places.  
   Hold Forward for a second, then let go. Letting go stops it, and so does losing the connection. Try Back, Left and Right the same way.  
   If it falls, tap Limp, which turns every servo off. Expect to tune it: the walk has only run in simulation. `STRIDE`, `LIFT` and `PERIOD` in [`gait.h`](firmware/walker/gait.h) are the first values to try, in small steps.  
   It stops walking forward when something is closer than about 17 cm ahead. It sees nothing beside or behind it, and no drop such as a stair.  
   When the alarm sounds, stop and switch off. The cutoff board is only a backup.  
   Take the battery out by its door to store or charge it. Never charge it inside the robot or alone, or if it's swollen or below 3 V per cell.  
   It isn't a toy for young children.
