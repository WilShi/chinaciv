// China Albers projection shared with pipeline/core/geo.py. Historical points use modern
// geographic coordinates only as a reference; they do not imply unchanged historical borders.
const R = 6371.0088, rad = Math.PI / 180;
export function albers(lon, lat, { lat0 = 35, lat1 = 25, lat2 = 47, lon0 = 105 } = {}) {
  const p0 = lat0 * rad, p1 = lat1 * rad, p2 = lat2 * rad;
  const n = (Math.sin(p1) + Math.sin(p2)) / 2, c = Math.cos(p1) ** 2 + 2 * n * Math.sin(p1);
  const rho0 = R * Math.sqrt(c - 2 * n * Math.sin(p0)) / n;
  const rho = R * Math.sqrt(c - 2 * n * Math.sin(lat * rad)) / n;
  const theta = n * (lon - lon0) * rad;
  return [rho * Math.sin(theta), rho0 - rho * Math.cos(theta)];
}
export function project(lon, lat, projection) {
  const [x, y] = albers(lon, lat, projection);
  return [x - projection.min_x + projection.margin, projection.max_y - y + projection.margin];
}
