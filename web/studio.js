const stages = [
  ['Imagine','Hear it in your head.',
    'Have you ever heard a melody in your head that you could almost hum, but had no idea what style to call it or how to play it on an instrument?',
    'When people listen to a familiar melody or imagine it in silence, their brain activity carries clues about pitch and timing. In one study, researchers used scalp EEG to match an imagined passage to one of several Bach scores.'
  ],
  ['Record','Capture a signal.',
    'Mind Composer proposes a pair of over-ear headphones with a noninvasive brain–computer interface. As you listen to different melodies and styles, scalp electrodes along the headband pick up changes in electrical activity. Inside the earcup, the EEG Capturer takes short, time-stamped snapshots of those signals and pairs each one with the passage you heard.',
    'When you imagine a melody in silence, the EEG Capturer would take a fresh snapshot and pass it to the Pattern Recognizer. We could train this model by pairing recordings, scores, and style labels with EEG data collected as people hear and imagine the same passages. Separate fMRI recordings from lab studies could provide additional training data.'
  ],
  ['Decode','Trace the contour.',
    'From a new EEG snapshot, the Pattern Recognizer might estimate where your melody rises or falls, pick out its rhythm, and suggest a few notes or a short sequence. It would draw on patterns learned from examples of people listening to and imagining music. You could hear the phrase in a few likely styles and choose the one closest to what you imagined.',
    'In our proposed decoder, an initial convolutional layer would look for brief changes in each EEG channel. A second layer would combine those features across channels, and a pooling layer would summarize the time window. The model would output a vector of musical estimates. Mind Composer could save one vector per snapshot as a row in its internal CSV dataset.'
  ],
  ['Translate','Describe the phrase.',
    'The Mind Composer headphones could connect to a computer by cable or wirelessly. As each EEG snapshot is decoded, the Pattern Recognizer would read the latest feature vector from its dataset and translate the estimates into musical instructions. The headset would send the resulting text prompt to a music generation agent on the computer, which could use ElevenLabs to compose the phrase.',
    'Take the example from Decode. A pitch change of +2 suggests a whole step up, and 84 BPM sets the pulse. The jazz score of 0.62 leaves room for interpretation, so the prompt offers jazz as a style to try.'
  ],
  ['Compose','Give the idea a voice.','The translated prompt arrives in the ElevenLabs music composer. When you choose Generate music in the Listening Room, Mind Composer sends the prompt to the ElevenLabs Music API and adds the returned audio as a new take. Generate another take from the same prompt, then use Track versions on your computer to listen and choose the one closest to the melody you imagined.'],
  ['Refine','Which take feels right?',
    'Eleven Music would generate several takes from the same prompt. You would choose a few to audition while the Mind Composer headphones record your EEG. A model calibrated to your own listening responses would use those recordings to estimate how much you liked each take.',
    'In this proposed reinforcement learning loop, that estimate serves as a reward. If no take earns a clear positive response, the Pattern Recognizer would update how it chooses prompt edits and ask Eleven Music for another set. The loop ends when you confirm a favorite.'
  ]
];
const list=document.querySelector('#stages');
const stageContent = document.querySelector('#stage-content');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let selectedStage = -1;
let stageAnimation;

