// What things are called on the screen, and where the camera stands for each assembly.
export const BRAND = 'OPUS';
/** The model says Lane and Ramp hooks, teams say indexer and climber. */
export const say = s => s.replace(/^Lane\b/, 'Indexer').replace(/\/Lane\b/g, '/Indexer').replace(/^Ramp hooks\b/, 'Climber');
export const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const ASSEMBLIES = [
  { sub: 'Drivetrain', view: [-38, 30] },
  { sub: 'Chassis', view: [-38, 34] },
  { sub: 'Bumpers', view: [-38, 26] },
  { sub: 'Intake', view: [-32, 22] },
  { sub: 'Indexer', view: [-46, 22] },
  { sub: 'Shooter', view: [-52, 16] },
  { sub: 'Hood', view: [-142, 18] },
  { sub: 'Climber', view: [-38, 30] },
  { sub: 'Electrical', view: [-52, 40] },
  { sub: 'Wiring', view: [-52, 46] },
];
export const VIEWS = [['exploded', 'Exploded'], ['section', 'Section'], ['electronics', 'Electronics'], ['power-train', 'Power train'], ['match-cycle', 'Match cycle'], ['positions', 'Positions'], ['parts', 'Parts list'], ['rules', 'Rule checks']];
/** Addresses from before: #panel=... */
export const OLD = { explode: 'exploded', wires: 'electronics', train: 'power-train', section: 'section', states: 'positions', limits: 'rules', bom: 'parts', rules: 'rules', cycle: 'match-cycle', parts: '', overview: '', tour: '' };
/** Motor stages: belts by name, then the motor to moving part ratio. */
export const STAGES = [
  { name: 'Drive', motor: /^Drive Kraken/, parts: /^(Wheel (FL|FR|RL|RR)$|Drive Kraken)/, group: /^wheel_/, ratio: d => d.dims.DRIVE_RATIO, spec: '4 Kraken X60' },
  { name: 'Steer', motor: /^Steer Kraken/, parts: /^(Steer Kraken|Steer fork)/, group: /^steer_/, ratio: d => d.dims.STEER_RATIO, spec: '4 Kraken X44' },
  { name: 'Drum', belts: ['fly_l', 'fly_r'], motor: /^Flywheel Kraken/, spec: '2 Kraken X60' },
  { name: 'Kicker', belts: ['kick', 'k_l2'], motor: /^Kicker Kraken/, spec: 'Kraken X44' },
  { name: 'Intake', belts: ['roll', 'l1_r2', 'r2_r1'], motor: /^Roller Kraken/, spec: 'Kraken X60' },
  { name: 'Hood', belts: ['hood'], motor: /^Hood Kraken/, group: /^(pinion|jack|m_hood)$/, ratio: d => Math.abs(d.ratio.m_hood[1]), spec: 'Kraken X44' },
];
