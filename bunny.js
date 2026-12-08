const { createHash } = require('node:crypto');
const GUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const filePattern = /^lesson-bunny-([a-f0-9-]{36})\.mp4$/i;
const videoId = file => {
  const id = filePattern.exec(file)?.[1];
  return id && GUID.test(id) ? id : null;
};
const sha = value => createHash('sha256').update(value).digest('hex');
function fail(message, status = 503) { throw Object.assign(Error(message), { status }); }
function config() {
  const { BUNNY_STREAM_LIBRARY_ID: library, BUNNY_STREAM_API_KEY: key, BUNNY_STREAM_TOKEN_KEY: tokenKey } = process.env;
  if (!/^\d+$/.test(library || '') || !key || !tokenKey) fail('Check Bunny Stream credentials');
  return { library, key, tokenKey };
}
async function request(path, method = 'GET', body) {
  const { library, key } = config();
  const r = await fetch(`https://video.bunnycdn.com/library/${library}/videos${path}`, {
    method, headers: { AccessKey: key, accept: 'application/json', ...(body ? {'Content-Type': 'application/json'} : {}) },
    ...(body ? {body: JSON.stringify(body)} : {}), signal: AbortSignal.timeout(12000)
  });
  if (!r.ok) fail('Bunny Stream request failed');
  return r.json();
}
async function create(title) {
  const { library, key } = config();
  const video = await request('', 'POST', { title });
  if (!GUID.test(video.guid || '')) fail('Bunny Stream did not return a video ID');
  const id = video.guid.toLowerCase();
  const expires = Math.floor(Date.now() / 1000) + 3 * 3600;
  return { provider: 'bunny', file: `lesson-bunny-${id}.mp4`, endpoint: 'https://video.bunnycdn.com/tusupload',
    headers: { AuthorizationSignature: sha(library + key + expires + id), AuthorizationExpire: String(expires), LibraryId: library, VideoId: id } };
}
async function info(file) {
  const id = videoId(file);
  if (!id) fail('Invalid Bunny video ID', 400);
  const v = await request('/' + id);
  if (String(v.guid).toLowerCase() !== id.toLowerCase()) fail('Invalid Bunny Stream response');
  return v;
}
function uploaded(v) {
  return [1,2,3,4,7,9,10,12,13].includes(Number(v.status)) || (Number(v.status) === 0 && (Number(v.length) > 0 || Number(v.storageSize) > 0));
}
function playable(v) {
  return [3,4,9,10,12,13].includes(Number(v.status)) || (Number(v.status) === 2 && Boolean(v.availableResolutions));
}
function embed(file) {
  const { library, tokenKey } = config();
  const id = videoId(file);
  if (!id) fail('Invalid Bunny video ID', 400);
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const token = sha(tokenKey + id + expires);
  return `https://player.mediadelivery.net/embed/${library}/${id}?token=${token}&expires=${expires}&autoplay=false`;
}
async function check() { await request('?page=1&itemsPerPage=1'); return true; }
module.exports = { create, info, uploaded, playable, embed, check, videoId };
