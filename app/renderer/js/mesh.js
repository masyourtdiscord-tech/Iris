// Image warping for the free transform: perspective (homography) and warp (cubic Bezier patch with 4x4 control points).
// The image is cut into a grid of triangles; each triangle is drawn with its own affine transform and a clip.

// square (0..1) to quad mapping (Heckbert). q = [[x,y] top-left, top-right, bottom-right, bottom-left]
export function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q; const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let a, b, c, d, e, f, g = 0, h = 0;
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) { a = x1 - x0; b = x3 - x0; c = x0; d = y1 - y0; e = y3 - y0; f = y0; }
  else { const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1 || 1e-9; g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den;
    a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0; d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0; }
  /* a quad folded through itself puts w = 0 on the fold line: the divisor keeps its sign but never gets closer to 0 than 1e-6, so no point becomes Infinity / NaN */
  return (u, v) => { let w = g * u + h * v + 1; if (Math.abs(w) < 1e-6) w = w < 0 ? -1e-6 : 1e-6; return [(a * u + b * v + c) / w, (d * u + e * v + f) / w]; };
}
const bern = (t) => { const s = 1 - t; return [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; };
// P: 16 points row-major (4 rows of 4), each [x,y]
export function bezierPatch(P) { return (u, v) => { const bu = bern(u), bv = bern(v); let x = 0, y = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const w = bu[i] * bv[j], p = P[j * 4 + i]; x += w * p[0]; y += w * p[1]; } return [x, y]; }; }
export function gridFromQuad(q) { const P = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) P.push(bilerp(q, i / 3, j / 3)); return P; }
function bilerp(q, u, v) { const top = [q[0][0] + (q[1][0] - q[0][0]) * u, q[0][1] + (q[1][1] - q[0][1]) * u], bot = [q[3][0] + (q[2][0] - q[3][0]) * u, q[3][1] + (q[2][1] - q[3][1]) * u]; return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v]; }

function drawTri(g, img, s0, s1, s2, d0, d1, d2) {
  const den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]); if (Math.abs(den) < 1e-9) return;
  const a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / den, c = ((d2[0] - d0[0]) * (s1[0] - s0[0]) - (d1[0] - d0[0]) * (s2[0] - s0[0])) / den;
  const b = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / den, d = ((d2[1] - d0[1]) * (s1[0] - s0[0]) - (d1[1] - d0[1]) * (s2[0] - s0[0])) / den;
  const e = d0[0] - a * s0[0] - c * s0[1], f = d0[1] - b * s0[0] - d * s0[1];
  // grow the clip triangle a little so neighbouring triangles overlap (no hairline seams)
  const cx = (d0[0] + d1[0] + d2[0]) / 3, cy = (d0[1] + d1[1] + d2[1]) / 3, grow = (p) => { const dx = p[0] - cx, dy = p[1] - cy, l = Math.hypot(dx, dy) || 1; return [p[0] + dx / l * 0.7, p[1] + dy / l * 0.7]; };
  const [q0, q1, q2] = [grow(d0), grow(d1), grow(d2)];
  g.save(); g.beginPath(); g.moveTo(q0[0], q0[1]); g.lineTo(q1[0], q1[1]); g.lineTo(q2[0], q2[1]); g.closePath(); g.clip(); g.transform(a, b, c, d, e, f); g.drawImage(img, 0, 0); g.restore();
}
// map(u, v) -> [x, y] in target coordinates for u, v in 0..1 over the image
export function drawMesh(g, img, map, N = 16) {
  const W = img.width, H = img.height, pts = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pts.push(map(i / N, j / N));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const s00 = [i / N * W, j / N * H], s10 = [(i + 1) / N * W, j / N * H], s01 = [i / N * W, (j + 1) / N * H], s11 = [(i + 1) / N * W, (j + 1) / N * H];
    const d00 = pts[j * (N + 1) + i], d10 = pts[j * (N + 1) + i + 1], d01 = pts[(j + 1) * (N + 1) + i], d11 = pts[(j + 1) * (N + 1) + i + 1];
    drawTri(g, img, s00, s10, s11, d00, d10, d11); drawTri(g, img, s00, s11, s01, d00, d11, d01);
  }
}
