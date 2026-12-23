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
/** Where a model's dish sends from, with the model fitted in a ball of radius one and turned so that y points at the Earth. The rest send from their middle. */
export const DISH: Record<string, [number, number, number]> = {
  voyager: [0, -0.14, -0.4],
  juno: [-0.21, 0.16, 0],
  generic: [0, 0.17, -0.21],
};
