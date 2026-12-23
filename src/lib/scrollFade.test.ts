import test from 'node:test';
import assert from 'node:assert/strict';
import { computeScrollFadeState } from './scrollFade';

test('returns non-scrollable when content fits inside viewport', () => {
  assert.deepEqual(computeScrollFadeState(0, 268, 222), {
    isScrollable: false,
    showTopFade: false,
    showBottomFade: false,
  });
});

test('treats sub-threshold overflow (<= 4px) as non-scrollable', () => {
  assert.deepEqual(computeScrollFadeState(0, 268, 272), {
    isScrollable: false,
    showTopFade: false,
    showBottomFade: false,
  });
});

test('shows only bottom fade at scrollTop = 0 when scrollable', () => {
  assert.deepEqual(computeScrollFadeState(0, 268, 420), {
    isScrollable: true,
    showTopFade: false,
    showBottomFade: true,
  });
});

test('shows both top and bottom fades in the middle of scroll', () => {
  assert.deepEqual(computeScrollFadeState(78, 268, 420), {
    isScrollable: true,
    showTopFade: true,
    showBottomFade: true,
  });
});

test('shows only top fade when scrolled to bottom (within sub-pixel tolerance)', () => {
  assert.deepEqual(computeScrollFadeState(150, 268, 420), {
    isScrollable: true,
    showTopFade: true,
    showBottomFade: false,
  });
  assert.deepEqual(computeScrollFadeState(152, 268, 420), {
    isScrollable: true,
    showTopFade: true,
    showBottomFade: false,
  });
});

test('handles negative or non-finite inputs safely', () => {
  assert.deepEqual(computeScrollFadeState(-10, 268, 420), {
    isScrollable: true,
    showTopFade: false,
    showBottomFade: true,
  });
  assert.deepEqual(computeScrollFadeState(Number.NaN, 0, 0), {
    isScrollable: false,
    showTopFade: false,
    showBottomFade: false,
  });
});
