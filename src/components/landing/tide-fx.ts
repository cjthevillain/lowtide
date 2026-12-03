/**
 * The hero water: plain WebGL1, no dependencies. Draws the hero still with a gentle ripple where there is water (from
 * a mask), moon glints that shimmer on water and wet sand, a slow ebb sheen and faint mist over the horizon. Every
 * motion term repeats every 12 s, so the loop has no seam. Motion eases in over 2.5 s, so the hand-off from the still
 * is invisible.
 *
 * The canvas covers the still's media box exactly. On phones the still is the centre crop of the scene at full
 * height; the shader reads the crop's width from the image and maps it back onto the full scene for the mask.
 * Loaded on demand by HeroMotion.tsx, which decides when it plays (see hero-motion.ts for the rules).
 */
import type { MotionLayer } from "./hero-motion";

/** Aspect of the full hero scene. */
const FULL = 3840 / 2172;
/** Never render more than about 4K worth of pixels. */
const MAX_PIXELS = 8.3e6;
const MAX_DPR = 2;
const LOOP_S = 12;
const EASE_IN_S = 2.5;

const VS = "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";

const fragment = (precision: string) =>
  `precision ${precision} float;` +
  "varying vec2 v;uniform sampler2D I,M;uniform float t,a;uniform vec2 c;" +
  "const float HZ=.5732,TAU=6.2831853;" +
  // hash and value noise (cheap, no textures)
  "float H(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}" +
  "float N(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);" +
  "return mix(mix(H(i),H(i+vec2(1.,0.)),f.x),mix(H(i+vec2(0.,1.)),H(i+1.),f.x),f.y);}" +
  "void main(){" +
  "vec2 uv=v;float gx=c.x+uv.x*c.y;" + // x across the full scene
  "float T=t*TAU/12.;" + // 12 s loop
  "float dy=uv.y-HZ,below=smoothstep(0.,.004,dy);" +
  "float dn=max(dy,0.)/(1.-HZ);" + // 0 at the horizon, 1 at the bottom edge
  "float m=texture2D(M,vec2(gx,uv.y)).r*below;" + // water mask
  "float z=1./(dn+.06),X=(gx-.5)*z;" + // flat ground seen in perspective
  "m*=smoothstep(0.,.08,dn);" + // calm right at the horizon (no aliasing)
  "float r1=sin(z*7.-T*2.+X*.6);" +
  "float r2=sin(z*11.+X*1.9+T*3.+1.7);" +
  "float r3=N(vec2(X*2.4,z*3.2)+2.*vec2(cos(T),sin(T)))-.5;" +
  "vec2 dp=vec2(.35*r2+.9*r3,.75*r1+.45*r2+.6*r3)*(.3+.7*dn)*m*a;" +
  "vec3 col=texture2D(I,uv+dp*vec2(.0011,.0024)).rgb;" +
  // ripple lines catching the sky glow, plus the ebb: a soft sheen sliding out to sea
  "col*=1.+m*a*(.05*(.6*r1+.4*r2)+.065*sin(z*1.6-T+X*.25));" +
  // moon glints: sparse, slightly stretched sparkles on the brightest wet sand and ripples
  "float L=dot(col,vec3(.2126,.7152,.0722));" +
  "vec2 gp=vec2(gx*1920.,uv.y*1086.);" +
  "float tw=N(gp*vec2(.24,.62)+6.*vec2(cos(T),sin(T)))*N(gp*vec2(.17,.45)+5.*vec2(sin(2.*T),cos(T)));" +
  "float g=smoothstep(.5,.9,L)*below*(1.-.75*m)*a;" +
  "col*=1.+g*(.9*smoothstep(.3,.8,tw)-.05);" +
  // faint mist drifting along the horizon (two offset layers crossfade, so the drift never jumps)
  "float up=HZ-uv.y;" +
  "if(up>-.004&&up<.11){" +
  "float b=smoothstep(-.004,.012,up)*(1.-smoothstep(.016,.1,up));" +
  "float f1=fract(t/12.),f2=fract(t/12.+.5),k=abs(2.*f1-1.);" +
  "vec2 q=vec2(gx*6.,up*34.);" +
  "float mi=mix(N(q+vec2(f1*.9,0.)),N(q+vec2(f2*.9+7.3,2.1)),k);" +
  "col+=vec3(.30,.70,.86)*.045*b*mi*mi*mi*a;}" +
  "gl_FragColor=vec4(col,1.);}";

function failed(reason: string): MotionLayer {
  return { ready: Promise.reject(new Error(reason)), play() {}, pause() {}, destroy() {} };
}

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
}

function texture(gl: WebGLRenderingContext, unit: number, el: TexImageSource) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, el);
  return t;
}

