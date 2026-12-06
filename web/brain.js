// Approximate three frequency bands in 25 ms windows of the decoded track.
// Combine channel energies so a stereo signal cannot cancel itself out.
function musicActivity(buffer) {
  const step = Math.max(1, Math.round(buffer.sampleRate * .025));
  const count = Math.ceil(buffer.length / step);
  const bands = Array.from({length: 3}, () => new Float32Array(count));
  const bassRate = 1 - Math.exp(-2 * Math.PI * 180 / buffer.sampleRate);
  const trebleRate = 1 - Math.exp(-2 * Math.PI * 2200 / buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    let low = 0, belowTreble = 0;
    for (let bin = 0; bin < count; bin++) {
      const first = bin * step, end = Math.min(first + step, data.length);
      let bass = 0, middle = 0, treble = 0;
      for (let i = first; i < end; i++) {
        const sample = data[i];
        low += bassRate * (sample - low);
        belowTreble += trebleRate * (sample - belowTreble);
        const mid = belowTreble - low, high = sample - belowTreble;
        bass += low * low; middle += mid * mid; treble += high * high;
      }
      const divisor = (end - first) * buffer.numberOfChannels;
      bands[0][bin] += bass / divisor;
      bands[1][bin] += middle / divisor;
      bands[2][bin] += treble / divisor;
    }
  }
  for (const band of bands) {
    // A shared soft compression preserves silence and relative band strength.
    for (let i = 0; i < count; i++) band[i] = 1 - Math.exp(-6 * Math.sqrt(band[i]));
  }
  return {bands, secondsPerFrame: step / buffer.sampleRate};
}

