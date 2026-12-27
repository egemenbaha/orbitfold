// Decorative, seeded stellar surface. This illustration does not encode fitted parameters.
(() => {
  const sky = document.getElementById('sky');
  const ctx = sky.getContext('2d');
  const tau = 2 * Math.PI;
  let seed = 51;
  function random() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  const lattice = Float32Array.from({ length: 65536 }, random);
  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let u = x - ix, v = y - iy;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    const i = ix + iy * 256;
    const a = lattice[i & 65535], b = lattice[(i+1) & 65535];
    const c = lattice[(i+256) & 65535], d = lattice[(i+257) & 65535];
    return (a + (b-a)*u) * (1-v) + (c + (d-c)*u)*v;
  }

  function glow(x,y,r,colors) {
    const gradient = ctx.createRadialGradient(x,y,0,x,y,r);
    for (const [stop, color] of colors) gradient.addColorStop(stop,color);
    ctx.fillStyle = gradient;
    ctx.fillRect(x-r,y-r,2*r,2*r);
  }

  function star() {
    const disk = document.createElement('canvas');
    const size = disk.width = disk.height = 300;
    const g = disk.getContext('2d');
    const image = g.createImageData(size, size);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const x = (i-150)/103, y = (j-150)/103, r = Math.hypot(x, y);
      const z = Math.sqrt(Math.max(0, 1-r*r));
      const u = 13*x + 5*z, v = 13*y + 2*z;
      const t = noise(u,v), a = u + t*.75, b = v + noise(u+51,v)*.75;
      const fleck = .32*t + .28*noise(2*a,2*b) + .25*noise(6*a,6*b) +
        .15*noise(19*a,19*b);
      const cell = fleck + .12*noise(u/3,v/3) + .23*z;
      const k = (j*size + i)*4;
      if (r <= 1) {
        image.data[k] = 253 + (cell - .45)*110;
        image.data[k+1] = 41 + cell*181;
        image.data[k+2] = 5 + Math.pow(cell, 3)*183;
        image.data[k+3] = 255;
      } else {
        const stream = noise(32*x/r + t, 32*y/r + t);
        image.data[k] = 255;
        image.data[k+1] = 122;
        image.data[k+2] = 45;
        image.data[k+3] = 230*Math.exp((1-r)*16/(.25 + fleck + stream)) * (.3 + stream);
      }
    }
    g.putImageData(image,0,0);
    return disk;
  }

  const surface = star();
  function paint() {
    const w = sky.clientWidth, h = sky.clientHeight;
    if (!w || !h) return;
    sky.width = w * 2;
    sky.height = h * 2;
    ctx.scale(2,2);
    seed = 37;
    const compact = w <= 530;
    const x = w * (compact ? .79 : w < 600 ? .75 : .68), y = h*.485;
    const s = Math.min(h/177, w/435);
    for (let i=0; i<620; i++) {
      const px = random()*w, py = random()*h, r = .15 + random()**6 * .9;
      ctx.fillStyle = 'rgba(230,235,255,' + (.18 + .62*random()) + ')';
      ctx.beginPath(); ctx.arc(px,py,r,0,tau); ctx.fill();
      if (r > .94) glow(px,py,4,[[0,'#acd5ff66'],[1,'#a1cefa00']]);
    }
    ctx.translate(x,y);
    ctx.scale(s,s);
    glow(0,0,298,[[0,'#fc762663'],[.46,'#ff76271c'],[1,'#fb732300']]);
    for (const [a,b] of [[152,32],[245,49],[366,78]]) {
      ctx.strokeStyle = '#dbbd964d';
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.ellipse(0,0,a,b,-.22,0,tau);
      ctx.stroke();
    }
    glow(0,0,144,[[0,'#ffc06e'],[.29,'#ff8b38b3'],[.6,'#ff63242b'],[1,'#ff622300']]);
    ctx.drawImage(surface,-75,-75,150,150);
    // A companion on the foreground arc, with a bright limb toward the star.
    const theta = compact ? 2.04 : 2.45;
    const dx = 152*Math.cos(theta), dy = 32*Math.sin(theta);
    ctx.rotate(-.22);
    ctx.translate(dx,dy);
    ctx.rotate(Math.atan2(-dy,-dx));
    glow(0,0,37,[[0,'#f0974266'],[1,'#f0974200']]);
    const ball = ctx.createRadialGradient(-7,1,1,-7,1,25.5);
    for (const [t,color] of [[0,'#06070a'],[.68,'#111016'],[.86,'#361e16'],[.965,'#ce7035'],[1,'#ffdea4']]) ball.addColorStop(t,color);
    ctx.fillStyle = ball;
    ctx.beginPath();ctx.arc(0,0,18,0,tau);ctx.fill();
  }
  new ResizeObserver(paint).observe(sky);
})();
