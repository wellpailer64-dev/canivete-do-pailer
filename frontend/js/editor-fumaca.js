// =========================================================
// Vídeo Kanivete — Fumaça (efeito 'mo_fumaca' + transição de entrada/saída 'fumaca')
//   Efeito: a camada se desfaz em fumaça. "Dissolver" 0% = imagem inteira; 100% = só fumaça que já sumiu.
//   Como cada pixel é feito (shader WebGL, uma passada):
//     1. ruído fractal (fbm) fixo na imagem decide a ORDEM em que cada ponto vira fumaça (limiar sobe com Dissolver);
//     2. a fumaça = os pontos já dissolvidos, carregados para trás ao longo de um fluxo (direção + redemoinho do
//        ruído), mais longe quanto mais velhos; dessaturados, clareados e recortados em fiapos por outro ruído;
//     3. a fumaça some no fim (1 − p²). Tudo depende só de p: prévia e exportação dão o mesmo quadro.
//   Transição: VE_TR.fumaca dá {fum} ao clipe (entrada: 1→0; saída: 0→1); veTransVirtuaisCalc põe o efeito
//   'mo_fumaca' (id trfum) com o Dissolver em quadros-chave. soDesenho: a exportação desenha a camada.
// =========================================================

const VEFUM = { gl: null };

Object.assign(VE_FX, {
    mo_fumaca: {
        nome: 'Fumaça (dissolver)', cat: 'Estilizar', tag: 'Smoke Dissolve', soDesenho: true,
        nota: 'Anime "Dissolver" de 0 a 100% para a imagem virar fumaça (ou de 100 a 0 para ela se formar da fumaça). Pronto como transição: aba Transições › Fumaça.',
        params: [
            { k: 'prog', nome: 'Dissolver', min: 0, max: 100, step: 0.1, def: 0, un: '%' },
            { k: 'ang', nome: 'Direção da fumaça', min: 0, max: 360, step: 5, def: 90, un: '°' },
            { k: 'esp', nome: 'Alcance', min: 0, max: 100, step: 1, def: 35, un: '%' },
            { k: 'det', nome: 'Detalhe', min: 1, max: 12, step: 0.5, def: 3.5, un: '' },
            { k: 'red', nome: 'Redemoinho', min: 0, max: 100, step: 1, def: 55, un: '%' },
            { k: 'var', nome: 'Variação', min: 0, max: 100, step: 1, def: 0, un: '' },
        ],
        neutro: v => !(v.prog > 0.01),
        margem: (v, env) => v.prog > 0.01 ? Math.max(env.mw, env.mh) * (v.esp / 100) * (0.6 + v.red / 100) : 0,
        draw(a, v, env) { return veFumDesenhar(a, v, env); },
    },
});

const VE_FUM_FS = `precision highp float;
varying vec2 v; uniform sampler2D T; uniform float P, E, F, S, Rd; uniform vec2 R, D;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a*n2(p); p = p*2.03 + 17.1; a *= 0.5; } return s/0.9375; }
vec4 tx(vec2 q){ return (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) ? vec4(0) : texture2D(T, q); }
void main(){
  vec2 asp = vec2(R.x/R.y, 1.0), p = v*asp*F;
  float th = mix(-0.08, 1.06, P);
  float solid = smoothstep(th, th+0.07, fbm(p + S));
  vec4 base = tx(v) * solid;
  vec4 sm = vec4(0);
  float j = (0.5*h(gl_FragCoord.xy + S) + 0.5*n2(gl_FragCoord.xy*0.15 + S)) / 24.0;
  for (int i = 0; i < 24; i++) {
    float s = float(i)/24.0 + j;
    vec2 fl = vec2(n2(p*0.8 + vec2(3.1, S) + s*1.7), n2(p*0.8 + vec2(S, 7.3) - s*1.3)) - 0.5;
    vec2 q = v - (D + fl*Rd) * E * s * (0.35 + P) / R;
    float gone = 1.0 - smoothstep(th, th+0.07, fbm(q*asp*F + S));
    sm += tx(q) * gone * (1.0 - 0.55*s);
  }
  sm /= 15.0;
  float wisp = fbm(p*2.2 - D*vec2(1,-1)*P*2.5 + S*1.7);
  sm *= smoothstep(0.3, 0.8, wisp) * 1.7 * (1.0 - P*P);
  float lum = dot(sm.rgb, vec3(0.3, 0.59, 0.11));
  sm.rgb = min(mix(sm.rgb, vec3(lum*1.25), 0.6), vec3(sm.a));
  sm = clamp(sm, 0.0, 1.0);
  gl_FragColor = base + sm*(1.0 - base.a);
}`;

function veFumGl() {
    if (VEFUM.gl && VEFUM.gl.gl.isContextLost()) VEFUM.gl = null;   // GPU reiniciou: recria
    if (VEFUM.gl) return VEFUM.gl;
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true });
    if (!gl || gl.isContextLost()) return null;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.warn('fumaça:', gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*0.5+0.5,0.5-p.y*0.5);gl_Position=vec4(p,0.0,1.0);}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, VE_FUM_FS));
    gl.linkProgram(pr);
    gl.useProgram(pr);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const u = k => gl.getUniformLocation(pr, k);
    VEFUM.gl = { cv, gl, pr, tex, b, ap: gl.getAttribLocation(pr, 'p'), uT: u('T'), uP: u('P'), uE: u('E'), uF: u('F'), uS: u('S'), uRd: u('Rd'), uR: u('R'), uD: u('D') };
    return VEFUM.gl;
}

