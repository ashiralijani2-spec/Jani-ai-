import React, { useEffect, useRef, useState } from 'react';

type LatLon = [number, number]; // [latDeg, lonDeg]

// Blueprint world continents & major islands in [lat, lon] degree polygons
const WORLD_CONTINENTS: LatLon[][] = [
  // North America
  [
    [70, -162], [71, -156], [69, -135], [70, -118], [73, -95], [68, -82],
    [62, -75], [58, -64], [52, -56], [47, -60], [44, -66], [41, -70],
    [35, -75], [26, -80], [25, -82], [29, -85], [29, -95], [21, -97],
    [21, -87], [16, -88], [14, -83], [9, -79], [8, -83], [14, -92],
    [19, -104], [24, -107], [31, -114], [23, -110], [32, -117], [38, -123],
    [48, -125], [58, -137], [60, -149], [55, -162], [63, -166], [66, -166]
  ],
  // Greenland
  [
    [78, -72], [82, -32], [76, -19], [70, -22], [60, -44], [65, -53], [73, -57]
  ],
  // South America
  [
    [11, -75], [10, -62], [6, -52], [1, -49], [-5, -35], [-13, -38],
    [-23, -42], [-34, -53], [-41, -64], [-52, -68], [-55, -67], [-50, -75],
    [-38, -73], [-23, -70], [-14, -76], [-5, -81], [2, -79], [8, -77]
  ],
  // Europe + Eurasia West
  [
    [36, -6], [37, -9], [43, -9], [44, -2], [48, -5], [51, 2], [54, 8],
    [57, 8], [55, 12], [59, 5], [64, 10], [70, 20], [71, 28], [68, 40],
    [69, 60], [58, 60], [46, 48], [42, 41], [41, 29], [38, 24], [40, 18],
    [44, 12], [43, 5], [39, 0]
  ],
  // UK & Ireland
  [
    [50, -5], [53, -3], [58, -5], [58, -2], [53, 1], [51, 1]
  ],
  // Africa
  [
    [36, -6], [37, 10], [32, 15], [31, 32], [22, 37], [12, 44], [11, 51],
    [2, 45], [-6, 39], [-15, 40], [-26, 33], [-34, 25], [-34, 18],
    [-22, 14], [-12, 14], [-4, 11], [4, 9], [5, -4], [7, -12], [15, -17],
    [24, -16], [32, -9]
  ],
  // Madagascar
  [
    [-12, 49], [-16, 50], [-25, 47], [-25, 44], [-17, 44]
  ],
  // Asia
  [
    [69, 60], [73, 85], [76, 105], [72, 135], [69, 175], [64, 178],
    [60, 165], [52, 157], [59, 143], [52, 141], [42, 131], [38, 128],
    [35, 129], [39, 121], [31, 122], [23, 117], [20, 107], [12, 109],
    [9, 105], [13, 101], [2, 103], [8, 98], [16, 97], [22, 91],
    [16, 81], [8, 77], [19, 73], [24, 67], [25, 57], [26, 50],
    [14, 49], [13, 44], [29, 34], [36, 36], [41, 29], [46, 48], [58, 60]
  ],
  // Japan
  [
    [31, 131], [35, 137], [38, 141], [44, 145], [43, 140], [37, 136], [33, 130]
  ],
  // Indonesia / Borneo / Sumatra
  [
    [5, 95], [-6, 105], [-8, 115], [-6, 114], [1, 104]
  ],
  [
    [6, 116], [1, 118], [-3, 115], [-2, 110], [3, 110]
  ],
  // Australia
  [
    [-12, 131], [-12, 136], [-15, 136], [-11, 142], [-19, 147],
    [-28, 153], [-37, 150], [-38, 141], [-34, 135], [-32, 126],
    [-34, 115], [-22, 114], [-16, 124]
  ],
  // New Zealand
  [
    [-35, 173], [-39, 178], [-46, 168], [-42, 171]
  ]
];

