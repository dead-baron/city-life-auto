// Onto the freeway's ramps (12-31; players' reports from the soft beta: "the freeway - big vehicles cannot get on"). The upper part
// of a ramp stands on an embankment that is solid at ground level (map.lvl0Block), and a vehicle counts as on the ground until
// its middle is GROUND_Z up the slope - with its nose by then in the embankment: on the live world an ordinary car was stopped
// dead on 9 ramps of 50, a semi on 24, a bus or a fire engine on 32. So a vehicle already lifted by a ramp's foot - its lz over
// nothing, not yet over GROUND_Z - is stepped with no embankment: the ramp is what it stands on. One beside the ramp is at
// 0 and meets the embankment as ever.
// (The pillars that hold it up stand under it too: coming down, a bus's back end met one with its nose on the street.)
// Asked by the server's step and the page's guess alike (server/systems/vehicles.js, client/main.js). It stands here, and not in
// shared/physics.js collideVehicleTiles where it belongs, because that file is in the world's hash: it goes there with the
// next world update.
import { GROUND_Z } from './levels.js';
const NONE = new Map();
// what is under a ramp off the map for this one step -> to be handed to rampBack after it, or null
export function rampFoot(map, s) {
  const z = s.lz || 0;
  if (z <= 0.02 || z > GROUND_Z || (!map.lvl0Block && !map.levels)) return null;
  const was = [map.lvl0Block, map.solidProps];
  map.lvl0Block = null; map.solidProps = NONE;
  return was;
}
export function rampBack(map, was) { map.lvl0Block = was[0]; map.solidProps = was[1]; }
