/** Which spacecraft have a NASA model. Kept apart so the panel doesn't pull in the whole Solar System view. */
export const CRAFT_MODEL: Record<string, string> = {
  'voyager-1': 'voyager',
  'voyager-2': 'voyager',
  juno: 'juno',
  'parker-solar-probe': 'parker',
  webb: 'webb',
  'pioneer-10': 'pioneer',
  'pioneer-11': 'pioneer',
  cassini: 'cassini',
  galileo: 'galileo',
};
