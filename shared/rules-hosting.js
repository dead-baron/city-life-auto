// Having people over (12-23; DECISIONS "Life-sim ideas: ... hosting buffs", 11-03, and "The run's questions, decided"
// 11): the numbers of server/systems/hosting.js. Not page start code and in neither hash: the Guide reads it.
//   A host and a guest in the host's home together for afterS s: each leaves the better for it - refreshed (stamina
//   back faster, as after a soak or a coffee) for buffS s, perGuestS more for each guest past the first (`most` of them
//   counted). With spreadAt people or more in the house it is a proper do: everyone is well fed too (the hearty meal's
//   longer health bar). Once a visit; the host's count of guests is kept (profile.hosted).
export const HOST = { afterS: 60, buffS: 600, perGuestS: 120, most: 4, spreadAt: 3 };
export const hostBuffS = (people) => HOST.buffS + HOST.perGuestS * Math.max(0, Math.min(HOST.most, people - 2));
