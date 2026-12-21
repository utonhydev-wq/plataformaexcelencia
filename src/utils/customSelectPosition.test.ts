import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCustomSelectLayout } from './customSelectPosition';

test('opens downward by default and enforces 200px minWidth on narrow triggers', () => {
  const layout = computeCustomSelectLayout({
    triggerRect: { top: 120, bottom: 164, left: 40, right: 160, width: 120, height: 44 },
    viewportWidth: 1440,
    viewportHeight: 900,
    optionCount: 4,
  });

  assert.equal(layout.placement, 'bottom');
  assert.equal(layout.width, 200);
  assert.equal(layout.left, 40);
  assert.equal(layout.top, 170);
});

test('flips upward automatically when trigger is near bottom of viewport', () => {
  const layout = computeCustomSelectLayout({
    triggerRect: { top: 820, bottom: 864, left: 200, right: 440, width: 240, height: 44 },
    viewportWidth: 1440,
    viewportHeight: 900,
    optionCount: 6,
  });

  assert.equal(layout.placement, 'top');
  assert.equal(layout.width, 240);
  assert.ok(layout.top < 820);
  assert.ok(layout.top >= 10);
});

test('clamps right-aligned narrow trigger inside 390px mobile viewport without overflow', () => {
  const layout = computeCustomSelectLayout({
    triggerRect: { top: 60, bottom: 104, left: 260, right: 378, width: 118, height: 44 },
    viewportWidth: 390,
    viewportHeight: 844,
    optionCount: 5,
  });

  assert.equal(layout.width, 200);
  assert.ok(layout.left >= 10);
  assert.ok(layout.left + layout.width <= 380);
});
