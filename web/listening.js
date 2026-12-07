(() => {
  const byId = id => document.getElementById(id);
  const player = byId('take-player');
  const wave = byId('track-wave');
  const startInput = byId('range-start');
  const endInput = byId('range-end');
  const takes = [];
  const picker = byId('take-list');
  let audioContext, active, busy = false, ready = false, auditionEnd = null;

  // Both menus use the same disclosure, option selection, and keyboard behavior.
  function choiceMenu(trigger, menu, caption, onChoose) {
    function position() {
      const box=trigger.getBoundingClientRect(), gap=6;
      const width=Math.min(innerWidth-24,Math.max(box.width,160));
      menu.style.width=width+'px';
      menu.style.left=Math.max(12,Math.min(box.left,innerWidth-width-12))+'px';
      const above=box.top, below=innerHeight-box.bottom;
      const openAbove=below<150&&above>below;
      menu.style.maxHeight=Math.max(50,Math.min(256,(openAbove?above:below)-16))+'px';
      menu.style.top=openAbove?'auto':box.bottom+gap+'px';
      menu.style.bottom=openAbove?innerHeight-box.top+gap+'px':'auto';
    }
    function sync(value) {
      trigger.value=String(value);
      for(const option of menu.children) {
        const chosen=option.value===trigger.value;
        option.setAttribute('aria-pressed',String(chosen));
        if(chosen)caption.textContent=option.textContent;
      }
    }
    function add(value,label) {
      const option=document.createElement('button');
      option.type='button';option.className='choice-option';
      option.value=String(value);option.textContent=label;
      option.onclick=()=>{
        onChoose(option.value); menu.hidePopover(); trigger.focus({preventScroll:true});
      };
      menu.append(option);
    }
    menu.addEventListener('beforetoggle', event=>{
      const open=event.newState==='open';
      trigger.setAttribute('aria-expanded',String(open));
      if(open)position();
    });
    menu.addEventListener('toggle', event=>{
      if(event.newState==='open')menu.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    });
    menu.addEventListener('keydown', event=>{
      const options=[...menu.children], index=options.indexOf(document.activeElement);
      const targets={ArrowDown:(index+1)%options.length,ArrowUp:(index+options.length-1)%options.length,Home:0,End:options.length-1};
      if(Object.hasOwn(targets,event.key)){
        event.preventDefault();options[targets[event.key]]?.focus();
      }
    });
    const reposition=()=>{if(menu.matches(':popover-open'))position()};
    window.addEventListener('resize',reposition);
    window.addEventListener('scroll',reposition,{passive:true});
    trigger.setAttribute('aria-expanded','false');
    return {add,sync};
  }
  const lengthMenu=choiceMenu(byId('clip-length'),byId('length-menu'),byId('length-value'),value=>lengthMenu.sync(value));
  for(const seconds of [15,30,60])lengthMenu.add(seconds,seconds+' seconds');
  lengthMenu.sync(30);
  const versionMenu=choiceMenu(picker,byId('version-menu'),byId('take-value'),value=>selectTake(Number(value)));

  // All versions use the same decoded sample rate. Edits preserve frames outside the range.
  function spliceAudio(source, replacement, first, last) {
    const channels = source.numberOfChannels;
    const output = audioContext.createBuffer(channels, source.length, source.sampleRate);
    const length = last-first;
    const fade = Math.min(Math.round(source.sampleRate*.025), Math.floor(length/2));
    for (let c=0; c<channels; c++) {
      const old=source.getChannelData(c), add=replacement.getChannelData(Math.min(c,replacement.numberOfChannels-1));
      const result=output.getChannelData(c);
      result.set(old);
      for(let i=0;i<length;i++) {
        const position=i*(add.length-1)/Math.max(1,length-1);
        const a=Math.floor(position), f=position-a;
        const sample=add[a]*(1-f)+add[Math.min(a+1,add.length-1)]*f;
        const blend=Math.min(1,first===0?1:i/fade,last===source.length?1:(length-1-i)/fade);
        result[first+i]=old[first+i]*(1-blend)+sample*blend;
      }
    }
    return output;
  }

  function wav(buffer) {
    const channels=buffer.numberOfChannels, size=buffer.length*channels*2;
    const view=new DataView(new ArrayBuffer(44+size));
    function label(offset,text){for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));}
    label(0,'RIFF');view.setUint32(4,size+36,true);label(8,'WAVE');label(12,'fmt ');
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);
    view.setUint32(24,buffer.sampleRate,true);view.setUint32(28,buffer.sampleRate*channels*2,true);
    view.setUint16(32,channels*2,true);view.setUint16(34,16,true);label(36,'data');view.setUint32(40,size,true);
    const data=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
    for(let i=0,pos=44;i<buffer.length;i++)for(const channel of data){
      const value=Math.min(1,Math.max(-1,channel[i]));view.setInt16(pos,value*(value<0?32768:32767),true);pos+=2;
    }
    return new Blob([view.buffer],{type:'audio/wav'});
  }

  // Summarize every PCM sample once per take. All channels contribute, including
  // transients that could fall between the old preview's sampling positions.
  function envelope(buffer) {
    const size=Math.min(2048,buffer.length);
    const peaks=new Float32Array(size), rms=new Float32Array(size);
    for(let channel=0;channel<buffer.numberOfChannels;channel++){
      const data=buffer.getChannelData(channel);
      for(let bin=0;bin<size;bin++){
        const first=Math.floor(bin*data.length/size), end=Math.floor((bin+1)*data.length/size);
        let peak=0,energy=0;
        for(let i=first;i<end;i++){
          const sample=data[i];peak=Math.max(peak,Math.abs(sample));energy+=sample*sample;
        }
        peaks[bin]=Math.max(peaks[bin],peak);
        rms[bin]+=energy/((end-first)*buffer.numberOfChannels);
      }
    }
    for(let i=0;i<size;i++)rms[i]=Math.sqrt(rms[i]);
    return {peaks,rms};
  }
  function surface(canvas){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(window.devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    return {w,h,ctx};
  }
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  function drawScope(buffer,time){
    const surfaceInfo=surface(byId('live-signal'));
    if(!surfaceInfo||reducedMotion.matches)return;
    const {ctx,w,h}=surfaceInfo;
    const first=Math.floor(time*buffer.sampleRate);
    // Display the actual 20 ms window at the playback position, per channel.
    for(let c=0;c<buffer.numberOfChannels;c++){
      const samples=buffer.getChannelData(c);
      ctx.beginPath();ctx.strokeStyle=c?'#d5b482':'#ace6ba';
      ctx.globalAlpha=c?.65:1;
      for(let x=0;x<w;x++){
        const sample=samples[first+Math.floor(x/w*.02*buffer.sampleRate)]||0;
        const y=h*(.5-.47*Math.max(-1,Math.min(1,sample)));
        if(x===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  function clock(seconds){
    const whole=Math.floor(seconds);
    return Math.floor(whole/60)+':'+String(whole%60).padStart(2,'0');
  }
  function drawWave(){
    if(!active)return;
    const surfaceInfo=surface(wave);if(!surfaceInfo)return;
    const {w,h,ctx}=surfaceInfo, length=active.buffer.duration;
    const time=Math.min(length,player.currentTime||0),head=w*time/length;
    const left=w*startInput.valueAsNumber/length,right=w*endInput.valueAsNumber/length;
    ctx.fillStyle='#263b2f';ctx.fillRect(left,0,right-left,h);
    const {peaks,rms}=active.shape;
    for(let x=0;x<w;x+=3){
      const from=Math.floor(x/w*peaks.length),end=Math.min(peaks.length,Math.ceil((x+3)/w*peaks.length));
      let peak=0,energy=0;
      for(let i=from;i<end;i++){peak=Math.max(peak,peaks[i]);energy+=rms[i]*rms[i];}
      const outer=Math.max(1,Math.min(1,peak)*(h-12));
      const inner=Math.max(1,Math.min(1,Math.sqrt(energy/(end-from)))*(h-12));
      ctx.fillStyle=x<head?'#c89963':'#659079';ctx.fillRect(x,(h-outer)/2,2,outer);
      ctx.fillStyle=x<head?'#ffdb9a':'#b2ddbc';ctx.fillRect(x,(h-inner)/2,2,inner);
    }
    ctx.fillStyle='#89ac91';ctx.fillRect(left,0,1,h);ctx.fillRect(right-1,0,1,h);
    ctx.fillStyle='#fff2cc';ctx.fillRect(Math.min(head,w-2),0,2,h);
    ctx.beginPath();ctx.moveTo(head-4,0);ctx.lineTo(head+5,0);ctx.lineTo(head,7);ctx.fill();
    const elapsed=clock(time)+' / '+clock(length);
    if(byId('wave-clock').textContent!==elapsed)byId('wave-clock').textContent=elapsed;
    drawScope(active.buffer,time);
  }
  let waveFrame=0;
  function updateTransport(){
    cancelAnimationFrame(waveFrame);waveFrame=0;
    if(auditionEnd!==null&&player.currentTime>=auditionEnd){auditionEnd=null;player.pause();}
    drawWave();
    if(!player.paused&&!player.ended&&!document.hidden&&wave.clientWidth)waveFrame=requestAnimationFrame(updateTransport);
  }
  for(const event of ['play','pause','ended','seeked','seeking','loadedmetadata','timeupdate'])player.addEventListener(event,updateTransport);
  document.addEventListener('visibilitychange',updateTransport);

  function selectTake(index){
    player.pause();auditionEnd=null;active=takes[index];versionMenu.sync(index);
    document.dispatchEvent(new CustomEvent('listening-take', {detail: active.activity}));
    player.src=active.url;
    const download=byId('download-take');
    download.href=active.url;
    download.download=active.filename;
    download.hidden=false;
    const end=Math.floor(active.buffer.duration*100)/100;
    startInput.max=end;endInput.max=end;startInput.value=0;endInput.value=Math.min(end,6);
    drawWave();
  }
  function addTake(buffer,label,prompt){
    const filename='Mind-Composer-'+label.replace(/[^\p{L}\p{N}]+/gu,'-').replace(/-$/,'')+'.wav';
    const take={buffer,prompt,filename,shape:envelope(buffer),activity:musicActivity(buffer),url:URL.createObjectURL(wav(buffer))};
    takes.push(take);versionMenu.add(takes.length-1,label);selectTake(takes.length-1);
  }
  new ResizeObserver(updateTransport).observe(wave);
  startInput.oninput=endInput.oninput=drawWave;
  let anchor=null, dragged=false;
  function waveTime(event){
    const box=wave.getBoundingClientRect();
    return Math.max(0, Math.min(Number(endInput.max),(event.clientX-box.left)/box.width*active.buffer.duration));
  }
  wave.onpointerdown=event=>{
    if(busy||!active)return;
    dragged=false;anchor=waveTime(event);wave.setPointerCapture(event.pointerId);
  };
  wave.onpointermove=event=>{
    if(anchor===null)return;
    const t=waveTime(event);
    if(!dragged&&Math.abs(t-anchor)*wave.clientWidth/active.buffer.duration<4)return;
    dragged=true;startInput.value=Math.min(t,anchor).toFixed(2);endInput.value=Math.max(t,anchor).toFixed(2);drawWave();
  };
  wave.onpointerup=event=>{
    if(anchor!==null&&!dragged){auditionEnd=null;player.currentTime=waveTime(event);drawWave();}
    anchor=null;
  };
  wave.onpointercancel=()=>{anchor=null};
  function selection(){
    const start=startInput.valueAsNumber,end=endInput.valueAsNumber;
    if(!(start>=0&&end>start&&end<=active.buffer.duration))throw Error('Choose an end time after the start, inside this track.');
    return {start,end};
  }
  const report=message=>{byId('room-status').textContent=message};
  byId('play-range').onclick=async()=>{
    try{const {start,end}=selection();player.currentTime=start;auditionEnd=end;await player.play();}
    catch(error){report(error.message)}
  };
  player.addEventListener('pause',()=>{auditionEnd=null});
  function controls(){
    byId('generate-track').disabled=busy||!ready;
    byId('revise-track').disabled=busy||!active||!ready;
    for(const field of [picker,startInput,endInput,byId('clip-length'),byId('music-prompt'),byId('edit-prompt')])field.disabled=busy;
  }
  async function generate(edit){
    if(busy)return;
    busy=true;
    controls();
    const status=byId(edit?'room-status':'generate-status');
    try{
      if(!ready){
        status.textContent='Checking the local music server…';
        if(!await connect()){status.textContent=byId('connection-status').textContent;return;}
      }
      audioContext ||= new (window.AudioContext||window.webkitAudioContext)();
      const original=active, editText=byId(edit?'edit-prompt':'music-prompt').value.trim();
      if(!editText)throw Error('Describe the sound you want.');
      const range=edit?selection():null;
      const durationMs=edit?Math.round((range.end-range.start)*1000):Number(byId('clip-length').value)*1000;
      if(durationMs<3000)throw Error('Select at least 3 seconds to generate a replacement.');
      const prompt=edit?('Musical context: '+original.prompt.slice(0,900)+'. For this passage: '+editText):editText;
      status.textContent=edit?'Generating a replacement passage…':'Generating your track…';
      const res=await fetch('/api/music',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt,durationMs})});
      if(!res.ok){const data=await res.json().catch(()=>({}));throw Error((data.code ? data.code+' · ' : '')+(data.error||'Generation failed (HTTP '+res.status+').'));}
      const bytes=await res.arrayBuffer(), decoded=await audioContext.decodeAudioData(bytes);
      const buffer=edit?spliceAudio(original.buffer,decoded,Math.round(range.start*original.buffer.sampleRate),Math.round(range.end*original.buffer.sampleRate)):decoded;
      const label=edit?'Edit '+range.start+'–'+range.end+' s':editText.slice(0,48);
      addTake(buffer,'Take '+takes.length+' · '+label,edit?original.prompt+'; '+editText:editText);
      if(edit){startInput.value=range.start;endInput.value=range.end;drawWave();}
      status.textContent=edit?'New version ready. Switch versions to compare.':'Track ready to play below.';
    }catch(error){status.textContent=error.message||'Generation failed.';}
    finally{busy=false;controls();connect();}
  }
  byId('compose-form').onsubmit=e=>{e.preventDefault();generate(false)};
  byId('edit-form').onsubmit=e=>{e.preventDefault();generate(true)};

  // A small original sample makes the editor playable before connecting an account.
  function loadDemo(){
    audioContext=new (window.AudioContext||window.webkitAudioContext)();
    const rate=audioContext.sampleRate, sample=audioContext.createBuffer(1,rate*12,rate);
    const notes=[293.665,349.228,440,391.995,329.628,391.995,349.228,293.665], channel=sample.getChannelData(0);
    for(let i=0;i<channel.length;i++){
      const t=i/rate, beat=Math.floor(t/.75), age=t% .75, hz=notes[beat%notes.length], phase=2*Math.PI*hz*age;
      const envelope=Math.min(1,age/.015, (.75-age)/.045)*Math.exp(-3.2*age);
      channel[i]=.36*envelope*(Math.sin(phase)+.18*Math.sin(2*phase));
    }
    addTake(sample,'Demo · Soft keys','A gentle four-note keyboard motif at 80 BPM');
  }
  async function connect(){
    const status=byId('connection-status');
    ready=false;
    try {
      const response=await fetch('/api/status',{cache:'no-store',signal:AbortSignal.timeout(6000)});
      const state=await response.json();
      ready=state.ready===true;
      status.textContent=state.message;
    } catch {
      status.textContent='Live generation is unavailable. The demo player is still available.';
    }
    controls();
    return ready;
  }
  controls();
  window.addEventListener('hashchange',()=>{if(location.hash==='#listening')connect();});
  connect();
  try{loadDemo();controls();}
  catch{report('The demo player could not start. Check that audio is enabled in your browser.');}
})();
