/** Interface colours that must survive the film-like tone curve. Finds the light that comes out as the colour we asked for. */
const IN = [
    [0.59719, 0.35458, 0.04823],
    [0.076, 0.90834, 0.01566],
    [0.0284, 0.13383, 0.83777],
  ],
  OUT = [
    [1.60475, -0.53108, -0.07367],
    [-0.10208, 1.10813, -0.00605],
    [-0.00327, -0.07276, 1.07602],
  ];
type M = number[][];
const mul = (m: M, v: number[]) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
function inv(m: M): M {
  const [[a, b, c], [d, e, f], [g, h, i]] = m,
    D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [
    [(e * i - f * h) / D, (c * h - b * i) / D, (b * f - c * e) / D],
    [(f * g - d * i) / D, (a * i - c * g) / D, (c * d - a * f) / D],
    [(d * h - e * g) / D, (b * g - a * h) / D, (a * e - b * d) / D],
  ];
}
const IIN = inv(IN),
  IOUT = inv(OUT);
const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
const unfit = (y: number) => {
  y = Math.min(0.965, Math.max(0, y));
  const A = y * 0.983729 - 1,
    B = y * 0.432951 - 0.0245786,
    D = y * 0.238081 + 0.000090537;
  return (-B - Math.sqrt(B * B - 4 * A * D)) / (2 * A);
};
export const aces = (c: number[]) =>
  mul(
    OUT,
    mul(
      IN,
      c.map((v) => v / 0.6),
    ).map(fit),
  ).map((v) => Math.min(1, Math.max(0, v)));
/** Linear display colour in, linear scene light out. */
export const light = (c: number[]): [number, number, number] =>
  mul(IIN, mul(IOUT, c).map(unfit)).map((v) => Math.max(0, v * 0.6)) as [number, number, number];
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const hexLight = (h: string) => light([1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)));
