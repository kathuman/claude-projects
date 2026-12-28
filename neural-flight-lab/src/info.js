// Neural Flight Lab — what each section's info bubble says. [title, text, section of about.html]; a text may differ
// between the two simulations: { pend, plane }.
export const INFO = {
  simulation: ["Simulation", "Choose what the network has to learn: keep a pole upright on a moving cart, or take off and hold an airplane at an altitude.", "simulation"],
  training: ["Training", "Train from zero starts with random weights and learns while you watch. Load trained skips to a finished network. Keep training continues from the newest one.", "training"],
  history: ["Epoch shown", "Every version of the network is kept. Drag back to put an earlier one in control and see what it could not do yet.", "history"],
  control: ["Who is in control", "The network is the learner. The teacher is the hand-designed controller it copies. Choose You to try it yourself.", "control"],
  run: ["Run", { pend: "Push the pole to test how well the controller recovers. Restart puts the pole back to hanging straight down.", plane: "Send an upward gust to test how well the controller recovers. Restart puts the airplane back on the runway." }, "run"],
  altitude: ["Target altitude", "The height the airplane should hold. The network never saw your exact choice: it reads only how far it is from the target.", "altitude"],
  speed: ["Speed", "Runs the simulation and the training 1, 2 or 4 times as fast. The physics steps stay the same size, so the motion does not change.", "speed"],
  view: ["Live view", { pend: "The cart can only drive left and right, up to 300 cm each way. The network has to swing the pole up and balance it. Tap a side to shove the pole.", plane: "A side view of the flight. The scale on the left is altitude and the ruler below is distance, in metres. Drag the dashed line to move the target." }, "view"],
  epoch: ["Epoch", "One round of learning: 600 new simulation steps to learn from, then 60 small corrections to the weights.", "epoch"],
  time: ["Run time", "Simulated seconds since this attempt began. While training, a new attempt starts regularly so you can compare them.", "time"],
  error: ["Training error", "How far the network's answers are from the teacher's, squared and averaged. Zero would be a perfect copy.", "error"],
  match: ["Decision match", "The share of the decision map where the network's answer is close to the teacher's. It counts situations the network rarely meets, so it can stay low even when control is good.", "match"],
  network: ["Network", "Readings enter on the left and the action leaves on the right. Line thickness is the size of a weight. Nodes light up as they become active.", "network"],
  output: ["Output", { pend: "The cart speed the network asks for, over the last 6 seconds. The dotted line is what the teacher would have asked for in the same situation.", plane: "The elevator and throttle the network asks for, over the last 6 seconds. The dotted lines are what the teacher would have asked for." }, "output"],
  curve: ["Training error by epoch", "The error after every epoch, on a scale where each line is ten times smaller. The yellow marker is the epoch you are looking at.", "error"],
  map: ["Decision map", { pend: "Every spot is one situation: a pole angle and a swing speed. The colour is what the network would do there. Learning makes the left map look like the right one.", plane: "Every spot is one situation: a distance to the target and a climb rate. The colour is what the network would do there. Learning makes the left map look like the right one." }, "map"],
};
