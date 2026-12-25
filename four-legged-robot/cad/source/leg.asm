partdown 3
assembly "Leg" {
  // A left leg. A front leg has rear = 0; a rear leg turns its hip bracket around.
  param rear: count = 0 in 0..1
  // why: legs rest leaning outward, since upright ones stood too narrow and tipped over
  param lean = 12 deg in 0..20 deg "Outward lean at rest"
  let swing_rest = [lean, -lean][rear]
  let swing_low = [-20 deg, -32 deg][rear]
  let swing_high = [32 deg, 20 deg][rear]
  use swing_servo = part("servo.part")
  use bracket = part("coxa.part", rear: rear)
  use swing_horn = part("horn.part")
  use hip_servo = part("servo.part")
  use thigh = part("thigh.part")
  use hip_horn = part("horn.part")
  use hip_cap = part("hip_cap.part")
  use knee_servo = part("servo.part")
  use knee_cap = part("knee_cap.part")
  use shin = part("shin.part")
  use knee_horn = part("horn.part")
  use foot = part("foot.part")

  joint swing = revolute(swing_servo.shaft, bracket.roll, same_way: true, limit: swing_low..swing_high, at: swing_rest, motor: swing_servo)
  joint swing_horn_fit = fixed(bracket.horn, swing_horn.seat, same_way: true)
  joint hip_servo_fit = fixed(bracket.hip, hip_servo.shaft, same_way: true)
  joint hip = revolute(hip_servo.shaft, thigh.hip, same_way: true, limit: -10..55 deg, at: 37.5 deg, motor: hip_servo)
  joint hip_horn_fit = fixed(thigh.hip, hip_horn.seat, same_way: true)
  joint hip_cap_fit = fixed(thigh.outer, hip_cap.seat, same_way: true)
  joint knee_servo_fit = fixed(thigh.knee, knee_servo.shaft, same_way: true)
  joint knee_cap_fit = fixed(thigh.knee_outer, knee_cap.seat, same_way: true)
  joint knee = revolute(knee_servo.shaft, shin.knee, same_way: true, limit: 20..115 deg, at: 73 deg, motor: knee_servo)
  joint knee_horn_fit = fixed(shin.knee, knee_horn.seat, same_way: true)
  joint foot_fit = fixed(shin.foot, foot.center, same_way: true)
}