/**
 * Starts the water on `canvas`, drawing `img` (the still under it). Draws nothing until play(). `onLost` runs if the
 * layer dies after it was ready (a lost WebGL context or a bad image), so the slot can hide it.
 */
export function mountTideFx(canvas: HTMLCanvasElement, img: HTMLImageElement, maskUrl: string, onLost: () => void): MotionLayer {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: "low-power" });
  } catch {
    gl = null;
  }
  if (!gl) return failed("no webgl");
  const g = gl;

  const high = g.getShaderPrecisionFormat(g.FRAGMENT_SHADER, g.HIGH_FLOAT);
  const vs = compile(g, g.VERTEX_SHADER, VS);
  const fs = compile(g, g.FRAGMENT_SHADER, fragment(high && high.precision > 0 ? "highp" : "mediump"));
  const program = g.createProgram();
  if (!vs || !fs || !program) return failed("shader did not compile");
  g.attachShader(program, vs);
  g.attachShader(program, fs);
  g.linkProgram(program);
  if (!g.getProgramParameter(program, g.LINK_STATUS)) return failed("shader did not link");
  g.useProgram(program);

  const buf = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, buf);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(program, "p");
  g.enableVertexAttribArray(loc);
  g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  const u = {
    I: g.getUniformLocation(program, "I"),
    M: g.getUniformLocation(program, "M"),
    t: g.getUniformLocation(program, "t"),
    a: g.getUniformLocation(program, "a"),
    c: g.getUniformLocation(program, "c"),
  };
  g.uniform1i(u.I, 0);
  g.uniform1i(u.M, 1);

  let resolveReady: () => void = () => undefined;
  let rejectReady: (e: Error) => void = () => undefined;
  const ready = new Promise<void>((res, rej) => {
    resolveReady = res;
    rejectReady = rej;
  });

  // `have`: 1 = still uploaded, 2 = mask uploaded. `run` is the motion clock in seconds; it keeps its place across pauses.
  let have = 0;
  let imgTex: WebGLTexture | null = null;
  let raf = 0;
  let last = 0;
  let run = 0;
  let playing = false;
  let drawn = false;
  let dead = false;

  const stopLoop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  };
  const fail = () => {
    if (dead) return;
    dead = true;
    stopLoop();
    if (drawn) onLost();
    else rejectReady(new Error("tide water failed"));
  };
  const upload = () => {
    // (Re)reads the still: its source changes when the layout crosses the phone breakpoint.
    if (!img.complete || !img.naturalWidth) return;
    try {
      if (imgTex) g.deleteTexture(imgTex);
      imgTex = texture(g, 0, img);
      const wf = Math.min(1, img.naturalWidth / img.naturalHeight / FULL);
      g.uniform2f(u.c, (1 - wf) / 2, wf);
      have |= 1;
    } catch {
      fail();
    }
  };
  const size = () => {
    // Layout size, not the intro's scaled box.
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const s = Math.min(Math.min(window.devicePixelRatio || 1, MAX_DPR), Math.sqrt(MAX_PIXELS / Math.max(1, cw * ch)));
    const w = Math.max(1, Math.round(cw * s));
    const h = Math.max(1, Math.round(ch * s));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    g.viewport(0, 0, w, h);
  };
  const amp = () => {
    const e = Math.min(1, run / EASE_IN_S);
    return e * e * (3 - 2 * e);
  };
  const render = () => {
    if (have !== 3 || dead) return;
    g.uniform1f(u.t, run % LOOP_S);
    g.uniform1f(u.a, amp());
    g.drawArrays(g.TRIANGLES, 0, 3);
    if (!drawn) {
      drawn = true;
      resolveReady();
    }
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    run += Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    render();
  };
  const update = () => {
    if (playing && have === 3 && !dead) {
      if (!raf) raf = requestAnimationFrame(frame);
    } else stopLoop();
  };

  const mask = new Image();
  mask.decoding = "async";
  mask.onload = () => {
    if (dead) return;
    try {
      texture(g, 1, mask);
      have |= 2;
    } catch {
      fail();
      return;
    }
    size();
    update();
  };
  mask.onerror = fail;
  mask.src = maskUrl;

  const onImage = () => {
    upload();
    update();
  };
  if (img.complete) upload();
  img.addEventListener("load", onImage);
  size();

  const ro = new ResizeObserver(() => {
    if (dead) return;
    size();
    if (!raf) render();
  });
  ro.observe(canvas);
  canvas.addEventListener("webglcontextlost", fail);

  return {
    ready,
    play() {
      playing = true;
      update();
    },
    pause() {
      playing = false;
      update();
    },
    destroy() {
      dead = true;
      stopLoop();
      ro.disconnect();
      img.removeEventListener("load", onImage);
      canvas.removeEventListener("webglcontextlost", fail);
      mask.onload = null;
      mask.onerror = null;
    },
  };
}