// The score, sound, travelling notes and chart share a clock. The traces are
// synthetic examples of onset-locked responses, not recordings from the study.
function setupListeningExample() {
  const figure = document.querySelector('#listening-example');
  const button = figure.querySelector('button');
  const score = figure.querySelector('.score-strip');
  const traces = figure.querySelector('.eeg-traces');
  const pitches = [62, 65, 69, 67];
  const onsets = [.65, 1.38, 1.8, 2.78];
  const duration = 3.8;
  let audio, source, start, frame, generation = 0;
  let initializedBrain = false;

  function surface(canvas) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return null;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const width = Math.round(w*ratio), height = Math.round(h*ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,w,h);
    return {ctx,w,h};
  }

  function draw(time, playing) {
    const staff = surface(score), chart = surface(traces);
    if (!staff || !chart) return;
    const {ctx,w,h} = staff;
    const center = h*.52;
    ctx.strokeStyle = '#394c40';
    for (let j=-2;j<=2;j++) {
      ctx.beginPath();ctx.moveTo(0,center+j*6);ctx.lineTo(w,center+j*6);ctx.stroke();
    }
    pitches.forEach((pitch,i) => {
      const restingX = 7+(w-24)*i/4;
      const travel = playing ? Math.max(0,Math.min(1,(time-onsets[i]+.46)/.46)) : 0;
      if (travel===1) return;
      const x = restingX + (w-restingX)*travel;
      const y = center + (66-pitch)*2;
      ctx.fillStyle = ctx.strokeStyle = travel ? '#ffd498' : '#bfe7c4';
      ctx.beginPath();ctx.ellipse(x,y,4.8,3.2,-.35,0,2*Math.PI);ctx.fill();
      ctx.beginPath();ctx.moveTo(x+4,y);ctx.lineTo(x+4,y-17);ctx.stroke();
    });
    const g=chart.ctx, left=23, span=Math.max(1,chart.w-left-5);
    const yBase=[.2,.48,.76].map(f=>f*chart.h);
    g.font='10px ui-monospace, monospace';
    function xpos(t){return left+span*t/duration;}
    g.strokeStyle='#4d5142';g.setLineDash([2,4]);
    for (const onset of onsets) {
      g.beginPath();g.moveTo(xpos(onset),4);g.lineTo(xpos(onset),chart.h-15);g.stroke();
    }
    g.setLineDash([]);
    yBase.forEach((baseline,ch) => {
      g.fillStyle='#b7c5b9';g.fillText(['Fz','Cz','Pz'][ch],1,baseline+3);
      g.strokeStyle=['#bcdfbc','#c9d9a7','#9bcac1'][ch];g.beginPath();
      const limit = Math.ceil(span*Math.min(1,time/duration));
      for(let x=0;x<=limit;x++){
        const t=x/span*duration;
        let v=1.4*Math.sin(24*t+ch)+.9*Math.sin(51*t+ch*2)+.8*Math.sin(13*t-ch);
        for(const onset of onsets){
          const age=t-onset;
          if(age>=0 && age<.5){
            const peak=(delay,width)=>Math.exp(-(((age-delay)/width)**2));
            v += [1,.8,.42][ch]*(10*peak(.105,.052)-7*peak(.21,.077));
          }
        }
        if(x===0)g.moveTo(left+x,baseline+v);else g.lineTo(left+x,baseline+v);
      }
      g.stroke();
    });
    g.fillStyle='#a1ada2';g.fillText('0 s',left,chart.h-2);
    g.textAlign='right';g.fillText(duration+' s',chart.w-3,chart.h-2);g.textAlign='left';
  }

  function stop() {
    generation++;
    cancelAnimationFrame(frame);
    if (source) {
      source.onended=null;source.stop();source.disconnect();source=null;
    }
    document.dispatchEvent(new CustomEvent('example-playback',{detail:null}));
    button.textContent='▶  Play example';
    if (!figure.hidden) draw(duration,false);
  }

  button.onclick = async () => {
    if (source || button.textContent.includes('Stop')) {stop();return;}
    const request=++generation;
    button.textContent='■  Stop';
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      await audio.resume();
      if (request!==generation) return;
      const rate=audio.sampleRate, buffer=audio.createBuffer(1,Math.ceil(duration*rate),rate);
      const samples=buffer.getChannelData(0);
      pitches.forEach((pitch,i)=>{
        const hz=440*2**((pitch-69)/12);
        const offset=Math.round(onsets[i]*rate);
        const length=Math.min(.7,(onsets[i+1]??duration)-onsets[i]-.04);
        for(let n=0;n<length*rate;n++){
          const t=n/rate, phase=2*Math.PI*hz*t;
          const gain=.22*Math.min(1,t/.012,(length-t)/.04)*Math.exp(-4*t);
          samples[offset+n]=gain*(Math.sin(phase)+.24*Math.sin(2*phase));
        }
      });
      const activity=musicActivity(buffer);
      source=audio.createBufferSource();source.buffer=buffer;source.connect(audio.destination);
      start=audio.currentTime;source.onended=stop;source.start(start);
      document.dispatchEvent(new CustomEvent('example-playback',{detail:{activity,time:()=>audio.currentTime-start}}));
      function tick(){
        const reduced=motionPreference.matches;
        draw(reduced?duration:audio.currentTime-start,!reduced);
        if(!reduced)frame=requestAnimationFrame(tick);
      }
      tick();
    } catch {stop();button.textContent='Retry audio';}
  };
  new ResizeObserver(()=>{if(!source)draw(duration,false);}).observe(traces);
  window.addEventListener('pagehide',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  return {
    show(active){
      figure.hidden=!active;
      if (active && !initializedBrain) {
        renderBrain(figure.querySelector('.example-brain'),false,'example-playback');
        initializedBrain=true;
      }
      if (!active) stop();
    },
    stop
  };
}
const listeningExample = setupListeningExample();