const TELEMETRY_CITIES: { name: string; lat: number; lon: number }[] = [
  { name: 'KHI', lat: 24.86, lon: 67.0 },
  { name: 'LON', lat: 51.5, lon: -0.12 },
  { name: 'NYC', lat: 40.71, lon: -74.0 },
  { name: 'TYO', lat: 35.68, lon: 139.7 },
  { name: 'SYD', lat: -33.86, lon: 151.2 },
  { name: 'SAO', lat: -23.55, lon: -46.6 }
];

const DEG2RAD = Math.PI / 180;

function project3D(
  latDeg: number,
  lonDeg: number,
  rotLonDeg: number,
  tiltRad: number,
  cx: number,
  cy: number,
  radius: number
): { x: number; y: number; z: number } {
  const lat = latDeg * DEG2RAD;
  const dLon = (lonDeg - rotLonDeg) * DEG2RAD;
  const cosLat = Math.cos(lat);
  const x0 = cosLat * Math.sin(dLon);
  const y0 = Math.sin(lat);
  const z0 = cosLat * Math.cos(dLon);

  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const y = y0 * cosT - z0 * sinT;
  const z = y0 * sinT + z0 * cosT;

  return {
    x: cx + x0 * radius,
    y: cy - y * radius,
    z
  };
}

interface BlueGyroOrbit {
  rxScale: number;
  ryScale: number;
  tiltRad: number;
  speedMult: number;
  lineWidth: number;
  colorFront: string;
  colorBack: string;
  dash: number[];
  nodes: number;
}

const JARVIS_BLUE_ORBITS: BlueGyroOrbit[] = [
  {
    rxScale: 1.24,
    ryScale: 0.42,
    tiltRad: -0.46,
    speedMult: 1.55,
    lineWidth: 0.95,
    colorFront: 'rgba(56, 189, 248, 0.88)',
    colorBack: 'rgba(14, 116, 214, 0.34)',
    dash: [14, 6, 4, 6],
    nodes: 2
  },
  {
    rxScale: 1.32,
    ryScale: 0.48,
    tiltRad: 0.54,
    speedMult: -1.2,
    lineWidth: 1.05,
    colorFront: 'rgba(0, 243, 255, 0.92)',
    colorBack: 'rgba(0, 140, 255, 0.32)',
    dash: [22, 8, 3, 8],
    nodes: 3
  },
  {
    rxScale: 1.28,
    ryScale: 0.34,
    tiltRad: 1.28,
    speedMult: 1.9,
    lineWidth: 0.8,
    colorFront: 'rgba(125, 211, 252, 0.84)',
    colorBack: 'rgba(29, 78, 216, 0.28)',
    dash: [8, 5],
    nodes: 2
  },
  {
    rxScale: 1.38,
    ryScale: 0.56,
    tiltRad: -0.96,
    speedMult: -0.85,
    lineWidth: 0.75,
    colorFront: 'rgba(96, 165, 250, 0.78)',
    colorBack: 'rgba(30, 64, 175, 0.25)',
    dash: [18, 10, 5, 10],
    nodes: 1
  }
];

