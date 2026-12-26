// Finished opening in world metres, shared by the scissor and seated capture.
import { bedroom } from '../bedroomLayout.js'

// The bedroom doorway starts behind the chair's full swivel circle.
// No ray from that circle to the glass can pass through the doorway.
export const deskWindowRight = bedroom.left + .05
export const windowBounds = { left: -3.5, right: bedroom.right + .05, bottom: -.04, top: 2.95 }
