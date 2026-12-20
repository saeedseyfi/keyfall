import { describe, expect, it } from 'vitest';
import { installWay, type Browser } from './pwa';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  macSafari16: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0',
};

const browser = (b: Partial<Browser>): Browser => ({ userAgent: UA.firefox, maxTouchPoints: 0, standalone: false, prompt: false, ...b });

describe('installWay', () => {
  it('offers the browser’s install prompt once it has one', () => {
    expect(installWay(browser({ userAgent: UA.macChrome, prompt: true }))).toBe('prompt');
  });

  it('names Share > Add to Home Screen on iPhone and on iPad, whose Safari reports a Mac', () => {
    expect(installWay(browser({ userAgent: UA.iphone, maxTouchPoints: 5 }))).toBe('share-menu');
    expect(installWay(browser({ userAgent: UA.macSafari, maxTouchPoints: 5 }))).toBe('share-menu');
  });

  it('names File > Add to Dock in Safari 17 or later on a Mac', () => {
    expect(installWay(browser({ userAgent: UA.macSafari }))).toBe('add-to-dock');
    expect(installWay(browser({ userAgent: UA.macSafari16 }))).toBeNull();
  });

  it('offers nothing where the browser has no way to install, or Keyfall already runs as an app', () => {
    expect(installWay(browser({ userAgent: UA.macChrome }))).toBeNull();
    expect(installWay(browser({ userAgent: UA.firefox }))).toBeNull();
    expect(installWay(browser({ userAgent: UA.iphone, maxTouchPoints: 5, standalone: true }))).toBeNull();
  });
});