function drawHalfTiltedOrbit(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  orbit: BlueGyroOrbit,
  angleRad: number,
  frontHalf: boolean,
  active: boolean
) {
  const rx = radius * orbit.rxScale;
  const ry = radius * orbit.ryScale;
  const startAngle = frontHalf ? 0 : Math.PI;
  const endAngle = frontHalf ? Math.PI : Math.PI * 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(orbit.tiltRad);

  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, startAngle, endAngle);
  ctx.setLineDash(orbit.dash);
  ctx.lineDashOffset = -angleRad * orbit.speedMult * 36;
  ctx.strokeStyle = frontHalf ? orbit.colorFront : orbit.colorBack;
  ctx.lineWidth = active ? orbit.lineWidth * 1.15 : orbit.lineWidth;
  if (frontHalf) {
    ctx.shadowColor = '#00b8ff';
    ctx.shadowBlur = active ? 8 : 4;
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;

  // Fine orbiting energy nodes gliding along the 3D tilted blue ring
  for (let n = 0; n < orbit.nodes; n++) {
    const theta = (angleRad * orbit.speedMult + (n * Math.PI * 2) / orbit.nodes) % (Math.PI * 2);
    const normTheta = theta < 0 ? theta + Math.PI * 2 : theta;
    const isFront = normTheta >= 0 && normTheta <= Math.PI;
    if (isFront !== frontHalf) continue;

    const nx = Math.cos(normTheta) * rx;
    const ny = Math.sin(normTheta) * ry;
    ctx.fillStyle = frontHalf ? '#bae6fd' : 'rgba(56, 189, 248, 0.45)';
    if (frontHalf) {
      ctx.shadowColor = '#00f3ff';
      ctx.shadowBlur = 7;
    }
    ctx.beginPath();
    ctx.arc(nx, ny, frontHalf ? 2.1 : 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  ctx.restore();
}

function drawBlueprintEarth(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rotDeg: number,
  pulse: number,
  active: boolean,
  showHudRings: boolean
) {
  ctx.clearRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(w, h) * (showHudRings ? 0.305 : 0.39);
  const tiltRad = 18 * DEG2RAD;
  const angleRad = rotDeg * DEG2RAD;

  // 0. Back-half of 3D JARVIS/Ultron-inspired blue orbital rings (pass BEHIND Earth)
  if (showHudRings) {
    for (const orbit of JARVIS_BLUE_ORBITS) {
      drawHalfTiltedOrbit(ctx, cx, cy, radius, orbit, angleRad, false, active);
    }
  } else {
    // Secondary globe subtle rear orbital arc
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.32);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.24, radius * 0.32, 0, Math.PI, Math.PI * 2);
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -angleRad * 28;
    ctx.strokeStyle = 'rgba(0, 184, 255, 0.35)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  // 1. Ambient atmospheric outer halo
  const haloGrad = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius * 1.34);
  haloGrad.addColorStop(0, active ? 'rgba(0, 243, 255, 0.28)' : 'rgba(0, 195, 255, 0.18)');
  haloGrad.addColorStop(0.65, 'rgba(0, 130, 255, 0.09)');
  haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.34, 0, Math.PI * 2);
  ctx.fill();

  // 2. Sphere ocean body (3D daylight-to-night spherical shading)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  const oceanGrad = ctx.createRadialGradient(
    cx - radius * 0.36,
    cy - radius * 0.36,
    radius * 0.1,
    cx + radius * 0.18,
    cy + radius * 0.22,
    radius * 1.25
  );
  oceanGrad.addColorStop(0, '#0b4b7a');
  oceanGrad.addColorStop(0.45, '#042447');
  oceanGrad.addColorStop(0.85, '#021024');
  oceanGrad.addColorStop(1, '#01060f');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  // 3. Spherical Lat/Lon Blueprint Graticule
  for (let lat = -60; lat <= 60; lat += 30) {
    ctx.beginPath();
    let started = false;
    for (let lon = -180; lon <= 180; lon += 6) {
      const p = project3D(lat, lon, rotDeg, tiltRad, cx, cy, radius);
      if (p.z >= -0.05) {
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      } else {
        started = false;
      }
    }
    ctx.strokeStyle = lat === 0 ? 'rgba(0, 243, 255, 0.38)' : 'rgba(0, 210, 255, 0.20)';
    ctx.lineWidth = lat === 0 ? 1.1 : 0.7;
    ctx.stroke();
  }

  for (let lon = 0; lon < 360; lon += 30) {
    ctx.beginPath();
    let started = false;
    for (let lat = -84; lat <= 84; lat += 6) {
      const p = project3D(lat, lon, rotDeg, tiltRad, cx, cy, radius);
      if (p.z >= -0.05) {
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      } else {
        started = false;
      }
    }
    ctx.strokeStyle = 'rgba(0, 210, 255, 0.18)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  // 4. Back-side translucent blueprint continent wireframe (depth illusion)
  ctx.strokeStyle = 'rgba(0, 184, 255, 0.16)';
  ctx.lineWidth = 0.85;
  for (const poly of WORLD_CONTINENTS) {
    ctx.beginPath();
    let penDown = false;
    for (let i = 0; i <= poly.length; i++) {
      const pt = poly[i % poly.length];
      const p = project3D(pt[0], pt[1], rotDeg, tiltRad, cx, cy, radius);
      if (p.z < 0.02) {
        if (!penDown) {
          ctx.moveTo(p.x, p.y);
          penDown = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      } else {
        penDown = false;
      }
    }
    ctx.stroke();
  }

  // 5. Front-side Blueprint Continents
  for (const poly of WORLD_CONTINENTS) {
    const frontPts: { x: number; y: number; z: number }[] = [];
    let anyFront = false;

    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const steps = 4;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const lat = a[0] + (b[0] - a[0]) * t;
        const lon = a[1] + (b[1] - a[1]) * t;
        const p = project3D(lat, lon, rotDeg, tiltRad, cx, cy, radius);
        if (p.z >= -0.02) anyFront = true;
        frontPts.push(p);
      }
    }
    if (!anyFront) continue;

    const frontCount = frontPts.filter((p) => p.z > 0.02).length;
    if (frontCount >= 2) {
      ctx.beginPath();
      frontPts.forEach((p, idx) => {
        let fx = p.x;
        let fy = p.y;
        if (p.z < 0) {
          const dx = p.x - cx;
          const dy = p.y - cy;
          const len = Math.hypot(dx, dy);
          if (len > 0.001) {
            fx = cx + (dx / len) * radius;
            fy = cy + (dy / len) * radius;
          }
        }
        if (idx === 0) ctx.moveTo(fx, fy);
        else ctx.lineTo(fx, fy);
      });
      ctx.closePath();
      ctx.fillStyle = active ? 'rgba(0, 243, 255, 0.24)' : 'rgba(0, 215, 255, 0.17)';
      ctx.fill();
    }

    ctx.beginPath();
    let penDown = false;
    for (let i = 0; i <= frontPts.length; i++) {
      const p = frontPts[i % frontPts.length];
      if (p.z >= 0) {
        if (!penDown) {
          ctx.moveTo(p.x, p.y);
          penDown = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      } else {
        penDown = false;
      }
    }
    ctx.strokeStyle = active ? '#67f7ff' : '#00f3ff';
    ctx.lineWidth = showHudRings ? 1.4 : 1.1;
    ctx.shadowColor = '#00f3ff';
    ctx.shadowBlur = active ? 8 : 4;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // 6. Telemetry Node Markers on Rotating Earth
  for (const city of TELEMETRY_CITIES) {
    const p = project3D(city.lat, city.lon, rotDeg, tiltRad, cx, cy, radius);
    if (p.z > 0.18) {
      const alpha = Math.min(1, p.z * 1.15);
      const rPulse = 1.8 + Math.sin(pulse * 3 + city.lat) * 0.7;
      ctx.fillStyle = `rgba(125, 249, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rPulse, 0, Math.PI * 2);
      ctx.fill();

      if (showHudRings && p.z > 0.45) {
        ctx.strokeStyle = `rgba(0, 243, 255, ${(alpha * 0.6).toFixed(2)})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rPulse + 2.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // 7. Inner Fresnel atmosphere highlight
  const rimGrad = ctx.createRadialGradient(
    cx - radius * 0.25,
    cy - radius * 0.25,
    radius * 0.62,
    cx,
    cy,
    radius
  );
  rimGrad.addColorStop(0, 'rgba(0, 243, 255, 0)');
  rimGrad.addColorStop(0.75, 'rgba(0, 210, 255, 0.08)');
  rimGrad.addColorStop(1, active ? 'rgba(0, 243, 255, 0.55)' : 'rgba(0, 225, 255, 0.42)');
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Crisp glowing atmospheric horizon ring
  ctx.strokeStyle = active ? 'rgba(110, 250, 255, 0.95)' : 'rgba(0, 243, 255, 0.82)';
  ctx.lineWidth = 1.5;
  ctx.shadowColor = '#00f3ff';
  ctx.shadowBlur = active ? 12 : 7;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;

  if (!showHudRings) {
    // Secondary globe subtle front orbital arc
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.32);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.24, radius * 0.32, 0, 0, Math.PI);
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -angleRad * 28;
    ctx.strokeStyle = 'rgba(0, 243, 255, 0.8)';
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.restore();
    return;
  }

  // 8. Front-half of 3D JARVIS/Ultron-inspired blue orbital rings (wrap IN FRONT of Earth)
  for (const orbit of JARVIS_BLUE_ORBITS) {
    drawHalfTiltedOrbit(ctx, cx, cy, radius, orbit, angleRad, true, active);
  }

  // 9. Fine concentric perimeter blue energy rings hugging the Earth's circumference
  // Ring A: Tight hairline perimeter pulse ring (1.06r)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad * 0.9);
  ctx.strokeStyle = active ? 'rgba(125, 211, 252, 0.85)' : 'rgba(56, 189, 248, 0.58)';
  ctx.lineWidth = 0.8;
  ctx.setLineDash([12, 4, 3, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.06, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Ring B: Fine segmented JARVIS micro-arc ring (1.13r, counter-rotating)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-angleRad * 1.35);
  const segCount = 6;
  for (let s = 0; s < segCount; s++) {
    const a0 = (s * Math.PI * 2) / segCount + 0.1;
    const a1 = a0 + (Math.PI * 2) / segCount - 0.36;
    ctx.strokeStyle = s % 2 === 0 ? 'rgba(0, 243, 255, 0.88)' : 'rgba(59, 130, 246, 0.82)';
    ctx.lineWidth = s % 2 === 0 ? 1.05 : 0.75;
    ctx.shadowColor = '#00b8ff';
    ctx.shadowBlur = active ? 8 : 4;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.13, a0, a1);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  ctx.restore();

  // Ring C: High-density fine filament ring with micro-nodes (1.22r)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad * 0.65);
  ctx.setLineDash([4, 3, 18, 4]);
  ctx.strokeStyle = active ? 'rgba(56, 189, 248, 0.82)' : 'rgba(14, 165, 233, 0.56)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let n = 0; n < 4; n++) {
    const na = (n * Math.PI) / 2;
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.arc(Math.cos(na) * radius * 1.22, Math.sin(na) * radius * 1.22, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Ring D: Outer precision JARVIS blue dial & micro degree ticks (1.42r)
  const outerR = radius * 1.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-angleRad * 0.38);

  ctx.setLineDash([20, 7, 4, 7]);
  ctx.strokeStyle = active ? 'rgba(0, 243, 255, 0.92)' : 'rgba(37, 150, 255, 0.68)';
  ctx.lineWidth = 1.15;
  ctx.shadowColor = '#00b8ff';
  ctx.shadowBlur = active ? 10 : 5;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;

  // Fine calibration ticks every 15 deg
  for (let deg = 0; deg < 360; deg += 15) {
    const a = deg * DEG2RAD;
    const isMajor = deg % 90 === 0;
    const isMid = deg % 45 === 0;
    const r0 = outerR - (isMajor ? 4 : 2);
    const r1 = outerR + (isMajor ? 5 : isMid ? 3 : 1.8);
    ctx.strokeStyle = isMajor
      ? 'rgba(125, 249, 255, 0.95)'
      : isMid
        ? 'rgba(56, 189, 248, 0.72)'
        : 'rgba(59, 130, 246, 0.42)';
    ctx.lineWidth = isMajor ? 1.3 : 0.75;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }

  // 4 outer cardinal energy brackets
  ctx.rotate(angleRad * 0.85);
  for (let q = 0; q < 4; q++) {
    const base = (q * Math.PI) / 2 - 0.18;
    ctx.strokeStyle = active ? 'rgba(103, 247, 255, 0.95)' : 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, outerR + 4.5, base, base + 0.36);
    ctx.stroke();
  }
  ctx.restore();
}

export const RotatingHexEmblem: React.FC = () => (
  <div className="relative flex h-10 w-10 items-center justify-center shrink-0">
    <svg viewBox="0 0 64 64" className="h-10 w-10 animate-spin-slow">
      <polygon
        points="32,4 56,18 56,46 32,60 8,46 8,18"
        fill="rgba(0,243,255,0.10)"
        stroke="#00f3ff"
        strokeWidth="2.2"
      />
      <polygon
        points="32,12 49,22 49,42 32,52 15,42 15,22"
        fill="none"
        stroke="#00b8ff"
        strokeDasharray="6 4"
        strokeWidth="1.5"
      />
    </svg>
    <div className="absolute h-2.5 w-2.5 rounded-full bg-cyan-300 shadow-[0_0_10px_#00f3ff]" />
  </div>
);

export const HolographicGlobe: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;
    let rotDeg = 20;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      rotDeg = (rotDeg + dt * 16) % 360;

      const dpr = window.devicePixelRatio || 1;
      const cssW = canvas.clientWidth || 140;
      const cssH = canvas.clientHeight || 92;
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);
        drawBlueprintEarth(ctx, cssW, cssH, rotDeg, now / 1000, false, false);
        ctx.restore();
      }
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="relative flex flex-col items-center justify-center py-0.5 min-h-0">
      <canvas ref={canvasRef} className="h-20 w-28 lg:h-24 lg:w-36" />
      <div className="h-0.5 w-24 rounded-full bg-gradient-to-r from-transparent via-cyan-400 to-transparent opacity-80" />
    </div>
  );
};

