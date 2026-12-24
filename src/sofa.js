// The reclining rig uses local +X toward the window and +Z toward the room.
export const sofaPose = { x: -2.704, y: 0.562, z: 2.305, yaw: Math.PI / 2, incline: 0.37 }

// Shared by the tabby and the petting hand, in the reclining rig's hip frame.
export const lap = { x: 0.21, y: 0.194, z: -0.022 }
export const chestCat = {
  x: sofaPose.x + lap.z,
  y: sofaPose.y + lap.y,
  z: sofaPose.z - lap.x,
  yaw: Math.PI,
  pitch: -sofaPose.incline,
}