const composePreview = document.querySelector('#compose-preview');
const composeImage = composePreview.querySelector('img');
const composePrompt = [...document.querySelectorAll('.translate-output blockquote span')].map(span=>span.textContent.trim()).join(' ');
const typedPrompt = document.querySelector('#compose-typing');
document.querySelector('#compose-description').textContent = composePrompt;
composeImage.addEventListener('load',()=>composePreview.classList.add('has-image'));
if (composeImage.complete && composeImage.naturalWidth) composePreview.classList.add('has-image');
document.querySelector('#use-compose-prompt').addEventListener('click',()=>{
  const field = document.querySelector('#music-prompt');
  if (!field.value.trim()) {
    field.value = composePrompt;
    field.dispatchEvent(new Event('input',{bubbles:true}));
  }
});
let typingFrame;
function showComposePreview(active) {
  cancelAnimationFrame(typingFrame);
  composePreview.hidden = !active;
  if (!active) return;
  typedPrompt.textContent = motionPreference.matches ? composePrompt : '';
  if (motionPreference.matches) return;
  const start = performance.now() + 450;
  function type(now) {
    const count = Math.max(0,Math.floor((now-start)/40));
    typedPrompt.textContent = composePrompt.slice(0,count);
    if (count < composePrompt.length) typingFrame = requestAnimationFrame(type);
  }
  typingFrame = requestAnimationFrame(type);
}

function renderStage(index) {
  document.getElementById('refine-loop').hidden = index !== 5;
  showComposePreview(index === 4);
  listeningExample.show(index === 0);
  document.getElementById('record-headset').hidden = index !== 1;
  document.getElementById('decode-flow').hidden = index !== 2;
  document.getElementById('translate-flow').hidden = index !== 3;
  const [label,title,...paragraphs]=stages[index];
  document.querySelector('#stage-label').textContent='Stage '+(index+1)+' / '+label;
  document.querySelector('#stage-title').textContent=title;
  const copy = document.querySelector('#stage-copy');
  copy.replaceChildren(...paragraphs.map(text => {
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    return paragraph;
  }));
}

function settleStage() {
  stageAnimation?.cancel();
  stageAnimation = null;
  renderStage(selectedStage);
}