// Original procedural sculpture. Coordinates are illustrative, not measured anatomy.
function renderBrain(canvas, headphones = false, playbackEvent = 'motif-playback') {
  const ctx = canvas.getContext('2d', {alpha: true});
  if (!ctx) return;
  const {sin, cos, abs, sqrt, exp, PI} = Math;
  const points = [];
  const goldenAngle = PI * (3 - sqrt(5));
  function sculpt(x, y, z, side, part) {
    if (part === 'stem') return [0.22 + x*.13 - y*.07, -.60+y*.34, z*.15];
    if (part === 'cerebellum') {
      const ridge = .94 + .055*cos(31*y + 2*sin(3*x));
      return [.55+x*.44*ridge,-.42+y*.34*ridge,side*.18+z*.32*ridge];
    }
    const u = x + .14*sin(4*y+2*z) + .10*sin(4*z-3*y);
    const v = y + .19*sin(3*x-2*z) + .07*cos(5*x+z);
    const groove = sin(12*u+4*v+2*sin(6*v+2*z)) + .67*sin(10*v-5*z+2*cos(5*u));
    const sulcus = exp(-4.6*groove*groove);
    const lateral = y+.19+.27*x-.09*sin(4*x);
    const fissure = exp(-140*lateral*lateral)*Math.max(0,1-1.8*x*x);
    const r = 1 - .066*sulcus - .073*fissure;
    return [1.18*x*r, .13 + (.70+.09*x)*y*r - .05*x, side*.30+z*(.46-.05*x)*r];
  }
  function sample(count, side, part) {
    for (let i=0;i<count;i++) {
      const y=1-2*(i+.5)/count, radius=sqrt(1-y*y), a=i*goldenAngle;
      const x=radius*cos(a), z=radius*sin(a);
      const p=sculpt(x,y,z,side,part);
      // Two surface tangents give local shading along the cortical folds.
      const d=.005, lat=Math.asin(y)+d;
      const q=sculpt(radius*cos(a+d),y,radius*sin(a+d),side,part);
      const t=sculpt(cos(lat)*cos(a),sin(lat),cos(lat)*sin(a),side,part);
      const ax=t[0]-p[0], ay=t[1]-p[1], az=t[2]-p[2];
      const bx=q[0]-p[0], by=q[1]-p[1], bz=q[2]-p[2];
      let nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx;
      const norm=Math.hypot(nx,ny,nz)||1;
      nx/=norm;ny/=norm;nz/=norm;
      const spark=part==='cortex' && sin(i*83.36)>.87 && abs(y+.08+.33*x)<.11 && abs(x)<.8;
      // Distance from a lateral seed gives each cortical point a wave arrival time.
      const arrival = part === 'cortex'
        ? Math.min(63, Math.floor(31 * Math.hypot(x + .32, y - .08, .6 * (z - side * .7))))
        : -1;
      points.push({p,nx,ny,nz,spark,arrival,grain:.75+.25*cos(i*173.2)});
    }
  }
  for (const side of [-1,1]) { sample(24000,side,'cortex'); sample(4900,side,'cerebellum'); }
  sample(2400,0,'stem');
  if (headphones) {
    // A padded arch and two ear cups sit in the same coordinate system as the cortex.
    for (let i=0; i<=200; i++) {
      const a=Math.PI*i/200;
      for(let j=0;j<48;j++) {
        const b=2*Math.PI*j/48;
        const ny=sin(a)*cos(b), nz=cos(a)*cos(b);
        points.push({p:[.04+.112*sin(b),.04+1.02*sin(a)+.045*ny,.86*cos(a)+.045*nz],
          nx:sin(b),ny,nz,metal:true,grain:.96});
      }
    }
    for (const side of [-1,1]) {
      for(let i=0;i<5800;i++) {
        const y=1-2*(i+.5)/5800, r=sqrt(1-y*y), a=i*goldenAngle;
        const x=r*cos(a), z=r*sin(a);
        points.push({p:[.04+.26*x,.025+.32*y,side*.85+.12*z],nx:x,ny:y,nz:z,metal:true,grain:.78});
      }
    }
  }
  let angle=.55, phase=0, last=0, frame=0, visible=true, pixels, depth;
  const prefersReduced=matchMedia('(prefers-reduced-motion: reduce)');
  let paused=prefersReduced.matches;
  const player = headphones ? document.getElementById('take-player') : null;
  let motifTime = null;
  let trackActivity = null;
  const fronts = Array.from({length:3}, () => new Float32Array(64));
  const fibers = [];
  // Permanent branching paths in model space, mirrored on both hemispheres.
  for (const side of [-1,1]) {
    for (let arm=0; arm<8; arm++) {
      const heading = arm * PI / 4 + .18;
      for (const fork of [-1,0,1]) {
        const nodes=[];
        for (let j=fork ? 12 : 0; j<=30; j++) {
          const u=j/30, split=Math.max(0,u-.4);
          const curl=.12*sin(u*PI*2 + arm)*u + fork*.48*split;
          const longitude=-.25+u*cos(heading)*1.48-curl*sin(heading);
          const latitude=.14+u*sin(heading)*1.12+curl*cos(heading);
          const x=sin(longitude)*cos(latitude), y=sin(latitude), z=side*cos(longitude)*cos(latitude);
          nodes.push({p:sculpt(x,y,z,side,'cortex'), x,y,z, bin:Math.round(u*58)});
        }
        fibers.push({nodes,band:fork ? 2 : 1});
      }
    }
  }
  if (player) {
    document.addEventListener('listening-take', event=>{trackActivity=event.detail;});
    for (const event of ['play','pause','ended','seeked','emptied']) {
      player.addEventListener(event,()=>{if(visible&&!document.hidden)draw();});
    }
  }

  function updateFronts(time) {
    const {bands,secondsPerFrame}=trackActivity;
    for(let b=0;b<3;b++) {
      const band=bands[b];
      for(let k=0;k<64;k++) {
        const position=time/secondsPerFrame-k*(b===0?.67:.42);
        const i=Math.floor(position), f=position-i;
        const now=(band[i]||0)*(1-f)+(band[i+1]||0)*f;
        const accent=Math.max(0,now-(band[i-4]||0));
        // Let sound travel across the cortex; sustained notes keep a softer wave train.
        const crest=.5+.5*cos(2*PI*(time*(.85+b*.24)-k/(26+b*3)));
        fronts[b][k]=Math.min(1,now*(.22+.78*crest*crest)+.85*accent);
      }
    }
  }

  function drawFibers(c,s,scale,cy) {
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    ctx.lineCap='round';
    for(const {nodes,band} of fibers) {
      const color=band===1?'142,248,222':'255,190,116';
      let previous=null;
      for(let j=0;j<nodes.length;j++) {
        const node=nodes[j], [x,y,z]=node.p;
        const side=x*c-z*s, front=x*s+z*c;
        const px=canvas.width*.5+side*scale, py=cy-(y*.98-front*.18)*scale-side*scale*.045;
        if(node.x*s+node.z*c+.18*node.y<.05 || depth[Math.round(py)*canvas.width+Math.round(px)]>front+.10){
          previous=null;continue;
        }
        const energy=fronts[band][node.bin];
        if(previous&&energy>.024){
          ctx.strokeStyle='rgba('+color+','+Math.min(.95,energy*1.45)+')';
          ctx.lineWidth=Math.max(.8,scale*.009)*(band===1?1:.7);
          ctx.beginPath();ctx.moveTo(previous[0],previous[1]);ctx.lineTo(px,py);ctx.stroke();
          if(j%7===0&&energy>.09){
            ctx.fillStyle='rgba('+color+','+energy+')';
            ctx.beginPath();ctx.arc(px,py,Math.max(1,scale*.015)*(.4+energy),0,2*PI);ctx.fill();
          }
        }
        previous=[px,py];
      }
    }
    ctx.restore();
  }
  function draw() {
    const w=canvas.width,h=canvas.height;
    if (!pixels || !w || !h) return;
    pixels.data.fill(0);depth.fill(-Infinity);
    const c=cos(angle),s=sin(angle),scale=Math.min(w*.385,h*.47);
    const cy=h*(.49+.014*sin(phase));
    const time = player ? player.currentTime : motifTime?.();
    const playing = trackActivity && time >= 0 && (player ? !player.paused && !player.ended : Boolean(motifTime));
    if (playing) updateFronts(time);
    for (const {p,nx,ny,nz,spark,grain,metal,arrival} of points) {
      const front=p[0]*s+p[2]*c;
      const normalZ=nx*s+nz*c;
      if(normalZ+.12*ny<-.12) continue;
      const side=p[0]*c-p[2]*s;
      const x=Math.round(w*.5+side*scale);
      const y=Math.round(cy-(p[1]*.98-front*.18)*scale-side*scale*.045);
      if(x<1||x>=w-1||y<1||y>=h-1) continue;
      const light=Math.max(0,ny*.55+normalZ*.62-(nx*c-nz*s)*.42);
      const v=(.15+.85*light)*grain;
      let red=metal?Math.round(240*v):spark?240:Math.round(194*v), green=metal?Math.round(182*v):spark?171:Math.round(225*v), blue=metal?Math.round(104*v):spark?92:Math.round(208*v);
      if(playing && arrival>=0) {
        const bass=fronts[0][arrival], mid=fronts[1][arrival];
        red+=bass*36+mid*20; green+=bass*152+mid*61; blue+=bass*135+mid*100;
      }
      const index=y*w+x;
      for(const offset of [0,1,w]){
        const j=index+offset;
        if(depth[j]>front) continue;
        depth[j]=front;
        pixels.data[j*4]=red;pixels.data[j*4+1]=green;pixels.data[j*4+2]=blue;pixels.data[j*4+3]=255;
      }
    }
    ctx.putImageData(pixels,0,0);
    if(playing)drawFibers(c,s,scale,cy);
  }
  function tick(now) {
    frame=0;
    if(paused || !visible || document.hidden) return;
    if(!last || now-last>=36) {
      const dt=last?Math.min((now-last)/1000,.1):0;
      if(!paused){angle+=dt*.17;phase+=dt*.9}
      draw();last=now;
    }
    frame=requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);last=0;
    if(!paused&&visible&&!document.hidden) frame=requestAnimationFrame(tick);
  }
  function resize() {
    const box=canvas.getBoundingClientRect();
    const ratio=Math.min(1.5,window.devicePixelRatio||1,850/Math.max(1,box.width));
    canvas.width=Math.max(1,Math.round(box.width*ratio));canvas.height=Math.max(1,Math.round(box.height*ratio));
    pixels=ctx.createImageData(canvas.width,canvas.height);depth=new Float32Array(canvas.width*canvas.height);draw();
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(canvas);
  prefersReduced.addEventListener('change',e=>{paused=e.matches;sync()});
  if (!headphones) document.addEventListener(playbackEvent,({detail})=>{
    trackActivity = detail?.activity;
    motifTime = detail?.time;
    draw();sync();
  });
  document.addEventListener('visibilitychange',sync);resize();sync();
}

renderBrain(document.querySelector('#brain'));
renderBrain(document.querySelector('#headphone-brain'), true);
