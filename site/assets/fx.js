'use strict';
// Floating translucent 3D shapes. Plain WebGL, no libraries. It draws only while the pointer is active
// (plus a short intro), at most 30 frames per second, and never while the tab is hidden, so an idle page uses no CPU/GPU.
(() => {
  if (window.GZFX) return;
  let cv, gl, prog, loc, geos, running = false, until = 0, last = 0, mx = 0, my = 0, cx = 0, cy = 0, raf = 0, rt = 0, W = 1, H = 1;

  const SH = {
    vs: 'attribute vec3 p;attribute vec3 n;uniform mat4 M;uniform mat3 NM;uniform mat4 VP;varying vec3 vN;varying vec3 vW;void main(){vec4 w=M*vec4(p,1.);vW=w.xyz;vN=NM*n;gl_Position=VP*w;}',
    fs: 'precision mediump float;uniform vec3 col;uniform float a;uniform vec3 cam;varying vec3 vN;varying vec3 vW;'
      + 'vec3 lt(vec3 L,vec3 lc,vec3 N,vec3 V){vec3 l=normalize(L-vW);vec3 h=normalize(l+V);return lc*(max(dot(N,l),0.)*.6+pow(max(dot(N,h),0.),36.)*.7);}'
      + 'void main(){vec3 N=normalize(vN);vec3 V=normalize(cam-vW);vec3 c=col*.32;'
      + 'c+=lt(vec3(-9.,5.,6.),vec3(1.,.48,.43),N,V)+lt(vec3(9.,-4.,6.),vec3(.48,.61,1.),N,V)+lt(vec3(0.,-9.,5.),vec3(.24,.81,.52),N,V)+lt(vec3(3.,9.,4.),vec3(.95,.72,.14),N,V);'
      + 'float fr=pow(1.-max(dot(N,V),0.),2.5);c+=fr*.45;float al=a*(.55+.45*fr);gl_FragColor=vec4(c*al,al);}',
  };

  /* ----- geometry (flat-shaded polyhedra and a smooth torus), interleaved position+normal ----- */
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  function poly(verts, faces) {
    const out = [];
    for (const f of faces) {
      const [a, b, c] = f.map((i) => verts[i]), n = norm(cross(sub(b, a), sub(c, a)));
      for (const v of [a, b, c]) out.push(...v, ...n);
    }
    return new Float32Array(out);
  }
  function icosahedron() {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
    return poly(v, [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]);
  }
  const octahedron = () => poly([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]]);
  function torus(R = 0.62, r = 0.34, U = 28, V = 14) {
    const pt = (u, v) => { const cu = Math.cos(u), su = Math.sin(u), cv2 = Math.cos(v), sv = Math.sin(v); return [[(R + r * cv2) * cu, r * sv, (R + r * cv2) * su], [cv2 * cu, sv, cv2 * su]]; };
    const out = [];
    for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
      const u0 = (i / U) * 6.2832, u1 = ((i + 1) / U) * 6.2832, v0 = (j / V) * 6.2832, v1 = ((j + 1) / V) * 6.2832;
      const A = pt(u0, v0), B = pt(u1, v0), C = pt(u1, v1), D = pt(u0, v1);
      for (const q of [A, B, C, A, C, D]) out.push(...q[0], ...q[1]);
    }
    return new Float32Array(out);
  }

  /* ----- tiny matrix helpers (column-major) ----- */
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const persp = (f, asp, n, fa) => { const t = 1 / Math.tan(f / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, (2 * fa * n) / (n - fa), 0]); };
  const trans = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
  const scl = (k) => new Float32Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]);

  const OBJ = [
    { g: 0, p: [-8.5, 3.2, 0], s: 1.5, c: [0.48, 0.61, 1], a: 0.34 }, { g: 1, p: [9, 2.4, 1], s: 1.5, c: [1, 0.48, 0.43], a: 0.32 },
    { g: 2, p: [-6.5, -4.2, 2], s: 1.3, c: [0.24, 0.81, 0.52], a: 0.34 }, { g: 0, p: [7, -4, 0], s: 1.1, c: [0.95, 0.72, 0.14], a: 0.34 },
    { g: 1, p: [-11, -0.5, -3], s: 1.3, c: [0.48, 0.61, 1], a: 0.3 }, { g: 2, p: [11.5, -1, -2], s: 1.2, c: [1, 0.48, 0.43], a: 0.3 },
  ].map((o, i) => ({ ...o, ph: i * 1.7, sp: 0.00035 + i * 0.00006 }));

  function draw(t) {
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    cx += (mx * 1.8 - cx) * 0.12; cy += (-my * 1.1 - cy) * 0.12;
    const vp = mul(persp(0.87, W / H, 0.1, 80), trans(-cx, -cy, -14)), xs = Math.min(1, W / H / 1.5);
    gl.uniformMatrix4fv(loc.VP, false, vp); gl.uniform3f(loc.cam, cx, cy, 14);
    const list = W < 760 ? OBJ.slice(0, 4) : OBJ;
    for (const o of list) {
      const ry = t * o.sp * 2.2 + o.ph + mx * 0.4, rx = t * o.sp * 1.5 + o.ph + my * 0.2;
      const R = mul(rotY(ry), rotX(rx));
      const M = mul(trans(o.p[0] * xs, o.p[1] + Math.sin(t * 0.0006 + o.ph) * 0.5, o.p[2]), mul(R, scl(o.s)));
      gl.uniformMatrix4fv(loc.M, false, M);
      gl.uniformMatrix3fv(loc.NM, false, new Float32Array([R[0], R[1], R[2], R[4], R[5], R[6], R[8], R[9], R[10]]));
      gl.uniform3fv(loc.col, o.c); gl.uniform1f(loc.a, o.a);
      const g = geos[o.g]; gl.bindBuffer(gl.ARRAY_BUFFER, g.buf);
      gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(loc.n, 3, gl.FLOAT, false, 24, 12);
      gl.drawArrays(gl.TRIANGLES, 0, g.n);
    }
  }
  function frame(t) {
    if (document.hidden || t > until) { running = false; return; }
    raf = requestAnimationFrame(frame);
    if (t - last < 33) return; // at most ~30 fps
    last = t; draw(t);
  }
  function wake(ms = 2800) { until = performance.now() + ms; if (!running) { running = true; raf = requestAnimationFrame(frame); } }
  function size() { W = innerWidth; H = innerHeight; cv.width = W; cv.height = H; wake(600); }
  const onMove = (e) => { if (e.pointerType === 'touch') return; mx = (e.clientX / innerWidth) * 2 - 1; my = (e.clientY / innerHeight) * 2 - 1; wake(); };
  const onResize = () => { clearTimeout(rt); rt = setTimeout(size, 150); };
  const onVis = () => { if (!document.hidden) wake(800); };

  function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  function start() {
    if (cv) return;
    try {
      cv = document.createElement('canvas'); cv.id = 'fx'; cv.setAttribute('aria-hidden', 'true');
      gl = cv.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
      if (!gl) { cv = null; return; }
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, SH.vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, SH.fs)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
      gl.useProgram(prog);
      loc = { p: gl.getAttribLocation(prog, 'p'), n: gl.getAttribLocation(prog, 'n') };
      for (const k of ['M', 'NM', 'VP', 'col', 'a', 'cam']) loc[k] = gl.getUniformLocation(prog, k);
      gl.enableVertexAttribArray(loc.p); gl.enableVertexAttribArray(loc.n);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
      geos = [icosahedron(), torus(), octahedron()].map((d) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return { buf, n: d.length / 6 }; });
      document.body.append(cv); size();
      addEventListener('pointermove', onMove, { passive: true }); addEventListener('resize', onResize); document.addEventListener('visibilitychange', onVis);
      wake(2600);
    } catch { stop(); }
  }
  function stop() {
    cancelAnimationFrame(raf); running = false;
    removeEventListener('pointermove', onMove); removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVis);
    if (cv) cv.remove(); cv = gl = null;
  }
  window.GZFX = { start, stop };
})();
