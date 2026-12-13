import '../testSupport/registerDom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cameraIdsInView,
  cameraRegion,
  cameraViewAvailable,
  countryCameraRows,
} from './cameraWallModel.js';

const countries = [
  { code: 'US', name: 'United States', continent: 'North America' },
  { code: 'BR', name: 'Brazil', continent: 'South America' },
  {
    code: 'MV',
    name: 'Maldives',
    continent: 'Seven seas (open ocean)',
    region: 'Asia',
  },
  { code: 'AQ', name: 'Antarctica', continent: 'Antarctica' },
];

test('Natural Earth continents group both Americas and use source region fallbacks', () => {
  assert.equal(cameraRegion('North America'), 'Americas');
  assert.equal(cameraRegion('South America'), 'Americas');
  assert.equal(cameraRegion('Seven seas (open ocean)', 'Asia'), 'Asia');
  assert.equal(cameraRegion('Antarctica'), null);

  const rows = countryCameraRows({
    countries,
    cameras: [],
    byCamera: new Map(),
    region: 'americas',
    locale: 'en',
  });
  assert.deepEqual(
    rows.map((row) => row.country.code),
    ['BR', 'US'],
  );
});

test('near-view rows use the settled ground rectangle and retain empty countries', () => {
  const where = {
    center: { lat: 0, lon: 0 },
    rect: { west: -1, east: 1, south: -1, north: 1 },
    groundFootprint: true,
    heightM: 40_000,
  };
  const cameras = [
    { id: 'near', lat: 0, lon: 0 },
    { id: 'far', lat: 20, lon: 20 },
  ];
  assert.equal(cameraViewAvailable(where), true);
  assert.deepEqual([...cameraIdsInView(cameras, where)], ['near']);
  assert.equal(cameraViewAvailable({ ...where, groundFootprint: false }), false);

  const rows = countryCameraRows({
    countries: [countries[0], countries[1]],
    cameras,
    byCamera: new Map([
      ['near', 'US'],
      ['far', 'US'],
    ]),
    inViewIds: cameraIdsInView(cameras, where),
    locale: 'en',
  });
  assert.equal(rows.find((row) => row.country.code === 'US').cameraCount, 1);
  assert.equal(rows.find((row) => row.country.code === 'BR').state, 'no-feeds');
});

test('video-only rows exclude snapshots and unknown feeds without inventing types', () => {
  const cameras = [
    { id: 'video', feedType: 'hls' },
    { id: 'still', feedKind: 'still', feedType: 'image' },
    { id: 'unknown', feedType: 'image' },
  ];
  const rows = countryCameraRows({
    countries: [countries[0], countries[2], countries[3]],
    cameras,
    byCamera: new Map([
      ['video', 'US'],
      ['still', 'US'],
      ['unknown', 'MV'],
    ]),
    videoOnly: true,
    locale: 'en',
  });
  const us = rows.find((row) => row.country.code === 'US');
  const maldives = rows.find((row) => row.country.code === 'MV');
  const antarctica = rows.find((row) => row.country.code === 'AQ');
  assert.equal(us.cameraCount, 1);
  assert.equal(us.videoCount, 1);
  assert.equal(us.snapshotCount, 0);
  assert.equal(us.unknownCount, 0);
  assert.equal(maldives.cameraCount, 0);
  assert.equal(maldives.state, 'no-video');
  assert.equal(antarctica.cameraCount, 0);
  assert.equal(antarctica.state, 'no-feeds');
});
