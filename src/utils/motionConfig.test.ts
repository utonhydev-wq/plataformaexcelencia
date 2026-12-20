import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHART_ANIMATION_DURATION_MS,
  CHART_ANIMATION_EASING,
  CHART_TOOLTIP_WRAPPER_STYLE,
  PREMIUM_EASE,
  computeMasteryScaleX,
  computeProgressScaleX,
  computeStaggerDelayMs,
  prefersReducedMotion,
} from './motionConfig';

test('motion constants enforce Linear/Stripe premium curve and short GPU chart budgets', () => {
  assert.equal(PREMIUM_EASE, 'cubic-bezier(0.22, 1, 0.36, 1)');
  assert.ok(CHART_ANIMATION_DURATION_MS >= 500 && CHART_ANIMATION_DURATION_MS <= 650);
  assert.equal(CHART_ANIMATION_EASING, 'ease-out');
  assert.match(String(CHART_TOOLTIP_WRAPPER_STYLE.transition), /120ms/);
  assert.match(String(CHART_TOOLTIP_WRAPPER_STYLE.transition), /transform/);
  assert.match(String(CHART_TOOLTIP_WRAPPER_STYLE.transition), /opacity/);
});

test('computeProgressScaleX clamps percentages safely to [0, 1] for GPU scaleX bars', () => {
  assert.equal(computeProgressScaleX(0, 100), 0);
  assert.equal(computeProgressScaleX(50, 100), 0.5);
  assert.equal(computeProgressScaleX(100, 100), 1);
  assert.equal(computeProgressScaleX(145, 100), 1);
  assert.equal(computeProgressScaleX(-10, 100), 0);
  assert.equal(computeProgressScaleX(50, 0), 0);
  assert.equal(computeProgressScaleX(Number.NaN, 100), 0);
});

test('computeMasteryScaleX maps mastery levels 1..6 cleanly to GPU scaleX fractions', () => {
  assert.equal(computeMasteryScaleX(1), 0.1667);
  assert.equal(computeMasteryScaleX(3), 0.5);
  assert.equal(computeMasteryScaleX(6), 1);
  assert.equal(computeMasteryScaleX(0), 0);
});

test('computeStaggerDelayMs generates 40ms increments for initial KPI card stagger', () => {
  assert.equal(computeStaggerDelayMs(0), 0);
  assert.equal(computeStaggerDelayMs(1), 40);
  assert.equal(computeStaggerDelayMs(2), 80);
  assert.equal(computeStaggerDelayMs(3), 120);
  assert.equal(computeStaggerDelayMs(-2), 0);
});

test('prefersReducedMotion safely returns false outside browser runtime', () => {
  assert.equal(prefersReducedMotion(), false);
});