function showStage(index) {
  if (index === selectedStage) return;
  const previous = selectedStage;
  if (previous === 0) listeningExample.stop();
  selectedStage = index;
  [...list.children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  if (previous < 0 || motionPreference.matches || !stageContent.animate) {
    settleStage();
    return;
  }

  const direction = index > previous ? 1 : -1;
  const style = getComputedStyle(stageContent);
  const from = {opacity: style.opacity, transform: style.transform};
  stageAnimation?.cancel();
  const exit = stageContent.animate([
    from, {opacity: 0, transform: 'translateY(' + (-10 * direction) + 'px)'}
  ], {duration: 240, easing: 'cubic-bezier(.38,0,.52,1)', fill: 'both'});
  stageAnimation = exit;
  exit.onfinish = () => {
    if (stageAnimation !== exit) return;
    renderStage(index);
    exit.cancel();
    const enter = stageContent.animate([
      {opacity: 0, transform: 'translateY(' + (22 * direction) + 'px)'},
      {opacity: 1, transform: 'none'}
    ], {duration: 860, easing: 'cubic-bezier(.18,.64,.22,1)'});
    stageAnimation = enter;
    enter.onfinish = () => {
      if (stageAnimation === enter) stageAnimation = null;
    };
  };
}
stages.forEach(([label],i)=>{
  const b=document.createElement('button');b.textContent=label;b.onclick=()=>showStage(i);list.append(b);
});
showStage(0);
// A session owns a short queue. Starting another session cancels pending loads
// and stops the active source before the next track can light up the sculpture.
const motifStatus = document.getElementById('audio-status');
const stopButton = document.getElementById('stop-motif');
const importButton = document.getElementById('choose-motifs');
const localTracks = document.getElementById('motif-files');
const demoMotifs = [
  {name:'First light', notes:[293.665,349.228,440,391.995], step:.33},
  {name:'After hours', notes:[261.626,329.628,391.995,493.883,391.995], step:.45},
  {name:'Undertow', notes:[220,329.628,293.665,246.942,220], step:.29}
];
let motifContext, session, activeSource, lastTrack;

function demoBuffer(track) {
  const rate = 22050;
  const buffer = motifContext.createBuffer(1, Math.ceil(rate * (track.notes.length * track.step + .75)), rate);
  const pcm = buffer.getChannelData(0);
  track.notes.forEach((frequency, index) => {
    const offset = Math.round(index * track.step * rate);
    for (let i = 0; i < rate * .9 && offset+i < pcm.length; i++) {
      const t = i / rate, angle = 2 * Math.PI * frequency * t;
      const envelope = Math.min(1,t/.015) * Math.exp(-6*t);
      pcm[offset+i] += .28 * envelope * (Math.sin(angle) + .24*Math.sin(2*angle));
    }
  });
  return buffer;
}

function selectMotifs(tracks) {
  const choices = tracks.filter(track => track.name !== lastTrack);
  const pick = list => list[Math.floor(Math.random()*list.length)];
  const first = pick(choices.length ? choices : tracks);
  const others = tracks.filter(track => track !== first);
  return others.length && Math.random() < .5 ? [first, pick(others)] : [first];
}

function stopMotifs() {
  session?.abort();
  session = null;
  if (activeSource) {
    activeSource.onended = null;
    activeSource.stop();
    activeSource.disconnect();
    activeSource = null;
  }
  document.dispatchEvent(new CustomEvent('motif-playback', {detail:null}));
  stopButton.hidden = true;
  motifStatus.textContent = '';
}

const library = document.getElementById('motif-library');
const trackList = document.getElementById('motif-list');
const embeddedCatalog = document.getElementById('bundled-motifs');
let bundledTracks;
function offlineTracks() {
  if (!embeddedCatalog) return demoMotifs;
  bundledTracks ??= JSON.parse(embeddedCatalog.textContent);
  return bundledTracks;
}

async function motifCatalog(signal) {
  if (localTracks.files.length) return Array.from(localTracks.files, file => ({name:file.name,file}));
  if (location.protocol === 'file:' || embeddedCatalog) return offlineTracks();
  const response = await fetch('/api/motifs',{signal,cache:'no-store'});
  if (!response.ok) throw new Error('Soundtrack library unavailable.');
  const names = await response.json();
  return names.length ? names.sort().map(name => ({name,url:'/soundtracks/'+encodeURIComponent(name)})) : demoMotifs;
}

async function showLibrary() {
  if (!library.open) return;
  try {
    const tracks = await motifCatalog();
    trackList.replaceChildren(...tracks.map(track => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = track.notes ? track.name+' (demo)' : track.name.replace(/\.[^.]+$/,'');
      button.onclick = () => hearMotifs(track);
      const item = document.createElement('li');
      item.append(button);
      return item;
    }));
  } catch {
    trackList.replaceChildren();
    motifStatus.textContent = 'Library unavailable. Choose audio files to play.';
    importButton.hidden = false;
  }
}
library.addEventListener('toggle', showLibrary);

