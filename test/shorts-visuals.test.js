import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { downloadVisuals } from '../server/shorts-render.js';

test('Commons thumbnails work and redirects outside Wikimedia fall back to the original', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'shorts-visuals-'));
  t.after(async () => {
    for (const file of await readdir(folder)) await unlink(join(folder, file));
    await rmdir(folder);
  });
  const images = ['First', 'Second'].map((name) => ({
    title: `File:${name}.jpg`,
    imageinfo: [{
      descriptionurl: `https://commons.wikimedia.org/wiki/File:${name}.jpg`,
      thumburl: `https://thumb.wikimedia.org/wikipedia/commons/thumb/${name}.jpg`,
      url: `https://upload.wikimedia.org/wikipedia/commons/${name}.jpg`,
      extmetadata: { LicenseShortName: { value: 'Public domain' }, Artist: { value: 'Archive' } },
    }],
  }));
  const requests = [];
  const request = async (url) => {
    const { hostname, pathname } = new URL(url);
    if (hostname === 'commons.wikimedia.org') return Response.json({ query: { pages: images } });
    requests.push(String(url));
    if (hostname === 'thumb.wikimedia.org' && pathname.endsWith('/Second.jpg')) {
      return Response.redirect('https://other.example/image.jpg');
    }
    assert.ok(hostname === 'thumb.wikimedia.org' || hostname === 'upload.wikimedia.org');
    return new Response(pathname, { headers: { 'Content-Type': 'image/jpeg' } });
  };
  const visuals = images.map(({ imageinfo: [image] }) => ({ url: image.descriptionurl }));
  const assets = await downloadVisuals(visuals, folder, AbortSignal.timeout(2000), request);
  assert.equal(assets.length, 2);
  assert.equal(await readFile(join(folder, assets[0].name), 'utf8'), '/wikipedia/commons/thumb/First.jpg');
  assert.equal(await readFile(join(folder, assets[1].name), 'utf8'), '/wikipedia/commons/Second.jpg');
  assert.deepEqual(requests, [images[0].imageinfo[0].thumburl, images[1].imageinfo[0].thumburl, images[1].imageinfo[0].url]);
});
