import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cctvVisualFeedKind,
  isCctvVideoFeedCamera,
  normalizeCctvFeedType,
} from './cctvFeedKind.js';

test('CCTV feed kinds preserve canonical video types and unknown classifications', () => {
  assert.equal(normalizeCctvFeedType('mjpg'), 'mjpeg');
  assert.equal(normalizeCctvFeedType('stream'), 'hls');
  assert.equal(normalizeCctvFeedType('jpeg'), 'image');
  assert.equal(isCctvVideoFeedCamera({ feedType: 'mp4' }), true);
  assert.equal(isCctvVideoFeedCamera({ browserMediaUrl: 'blob:camera' }), true);
  assert.equal(cctvVisualFeedKind({ feedType: 'hls' }), 'video');
  assert.equal(cctvVisualFeedKind({ feedKind: 'still', feedType: 'image' }), 'still');
  assert.equal(cctvVisualFeedKind({ feedType: 'image' }), 'unknown');
});
