/** Creature and wayfarer skin tiles live in atlas rows 8–11 (tile indices 128–175; amberwork blocks use 176–182, tonic icons 186–190, the signpost 173, mulch 174, the hatch 175). Shared so the painter and the creature renderer agree. */
export const MOB_TILE = Object.freeze({
  // Mossback: a low grazer carrying a mossy shell.
  mossbackFace: 128, mossbackSkin: 129, mossbackShell: 130, mossbackShellTop: 131,
  // Snuffler: a striped burrower with a long snout.
  snufflerFace: 132, snufflerHide: 133, snufflerSnout: 134,
  // Tuftram: a shaggy horned highland grazer.
  tuftramShorn: 261, loperCoat: 263, loperFace: 264, loperLeg: 265, loperMane: 266, loperPad: 267,
  tuftramFace: 135, tuftramFleece: 136, tuftramHorn: 137, tuftramLeg: 138,
  // Pipwing: a small crested ground bird.
  pipwingFace: 139, pipwingBody: 140, pipwingCrest: 141, pipwingBeak: 142, pipwingLeg: 143,
  // Gloomkin: a hunched dusk creature with lantern eyes.
  gloomkinFace: 144, gloomkinHide: 145, gloomkinBelly: 146,
  // Thornback: a bark-skinned beast that flings its quills.
  thornbackFace: 147, thornbackBark: 148, thornbackQuill: 149,
  // Sporecap: a walking mushroom that swells and bursts.
  sporecapFace: 150, sporecapStem: 151, sporecapCap: 152, sporecapGill: 153,
  // The wayfarer (player).
  wayfarerFace: 154, wayfarerSkin: 155, wayfarerHood: 156, wayfarerTunic: 157, wayfarerTrousers: 158, wayfarerScarf: 159, wayfarerPack: 160,
  mote: 161,
  // Finlet: a small silver fish with an amber back.
  finletFace: 162, finletScale: 163, finletFin: 164,
  peddlerFace: 165, peddlerCoat: 166, peddlerPack: 167, peddlerHat: 168, peddlerRoll: 169,
  armorHide: 170, armorIron: 171, armorDiamond: 172,
  stonewakeBody: 183, stonewakeFace: 184, stonewakeCore: 185,
  // Driftling: a soft bell that hangs in the Gloam's air, trailing ribbons.
  driftlingBell: 315, driftlingFace: 316, driftlingRibbon: 317,
  // Squall: a dark ray of the Gloam's air, pale underneath, with a whip of a tail.
  squallBack: 320, squallBelly: 321, squallFace: 322,
  // Paddleback: a domed sea-green shell over sandy skin, rowing along the sea bed.
  paddlebackShell: 327, paddlebackSkin: 328, paddlebackFace: 329,
  // Stiltwader: slate-grey plumage, a white face with a long amber bill, and legs like reeds.
  stiltwaderPlume: 335, stiltwaderFace: 336, stiltwaderLeg: 337, stiltwaderWing: 338,
});
