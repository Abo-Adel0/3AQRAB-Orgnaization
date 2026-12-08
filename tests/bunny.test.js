const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const bunny = require('../bunny');
const sha = s => createHash('sha256').update(s).digest('hex');
test('Bunny credentials stay server-side and upload and embed tokens have correct signatures', async () => {
  const guid = '12345678-abcd-4321-9876-123456789abc';
  const old = global.fetch;
  Object.assign(process.env, { BUNNY_STREAM_LIBRARY_ID: '123', BUNNY_STREAM_API_KEY: 'upload-secret', BUNNY_STREAM_TOKEN_KEY: 'embed-secret' });
  global.fetch = async (url, opts) => {
    assert.equal(url, 'https://video.bunnycdn.com/library/123/videos');
    assert.equal(opts.method, 'POST');
    assert.equal(opts.headers.AccessKey, 'upload-secret');
    return Response.json({guid});
  };
  try {
    const grant = await bunny.create('Demo');
    assert.equal(bunny.videoId(grant.file), guid);
    assert.equal(grant.headers.AuthorizationSignature, sha('123upload-secret' + grant.headers.AuthorizationExpire + guid));
    assert.ok(!JSON.stringify(grant).includes('upload-secret'));
    assert.ok(!JSON.stringify(grant).includes('embed-secret'));
    const url = new URL(bunny.embed(grant.file));
    assert.equal(url.origin, 'https://player.mediadelivery.net');
    assert.equal(url.searchParams.get('token'), sha('embed-secret' + guid + url.searchParams.get('expires')));
    assert.ok(!bunny.uploaded({ status: 6 }));
    assert.ok(!bunny.uploaded({ status: 0, length: 0, storageSize: 0 }));
    assert.ok(bunny.uploaded({ status: 7 }));
    assert.ok(!bunny.playable({ status: 7 }));
    assert.ok(bunny.playable({ status: 4 }));
    assert.ok(!bunny.playable({ status: 5 }));
    assert.equal(bunny.videoId('lesson-bunny-' + 'a'.repeat(36) + '.mp4'), null);
  } finally { global.fetch = old; }
});
