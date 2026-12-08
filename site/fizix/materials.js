// Materials: friction and density. mu is a rough dry coefficient against a
// like surface; two materials meet at the geometric mean, which lands close
// to handbook pairs (rubber on concrete ~0.8, rubber on ice ~0.17, steel on
// wood ~0.45). rho is g/cm³; members of a material weigh in proportion.
// ground: offered as a ground surface. print: a 3D-printing filament.
// E: stiffness (Young's modulus) in N/cm² (1 MPa = 100), for flat springs.
export const MATERIALS = {
  concrete: { label: 'Concrete', mu: 0.7,  rho: 2.4,  color: '#b8c0c8', ground: true, E: 3e+06 },
  grass:    { label: 'Grass',    mu: 0.35, rho: 1.0,  color: '#7fcf6a', ground: true, E: 1000 },
  sand:     { label: 'Sand',     mu: 0.55, rho: 1.6,  color: '#e2c88a', ground: true, E: 1000 },
  mud:      { label: 'Mud',      mu: 0.2,  rho: 1.7,  color: '#9a7b55', ground: true, E: 100 },
  ice:      { label: 'Ice',      mu: 0.03, rho: 0.92, color: '#bfe8ff', ground: true, E: 900000 },
  wood:     { label: 'Wood',     mu: 0.45, rho: 0.6,  color: '#d9b27a', ground: true, E: 1.1e+06 },
  steel:    { label: 'Steel',    mu: 0.45, rho: 7.85, color: '#b8c4cf', ground: true, E: 2e+07 },
  stone:    { label: 'Stone',    mu: 0.6,  rho: 2.6,  color: '#a9a49b', E: 5e+06 },
  rubber:   { label: 'Rubber',   mu: 1.0,  rho: 1.2,  color: '#5a5f66', E: 200 },
  flesh:    { label: 'SAM',      mu: 0.6,  rho: 1.0,  color: '#ffffff', E: 100 },
  glass:    { label: 'Glass',    mu: 0.4,  rho: 2.5,  color: '#cfefff', E: 7e+06 },
  teflon:   { label: 'Teflon',   mu: 0.05, rho: 2.2,  color: '#f4f4f4', E: 50000 },
  pla:      { label: 'PLA',      mu: 0.4,  rho: 1.24, color: '#ff9fd2', print: true, E: 350000 },
  petg:     { label: 'PETG',     mu: 0.45, rho: 1.27, color: '#7fd4ff', print: true, E: 210000 },
  abs:      { label: 'ABS',      mu: 0.4,  rho: 1.04, color: '#ffd166', print: true, E: 220000 },
  tpu:      { label: 'TPU',      mu: 0.9,  rho: 1.21, color: '#9cff8a', print: true, E: 2600 },
};
export const muOf = (a, b) => Math.sqrt((MATERIALS[a] || MATERIALS.steel).mu * (MATERIALS[b] || MATERIALS.steel).mu);
// What a node is made of when nobody said.
export const nodeMat = (p) => p.mat || (p.fig ? 'flesh' : p.shape === 'boulder' ? 'stone' : p.wheel ? 'rubber' : 'steel');