// a = canvas da camada (px da mídia × q, com margem em volta)
function veFumDesenhar(a, v, env) {
    const P = Math.max(0, Math.min(1, v.prog / 100));
    if (P <= 0.0001) return a;
    const W = a.cv.width, H = a.cv.height, q = env.q || 1;
    const o = veFxOther(a, W, H);
    o.ctx.setTransform(1, 0, 0, 1, 0, 0);
    o.ctx.clearRect(0, 0, W, H);
    if (P >= 0.9999) return o;
    const G = veFumGl();
    if (!G) {   // sem WebGL (bloqueado após travamento da GPU): esmaece, em vez de a camada sumir ou cortar seco
        o.ctx.globalAlpha = Math.max(0, 1 - P);
        o.ctx.drawImage(a.cv, 0, 0);
        o.ctx.globalAlpha = 1;
        return o;
    }
    const { cv, gl } = G;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(G.pr);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, G.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, a.cv);
    // detalhe e alcance medidos na mídia (não no canvas com margem), para não mudarem com a margem ou a resolução
    const base = Math.max(env.mw, env.mh) * q, ang = v.ang * Math.PI / 180;
    gl.uniform1i(G.uT, 0);
    gl.uniform1f(G.uP, P);
    gl.uniform1f(G.uE, base * v.esp / 100);
    gl.uniform1f(G.uF, v.det * H / Math.max(1, env.mh * q));
    gl.uniform1f(G.uS, 3.7 + v.var * 1.913);
    gl.uniform1f(G.uRd, 2.6 * v.red / 100);
    gl.uniform2f(G.uR, W, H);
    gl.uniform2f(G.uD, Math.cos(ang), -Math.sin(ang));
    gl.bindBuffer(gl.ARRAY_BUFFER, G.b);
    gl.enableVertexAttribArray(G.ap);
    gl.vertexAttribPointer(G.ap, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    o.ctx.drawImage(cv, 0, 0);
    return o;
}

// ── transição: entra formando-se da fumaça, sai desfazendo-se em fumaça ──
Object.assign(VE_TR, {
    fumaca: {
        nome: 'Fumaça', tag: 'Smoke', pausa: 0.5,
        fn: u => ({ a: { fum: u }, b: { fum: 1 - u } }),
    },
});

// ── exportação: só o trecho com fumaça vira camada desenhada ──
// A cópia com a transição (veTransVirtuais) é dividida em até 3 pedaços: entrada (fumaça), meio (Dissolver = 0, segue
// pelo caminho normal, sem desenhar quadro a quadro) e saída (fumaça). _fseg = 'a' | 'm' | 'b'. Só divide se o meio
// tiver 1 s ou mais e não precisar ser desenhado por outro motivo (máscara, outro efeito de desenho...).
// O desenho de cada pedaço fica em mapa.get(clipe original).fseg[_fseg] (veMoAssar / veExportPreparado).
function veFumDividir(lista) {
    const out = [];
    lista.forEach(v => {
        const ks = v && v.k && v.k['fx.trfum.prog'];
        if (!ks || !ks.length || !(v.fx || []).some(f => f.id === 'trfum')) { out.push(v); return; }
        const tl = ks.map(q => ({ T: veTlAt(v, q.t), v: q.v })).sort((x, y) => x.T - y.T);
        const zeros = tl.filter(q => q.v <= 1e-4);
        if (!zeros.length) { out.push(v); return; }
        const a = Math.max(v.st, zeros[0].T), b = Math.min(veEnd(v), zeros[zeros.length - 1].T);
        if (b - a < 1 || tl.some(q => q.T > a + VE_EPS && q.T < b - VE_EPS && q.v > 1e-4)) { out.push(v); return; }
        const pedaco = (x, y, seg) => {
            const s = v.s + (x - v.st) * veVel(v);
            // _fs: início do pedaço na mídia (o desenho dele começa aí); _ca0/_cadur: animação constante (Crescer,
            // Girar...) segue contando do clipe inteiro, senão recomeçava em cada pedaço (crescia e voltava seco)
            return Object.assign({}, v, { st: x, s, e: s + (y - x) * veVel(v), _fseg: seg, _fs: s,
                                          _ca0: v.st, _cadur: veEnd(v) - v.st });
        };
        const k = Object.assign({}, v.k);
        delete k['fx.trfum.prog'];
        const meio = Object.assign(pedaco(a, b, 'm'), { fx: (v.fx || []).filter(f => f.id !== 'trfum'), k });
        if (veMoTem(meio)) { out.push(v); return; }
        if (a > v.st + VE_EPS) out.push(pedaco(v.st, a, 'a'));
        out.push(meio);
        if (b < veEnd(v) - VE_EPS) out.push(pedaco(b, veEnd(v), 'b'));
    });
    return out;
}
