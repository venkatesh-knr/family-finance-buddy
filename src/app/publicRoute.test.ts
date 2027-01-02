import { describe, expect, it } from 'vitest';
import { homeSection, isPublicAddress, publicPage } from './publicRoute.ts';

const browser = { standalone: false };
const installed = { standalone: true };

describe('publicPage — what a signed-out visitor sees at an address (docs/design/home-page.md section 2)', () => {
  it('HP-I1: shows the home page at an empty address and at #/home, with or without a section', () => {
    for (const hash of ['', '#', '#/', '#/home', '#home', '#/home?section=pricing']) expect(publicPage(hash, browser)).toBe('home');
  });

  it('HP-I2: shows Sign in at an app address, so the address is still there after signing in', () => {
    for (const hash of ['#/money', '#/holdings?kind=deposit', '#/overview', '#/nowhere', '#/sign-in']) {
      expect(publicPage(hash, browser)).toBe('sign-in');
    }
  });

  it('shows the invite form at #/join', () => {
    expect(publicPage('#/join', browser)).toBe('join');
    expect(publicPage('#/join', installed)).toBe('join');
  });

  it('HP-I16: opens a live page by its name, in a browser or the installed app, and no other draft', () => {
    for (const who of [browser, installed]) {
      expect(publicPage('#/security', who)).toBe('security');
      expect(publicPage('#/about', who)).toBe('about');
      for (const hash of ['#/terms', '#/privacy', '#/refunds', '#/contact', '#/report']) expect(publicPage(hash, who)).toBe('sign-in');
    }
  });

  it('HP-I4: opens the installed app on Sign in', () => {
    for (const hash of ['', '#/home', '#/home?section=faq']) expect(publicPage(hash, installed)).toBe('sign-in');
  });
});

describe('homeSection', () => {
  it('names the section in the address, and nothing otherwise', () => {
    expect(homeSection('#/home?section=pricing')).toBe('pricing');
    expect(homeSection('#/home')).toBeNull();
    expect(homeSection('#/money?section=pricing')).toBeNull();
  });
});

describe('isPublicAddress — HP-I3: a signed-in person at one of these is taken to their first screen', () => {
  it('is true of the public addresses alone', () => {
    for (const hash of ['#/home', '#/home?section=faq', '#/sign-in', '#/join', '#/security', '#/about']) expect(isPublicAddress(hash)).toBe(true);
    for (const hash of ['', '#/money', '#/overview']) expect(isPublicAddress(hash)).toBe(false);
  });
});
