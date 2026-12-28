# Neural Flight Lab — watch a network learn to balance and fly

**Early development.** A small neural network learns, live in the browser, to swing up and balance an inverted
pendulum on a cart, to balance a double pendulum, and to take off and hold an airplane at a target altitude.

## How it learns

Imitation, not reinforcement learning. The network drives the simulation, a hand-designed teacher controller marks the
correct action in every state it visits, and backpropagation (Adam) reduces the squared gap. For the first 15 epochs
the teacher steers the practice runs; after that the network does, so it learns to recover from its own mistakes. The
error jumps at that hand-over.

- Network: 5 inputs (6 for the double pendulum), two hidden layers of 8 (tanh), 1 output (cart speed) or 2 (elevator, throttle).
- One epoch: 600 simulated steps, then 60 minibatches of 64.
- Pendulum teacher: energy pumping while the pole is low, pole placement when it is high.
- Double pendulum teacher: a linear-quadratic regulator, solved from the simulator when it is first needed. It balances
  near upright only; there is no swing-up.
- Airplane teacher: altitude error → climb rate → pitch → elevator; throttle holds airspeed.

## The network as a PID

`src/control.js` measures the slope of the trained network at its operating point (pole upright, or level flight) and
writes it as P and D gains. The page flies those gains on their own, shows where they stop matching the network, and
can add an I term, which a network without memory cannot have. **Compare** gives the network, the teacher and the PID
the same disturbance and noise and scores them; **Robustness** changes tilt or climb, pole length or mass, delay,
noise and wind one at a time.

## What it is not

The airplane is a simplified side-view model (lift, drag, stall, pitch, thrust, ground contact) of an 850 kg light
aircraft. It does not turn or bank and is not an engineering-grade flight simulator. The network copies a good
controller; it does not discover its own strategy.

## Files

- `src/core.js` — physics, teachers, network and trainer; no DOM.
- `src/checkpoints.js` — weights saved during one training run, for **Load trained** and the epoch slider.
- `src/control.js` — gains, PID controller, conditions, tests and scores; no DOM.
- `app.js` — the page.

## Tests

```
node neural-flight-lab/tests/core.test.js
node neural-flight-lab/tests/control.test.js
node neural-flight-lab/tests/release.test.js
```

## Info bubbles

Rest the pointer on a section, or press its **i**, for a short explanation with a link to the matching part of
`about.html`. The texts are in `src/info.js`; the release test checks that every section has one and that every link
has a target.
