/** Everything you may want to change without touching the rest of the code. */
export const CONFIG = {
  /**
   * Where orbits come from.
   *  'static'    files in ./data, put there by .github/workflows/deploy.yml each time it runs
   *  'celestrak' straight from celestrak.org in the visitor's browser
   *  'auto'      static files if they are less than a day old, otherwise CelesTrak, otherwise whatever is cached
   */
  orbitSource: 'auto' as 'static' | 'celestrak' | 'auto',
  staticPath: './data/',
  celestrak: 'https://celestrak.org',
  /**
   * The newest daily picture of the Earth. A copy sits in ./tex, renewed by .github/workflows/deploy.yml. With `live` on, a visitor's
   * browser also asks NASA for yesterday's picture when the copy is older.
   */
  earthToday: './tex/today.json',
  earthLive: true,
  gibs: 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&STYLES=&FORMAT=image/jpeg&CRS=EPSG:4326&BBOX=-90,-180,90,180&LAYERS=VIIRS_NOAA20_CorrectedReflectance_TrueColor',
  /** Sharper land and clouds, asked for square by square as someone zooms in. The clouds are the day our own cloud picture was taken. */
  tiles: 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/',
  tilesLand: 'BlueMarble_NextGeneration/default/500m',
  tilesCloud: 'MODIS_Terra_CorrectedReflectance_TrueColor/default/2001-07-29/250m',
  /** Boundary file: TopoJSON with NAME, NAME_LONG, ADM0_A3, LABEL_X, LABEL_Y. Default: Natural Earth, India point of view. */
  borders: './borders/world-ind.json',
  cities: './borders/cities.json',
  /** Three-letter code of a country to open on, or '' for the whole Earth. */
  startCountry: '',
  nearbyKm: 500,
  minElevation: 10,
  orbitMaxAgeMs: 2 * 3600e3,
  satcatMaxAgeMs: 24 * 3600e3,
  /** How far the clock may leave the present: near the Earth, where orbits age quickly, and in the Solar System, where they do not. */
  timeRangeMs: 3 * 86400e3,
  spaceRangeMs: 50 * 365.25 * 86400e3,
  birthRangeMs: 120 * 365.25 * 86400e3,
};
