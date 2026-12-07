# Fizix roadmap

Fizix is a sketching tool first: draw a build idea (starting with the rubber band crossbows), load it, run it, read the numbers. SAM is an optional test dummy, never placed by default. The game ("Vector? Hardly Know 'Er!", see GAME.md) comes after the tool.

## Done
- Statics and dynamics: rods, spars, boards, I-beams, pipes, rope, cable, elastic, spring; pins, rollers, rails; breaking members.
- Rotating bodies: wheels, pulleys, winches, gears, belts, motors.
- Contacts with friction from a materials table (μ, density, ground surfaces, PLA/PETG/ABS/TPU).
- Magnets (permanent poles).
- SAM: walk, run, knockout, resizable (square-cube: small SAM shrugs off bigger falls in his own heights).

## Phase 1: sketching the crossbow (next)
- Readouts: stored energy per elastic and spring, kinetic energy, speed, launch angle.
- Release: a catch/trigger that lets go on Play or on a key, so a bolt leaves the string.
- Projectiles: free bodies with trajectory trace, range and apex markers.
- Elastic force curves: real rubber is not linear; band presets (size, count, stretch-to-break).
- Air: drag (quadratic, Cd and area per body), so bolts slow and fall short of the vacuum arc.
- Measure tool: distances, angles, and a graph panel (force vs draw, speed vs time).
- Rigid bodies with shape (polygons from members) so a bolt is one body, not two nodes.

## Phase 2: fluids and air
- Fluid regions: water, oil, air; density and viscosity.
- Buoyancy, drag, lift on plates and wings, wind fields.
- Pressure: sealed volumes, pistons, pneumatics, hydraulics.

## Phase 3: heat and fire
- Temperature per body, conduction, heat from friction.
- Thermal expansion, melting (ice to water), flammable materials and burning.

## Phase 4: electricity and magnetism
- Circuits: batteries, wires, resistors, switches, lamps, motors driven by current.
- Electromagnets and solenoids from current; induced current from moving magnets.

## Phase 5: particles and odd matter
- Granular particles: sand, snow, gravel piles with angle of repose.
- Non-Newtonian fluids: Bingham plastics (toothpaste, mud), shear-thickening (oobleck), shear-thinning.

## Far off
- Orbital mode: point-mass gravity, planets, satellites, curved ground.
- 3D.

## Then: the game
- SAM uses machines (GAME.md).
- Level maker in PEEN: friends build levels to challenge each other. A level can only be published after its maker has beaten it (the run is recorded and replayed as proof).