export const HeroCyberAvatar: React.FC<{ isListening: boolean }> = ({ isListening }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const listeningRef = useRef(isListening);
  listeningRef.current = isListening;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;
    // Start centered near South Asia / Middle East / Europe / Africa hemisphere
    let rotDeg = 55;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const speed = listeningRef.current ? 26 : 15;
      rotDeg = (rotDeg + dt * speed) % 360;

      const dpr = window.devicePixelRatio || 1;
      const cssW = canvas.clientWidth || 160;
      const cssH = canvas.clientHeight || 160;
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);
        drawBlueprintEarth(ctx, cssW, cssH, rotDeg, now / 1000, listeningRef.current, true);
        ctx.restore();
      }
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="relative flex h-32 w-32 sm:h-36 sm:w-36 lg:h-44 lg:w-44 items-center justify-center animate-float shrink-0">
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
};

export const AudioWaveformVisualizer: React.FC<{ active: boolean }> = ({ active }) => {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTick((t) => (t + 1) % 1000);
    }, 95);
    return () => window.clearInterval(id);
  }, []);

  const barCount = 26;
  return (
    <div className="flex h-7 lg:h-8 w-full items-center justify-center gap-1 px-2">
      {Array.from({ length: barCount }).map((_, idx) => {
        const wave = Math.abs(Math.sin(tick * 0.35 + idx * 0.55));
        const pct = active ? 22 + wave * 74 : 14 + wave * 34;
        return (
          <div
            key={idx}
            className="w-1.5 rounded-full bg-cyan-400 transition-[height] duration-100"
            style={{
              height: `${pct.toFixed(0)}%`,
              opacity: active ? 0.55 + wave * 0.45 : 0.35 + wave * 0.35
            }}
          />
        );
      })}
    </div>
  );
};

export const NetworkSparkline: React.FC<{ online: boolean }> = ({ online }) => {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setPhase((p) => p + 0.45);
    }, 180);
    return () => window.clearInterval(id);
  }, []);

  const pts = Array.from({ length: 20 })
    .map((_, idx) => {
      const x = (idx / 19) * 180;
      const val = online ? 18 + Math.sin(phase + idx * 0.65) * 11 : 28;
      return `${x.toFixed(1)},${val.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox="0 0 180 36" className="h-8 w-full">
      <polyline
        fill="none"
        stroke={online ? '#00f3ff' : '#ef4444'}
        strokeWidth="1.8"
        points={pts}
      />
    </svg>
  );
};
