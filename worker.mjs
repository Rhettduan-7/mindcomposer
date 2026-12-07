const exhausted = 'Live generation is paused because the available credits could not cover a take. You can still play the demo and download your tracks.';
const unavailable = 'Live generation is awaiting setup. You can play the demo track now.';

async function generationPaused(env) {
  return !!await env.DB.prepare('SELECT 1 FROM music_generation_pause WHERE id = 1').first();
}

function json(body, status = 200) {
  return Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
}

async function musicAPI(request, env, path) {
  if (path === '/api/status' && request.method === 'GET') {
    if (!env.ELEVENLABS_API_KEY) return json({ready:false, message:unavailable});
    const ready = !await generationPaused(env);
    return json({ready, message:ready ? 'Live generation is open. Generate a track or revise a passage.' : exhausted});
  }
  if (path !== '/api/music' || request.method !== 'POST') return json({error:'Unknown route.'},404);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return json({error:'Open the Listening Room to generate a track.'},403);
  if (!env.ELEVENLABS_API_KEY) return json({error:unavailable},503);
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return json({error:'Expected JSON.'},415);
  if (Number(request.headers.get('Content-Length')) > 30000) return json({error:'Prompt is too long.'},413);
  let input;
  try { input = await request.json(); } catch { return json({error:'Invalid prompt.'},400); }
  const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : '';
  const ms = input?.durationMs;
  if (!prompt || prompt.length > 4100 || !Number.isInteger(ms) || ms < 3000 || ms > 60000) {
    return json({error:'Enter a prompt and choose a clip between 3 and 60 seconds.'},400);
  }
  if (await generationPaused(env)) return json({error:exhausted},402);
  const upstream = await fetch('https://api.elevenlabs.io/v1/music', {
    method:'POST', signal:AbortSignal.timeout(180000),
    headers:{'xi-api-key':env.ELEVENLABS_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({model_id:'music_v2',prompt,music_length_ms:ms})
  });
  if (!upstream.ok) {
    const {detail} = await upstream.json().catch(() => ({}));
    const reason = detail?.code || detail?.status;
    const code = typeof reason === 'string' && /^[a-z0-9_]{1,80}$/i.test(reason) ? reason : 'generation_error';
    if (['insufficient_credits','quota_exceeded','credit_limit_exceeded'].includes(code)) {
      await env.DB.prepare('INSERT OR IGNORE INTO music_generation_pause (id) VALUES (1)').run();
      return json({error:exhausted},402);
    }
    if (typeof detail?.message === 'string') {
      console.warn('Music API rejected request', upstream.status, code,
        detail.message.replaceAll(env.ELEVENLABS_API_KEY,'[redacted]').replaceAll(prompt,'[prompt]').slice(0,350));
    }
    return json({error:'ElevenLabs could not generate this take (HTTP '+upstream.status+').',code},502);
  }
  return new Response(upstream.body,{headers:{'Content-Type':'audio/mpeg','Cache-Control':'no-store'}});
}

export default {
  async fetch(request,env) {
    const path = new URL(request.url).pathname;
    if (path === '/api/status' || path === '/api/music') {
      try { return await musicAPI(request,env,path); }
      catch { return json({error:'The music service is currently unavailable.',ready:false,message:'The music service is currently unavailable.'},503); }
    }
    const asset = assets[path === '/' ? '/index.html' : path];
    if (!asset || !['HEAD','GET'].includes(request.method)) return new Response('Not found',{status:404});
    let body = null;
    if (request.method === 'GET') {
      body = asset.binary ? Uint8Array.from(atob(asset.data), c => c.charCodeAt(0)) : asset.data;
    }
    return new Response(body,{headers:{'Content-Type':asset.type,'Cache-Control':asset.binary ? 'public, max-age=86400' : 'no-cache'}});
  }
};
