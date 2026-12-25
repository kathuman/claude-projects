partdown 3
assembly "Two-color bar" {
  use white = part("bar_white.part")
  use black = part("bar_black.part")
  use axle = part("axle.part")
  joint face = fixed(white.base, black.base, same_way: true)
  joint rod = fixed(white.axle, axle.middle, same_way: true)
}
