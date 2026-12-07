# Vector? Hardly Know 'Er! (game notes, not built yet)

## Core loop
SAM (Subject for Anomaly Modeling) walks toward a goal flag and automatically "uses" whatever the player built. He never judges whether it works; the physics does. A one-wheel skateboard tips, a rope tied to nothing comes with him, and the player learns by watching SAM fail.

- Affordances per part: rope = climb, board on wheels = ride, lever end = push, crank = turn, ladder = climb, seesaw = jump on.
- His hardiness (survives a fall of about 1.9x his height) makes "land SAM safely" a puzzle type.
- Puzzle shapes: get across (gap, cliff, water), get up (rope, pulley, counterweight, catapult), outrun (boulder), budget (part or cost limit, plus a "SAM survived" star).
- Needed in the engine: grab and hold, ride, climb, goal flag, behaviour rules.

## Naming
- Levels are "Use Cases"; a failed attempt is a "SAM-ple".
- Level names: Free SAMple (tutorial), SAMple Pleasures (first ride), Play It Again SAM, SAMsonite (carry a load), Uncle SAM Wants You (To Cross This Gap), SAMsara (climb and fall loop), Open SAMe (gate), SAMurai Drop, Yosemite SAM (cliff), SAM Francisco (suspension bridge), SAMple Size of One (one plank), Hoover SAM (dam, needs fluids), SAMwise Decisions (boulder), Green Eggs and SAM (dropped on), SAMbuca Flambe (fire), SAMe Time Next Week (daily), Ma'am, That's SAM (KO cutscene), SAMple Rate (speedrun).

## Level maker
Like a physics level maker: anyone in PEEN can build a level (terrain, goal, parts budget, locked pieces) and challenge friends. A level can be published only after its maker beats it; the winning run is saved and can be replayed as proof. Leaderboards per level: fewest parts, cheapest, fastest, SAM unharmed.
