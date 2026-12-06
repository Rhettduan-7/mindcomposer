import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
const assets=Object.create(null);
for(const name of ['index.html','style.css','studio.js','brain.js','listening.js']){
  const type=name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html';
  assets['/'+name]={type:type+'; charset=utf-8',data:await readFile('web/'+name,'utf8')};
}
const names=(await readdir('web/soundtracks')).filter(n=>n.endsWith('.mp3')).sort();
assets['/api/motifs']={type:'application/json',data:JSON.stringify(names)};
for(const name of names){
  assets['/soundtracks/'+encodeURIComponent(name)]={type:'audio/mpeg',binary:true,data:(await readFile('web/soundtracks/'+name)).toString('base64')};
}
await mkdir('dist/server',{recursive:true});
await writeFile('dist/server/index.js','const assets = '+JSON.stringify(assets)+';\n'+await readFile('worker.mjs','utf8'));