async function hearMotifs(selectedTrack) {
  stopMotifs();
  const controller = new AbortController();
  session = controller;
  const {signal} = controller;
  stopButton.hidden = false;
  motifStatus.textContent = 'Choosing a motif…';
  try {
    motifContext ||= new (window.AudioContext || window.webkitAudioContext)();
    await motifContext.resume();
    if (signal.aborted) return;
    const tracks = selectedTrack ? [selectedTrack] : selectMotifs(await motifCatalog(signal));
    async function playAt(index) {
      if (signal.aborted) return;
      const track = tracks[index];
      let buffer;
      if (track.notes) {
        buffer = demoBuffer(track);
      } else {
        let bytes;
        if (track.base64) bytes = Uint8Array.from(atob(track.base64), char => char.charCodeAt(0)).buffer;
        else if (track.file) bytes = await track.file.arrayBuffer();
        else {
          const response = await fetch(track.url,{signal});
          if (!response.ok) throw new Error('Could not load '+track.name+'.');
          bytes = await response.arrayBuffer();
        }
        if (signal.aborted) return;
        buffer = await motifContext.decodeAudioData(bytes);
      }
      if (signal.aborted) return;
      const activity = musicActivity(buffer);
      const source = motifContext.createBufferSource();
      source.buffer = buffer;
      source.connect(motifContext.destination);
      activeSource = source;
      const start = motifContext.currentTime;
      source.onended = () => {
        source.disconnect();
        if (signal.aborted) return;
        activeSource = null;
        document.dispatchEvent(new CustomEvent('motif-playback',{detail:null}));
        if (index+1 < tracks.length) {
          motifStatus.textContent = 'Loading next motif…';
          playAt(index+1).catch(failed);
        } else stopMotifs();
      };
      source.start(start);
      lastTrack = track.name;
      document.dispatchEvent(new CustomEvent('motif-playback',{detail:{
        activity, time:() => motifContext.currentTime-start
      }}));
      const title = track.notes ? track.name+' (demo)' : track.name.replace(/\.[^.]+$/,'');
      motifStatus.textContent = 'Playing '+(index+1)+'/'+tracks.length+' · '+title;
    }
    await playAt(0);
  } catch (error) { failed(error); }
  function failed(error) {
    if (signal.aborted) return;
    stopMotifs();
    motifStatus.textContent = error.name === 'EncodingError' ? 'This track could not be decoded.' : 'Could not play the motif. Try again.';
  }
}
importButton.hidden = location.protocol !== 'file:';
importButton.onclick = () => localTracks.click();
localTracks.onchange = () => {
  stopMotifs();
  motifStatus.textContent = localTracks.files.length+' tracks selected.';
  showLibrary();
};
stopButton.onclick = stopMotifs;
document.querySelector('#play-idea').onclick = () => hearMotifs();
window.addEventListener('pagehide', stopMotifs);

// Hash routes also work when the standalone file is opened directly from disk.
const views = [...document.querySelectorAll('[data-view]')];

const transitions = new Map();
let currentView;

function transitionView(view, entering, direction) {
  const wasHidden = view.hidden;
  view.hidden = false;
  // Sampling before cancellation lets a quick reversal continue from this frame.
  const style = getComputedStyle(view);
  const from = wasHidden
    ? {opacity: 0, transform: 'translateY(' + (direction * 44) + 'px) scale(.984)'}
    : {opacity: style.opacity, transform: style.transform};
  transitions.get(view)?.cancel();
  const to = entering
    ? {opacity: 1, transform: 'none'}
    : {opacity: 0, transform: 'translateY(' + (-direction * 23) + 'px) scale(.978)'};
  const animation = view.animate([from, to], {
    duration: entering ? 1120 : 460,
    delay: entering && wasHidden ? 100 : 0,
    easing: entering ? 'cubic-bezier(.18,.64,.22,1)' : 'cubic-bezier(.38,0,.52,1)',
    fill: 'both'
  });
  transitions.set(view, animation);
  animation.onfinish = () => {
    if (transitions.get(view) !== animation) return;
    view.hidden = !entering;
    transitions.delete(view);
    animation.cancel();
  };
}

function navigate(moveFocus) {
  const route = location.hash.slice(1);
  const active = views.find(view => view.id === route)
    || document.getElementById(route === 'pathway' ? 'workflow' : 'home');
  const animate = moveFocus && currentView && !motionPreference.matches && typeof active.animate === 'function';
  const direction = views.indexOf(active) >= views.indexOf(currentView) ? 1 : -1;
  for (const view of views) {
    const entering = view === active;
    view.inert = !entering;
    if (animate && (entering || !view.hidden)) {
      transitionView(view, entering, direction);
    } else {
      transitions.get(view)?.cancel();
      transitions.delete(view);
      view.hidden = !entering;
    }
  }
  if (currentView?.id === 'home' && active !== currentView) stopMotifs();
  if (currentView?.id === 'workflow' && currentView !== active) listeningExample.stop();
  currentView = active;
  document.getElementById('home-link').hidden = active.id === 'home';
  const studioLink = document.getElementById('studio-link');
  const inListeningRoom = active.id === 'listening';
  studioLink.hash = inListeningRoom ? 'workflow' : 'listening';
  studioLink.textContent = inListeningRoom ? 'Workflow' : 'Listening room';
  const heading = active.querySelector('h1');
  document.title = 'Mind Composer — ' + (active.id === 'home' ? 'Hear the rhythm in your brain' : active.id === 'listening' ? 'Listening room' : heading.textContent);
  window.scrollTo(0, 0);
  if (moveFocus) heading.focus({preventScroll: true});
}
motionPreference.addEventListener('change', () => {
  if (motionPreference.matches) settleStage();
  navigate(false);
});
window.addEventListener('hashchange', () => navigate(true));
navigate(false);
