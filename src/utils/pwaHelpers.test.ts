import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { detectIsIOS, isDismissalActive } from './pwaHelpers.ts';

describe('pwaHelpers', () => {
  it('detects iPhone, iPad, iPod and modern iPadOS accurately', () => {
    assert.equal(
      detectIsIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15'),
      true
    );
    assert.equal(
      detectIsIOS('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15'),
      true
    );
    assert.equal(
      detectIsIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5),
      true
    );
    assert.equal(
      detectIsIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 0),
      false
    );
    assert.equal(
      detectIsIOS('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile'),
      false
    );
  });

  it('enforces 7-day dismissal cooldown window cleanly', () => {
    const now = Date.UTC(2026, 3, 15, 12, 0, 0);
    const threeDaysAgo = String(now - 3 * 24 * 60 * 60 * 1000);
    const sixDays23HoursAgo = String(now - (7 * 24 - 1) * 60 * 60 * 1000);
    const exactlySevenDaysAgo = String(now - 7 * 24 * 60 * 60 * 1000);
    const tenDaysAgo = String(now - 10 * 24 * 60 * 60 * 1000);

    assert.equal(isDismissalActive(null, now), false);
    assert.equal(isDismissalActive('', now), false);
    assert.equal(isDismissalActive('invalid-date', now), false);
    assert.equal(isDismissalActive(threeDaysAgo, now), true);
    assert.equal(isDismissalActive(sixDays23HoursAgo, now), true);
    assert.equal(isDismissalActive(exactlySevenDaysAgo, now), false);
    assert.equal(isDismissalActive(tenDaysAgo, now), false);
  });
});
