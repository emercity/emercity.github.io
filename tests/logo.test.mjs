import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('the logo', () => {
  it('leads back to the top of the home page from every place it appears', () => {
    const logos = [read('index.html'), read('sources.html')].flatMap((page) => [...page.matchAll(/<a class="logo" href="([^"]+)"><img src="\.\/([^"]+)" alt="([^"]+)"/g)]);
    expect(logos).toHaveLength(3);
    for (const [, href, , alt] of logos) { expect(href).toBe('./'); expect(alt).toBe('Emercity Schools'); }
  });

  it('is plain flat shapes, so it looks the same without any font', () => {
    for (const file of ['public/logo.svg', 'public/logo-on-navy.svg', 'public/icon.svg', 'brand/icon-square.svg']) {
      const svg = read(file);
      expect(svg).toMatch(/viewBox="0 0 /);
      expect(svg).not.toMatch(/<text|font-family|gradient|filter|<image|NaN|undefined/i);
    }
  });

  it('names every part the opening moves', () => {
    const parts = [...read('public/logo.svg').matchAll(/data-part="(\w+)"/g)].map((m) => m[1]);
    expect(parts).toEqual(['tower', 'ground', 'adult', 'upstairs', 'student', 'roof', 'emercity', 'schools']);
    for (const part of parts) expect(read('src/site/curtain.ts')).toMatch(new RegExp(`piece\\((\\[[^\\]]*)?'${part}'`));
  });

  it('never uses red, green or yellow, which mean something else on the page', () => {
    for (const file of ['public/logo.svg', 'public/logo-on-navy.svg', 'public/icon.svg']) {
      const used = [...read(file).matchAll(/#[0-9a-f]{3,6}/gi)].map((m) => m[0].toLowerCase());
      for (const color of used) expect(['#1b3a5c', '#1f6fc0', '#a9cbea', '#5fa3e6', '#ffffff', '#fff']).toContain(color);
    }
  });
});
