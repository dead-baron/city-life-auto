// Game numbers the page itself reads before it is in the city (the HUD, the explosions and lights it predicts, the
// Ferris wheel, the skills' bonuses - client/main.js, hud.js, interiors.js; shared/explosions.js, lights.js, rides.js,
// skills.js): kept out of shared/rules.js so the page doesn't download all of it (30 KB gzipped, 2026-10-26).
// shared/rules.js re-exports every one, so it stays the one place to import game numbers from; each keeps its note
// there too.
// A helicopter's rotor wash on what's under it - the rings and spray on water, the grass bent flat (the owner, 11-06: "should
// only be happening when closer to the water or ground"): full with the skids within FULL px of the surface (1.5 m), easing
// off (a smoothstep) to nothing at TOP px (8 m - about one and a half rotor spans: the Skylark's rotor is 152 px across, and
// a real helicopter's downwash dies away within one to two). The ceiling is 1,000 px (31 m). A plane: only on the ground (its
// propeller's blast) - nothing once it's AIR_UP px up (shared/flight.js FLY.AIRBORNE).
export const ROTOR_WASH = { FULL: 48, TOP: 256 }, AIR_UP = 6;
export function washK(above) {
  const a = above > 0 ? above : 0;
  if (a <= ROTOR_WASH.FULL) return 1;
  if (a >= ROTOR_WASH.TOP) return 0;
  const t = (ROTOR_WASH.TOP - a) / (ROTOR_WASH.TOP - ROTOR_WASH.FULL);
  return t * t * (3 - 2 * t);
}
export const NPC_CRITICAL = 0.3;        // below this share of health people bleed; NPCs stop fighting and limp off
export const TANKER_BLAST = { r: 330, dmg: 160 };
export const EXPLOSIVES_BLAST = { r: 200, dmg: 110, per: 30, max: 410 };   // a crate, + per crate
export const CALM_PROMPT_S = 4;         // sitting by a fire this long without touching anything: its prompt fades...
export const CALM_HUD_S = 20;           // ...and this long, the whole HUD, for the scene (task #375)
export const PROMPT_FADE_S = 3;         // an action's prompt ("Into the lobby") this long after it comes up, then it fades - the touch button stays lit (the owner, 11-04)
export const FERRIS_S = 40;             // one turn of the wheel (it turns all the time)
export const POLICE_ARMORY = ['service', 'prifle', 'psniper', 'passault', 'pshotgun']; // department weapons in the HQ armory
export const BATTERY_S = 1800;             // a set of batteries: half an hour switched on (a light lasts a little more or less by its kind)
export const FLARE_S = 60;                 // a road flare burns about a minute
export const GLOWSTICK_S = 240;            // a glow stick glows a few minutes
export const SAFETY_CONFIRM_S = 4;
export const SKILL = {
  max: 10, top: 0.15, perLevel: 25,
  act: {
    brawl: { skill: 'strength', xp: 1, cap: 20, name: 'landing blows' },
    haul: { skill: 'strength', xp: 3, cap: 15, name: 'carrying crates' },
    run: { skill: 'stamina', xp: 0.5, cap: 20, name: 'sprinting' },
    swim: { skill: 'swimming', xp: 0.5, cap: 25, name: 'swimming' },
    drive: { skill: 'driving', xp: 4, cap: 20, name: 'driving' },
    race: { skill: 'driving', xp: 10, cap: 20, name: 'racing' },
    shoot: { skill: 'shooting', xp: 1, cap: 20, name: 'hitting what you aim at' },
    sleep: { skill: 'constitution', xp: 15, cap: 15, name: 'a night in your own bed' },
    meal: { skill: 'constitution', xp: 8, cap: 16, name: 'home-cooked meals' },
    campfire: { skill: 'constitution', xp: 0.2, cap: 10, name: 'sitting by a campfire' },
    pushups: { skill: 'strength', xp: 1, cap: 15, name: 'push-ups' },
    situps: { skill: 'stamina', xp: 1, cap: 15, name: 'sit-ups' },
    bike: { skill: 'stamina', xp: 1, cap: 15, name: 'the exercise bike at home' },
  },
};
export const HOSE_LEN = 420;          // a firefighter's hose reaches this far from the engine (FIRE.hose.len; the touch fire button shows the hose near it)
// Report a bug (the owner, 11-14: the pause list and the phone - client/bugreport.js, server/bugreports.js): what happened
// in up to text characters; the screenshot at most shotW px wide and shotKb KB (WebP, else JPEG); perPlayer reports in
// perMin minutes a player and perHour an hour from everyone; the server keeps the newest keep reports and keepMb MB of
// their pictures. kinds: the quick picks (a pad has no keys to type with - one of these is enough to send).
// Shared photos (server/photos.js, client/director.js Share; the owner's yes of 11-28): the picture's size (KB, the page
// shrinks it to shotW px across, JPEG), photos a player an hour, an hour from everyone, a caption's letters
export const PHOTO = { shotW: 1600, shotKb: 900, perPlayer: 6, perHour: 120, note: 80 };
export const BUG_REPORT = {
  text: 1000, shotW: 960, shotKb: 250, perPlayer: 3, perMin: 10, perHour: 30, keep: 500, keepMb: 200,
  kinds: [['stuck', 'Stuck'], ['graphics', 'Graphics'], ['crash', 'Crash or freeze'], ['controls', 'Controls'], ['other', 'Something else']],
};
