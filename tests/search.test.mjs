import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const at = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');
const SITE = 'https://emercity.github.io/';
const pages = readdirSync(at('.')).filter((f) => f.endsWith('.html'));
const address = (page) => SITE + (page === 'index.html' ? '' : page);
/** Where a public address lives in this repo. */
const file = (url) => `public/${url.replace(SITE, '')}`;

describe('being found', () => {
  it('lists every page in the sitemap, and nothing else', () => {
    const listed = [...read('public/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(listed.sort()).toEqual(pages.map(address).sort());
    expect(read('public/robots.txt')).toContain(`Sitemap: ${SITE}sitemap.xml`);
    expect(read('public/robots.txt')).not.toMatch(/Disallow: \//);
  });

  it('gives every page a title, a description and one true address', () => {
    for (const page of pages) {
      const html = read(page);
      expect(html.match(/<title>([^<]+)</)[1].length).toBeGreaterThan(10);
      expect(html.match(/name="description" content="([^"]+)"/)[1].length).toBeGreaterThan(40);
      expect([...html.matchAll(/rel="canonical" href="([^"]+)"/g)].map((m) => m[1])).toEqual([address(page)]);
      expect(html).not.toMatch(/noindex/);
    }
  });

  it('describes itself in valid data that points at real files', () => {
    const data = JSON.parse(read('index.html').match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const team = data['@graph'].find((x) => x['@type'] === 'Organization');
    expect(data['@graph'].find((x) => x['@type'] === 'WebSite').name).toBe('Emercity Schools');
    expect(existsSync(at(file(team.logo)))).toBe(true);
  });

  it('has an icon in a format Google can show, since it does not list SVG as one', () => {
    for (const page of pages) expect(read(page)).toMatch(/rel="icon" href="\.\/favicon-192\.png" type="image\/png"/);
    const png = readFileSync(at('public/favicon-192.png'));
    // Square, and a multiple of 48.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([192, 192]);
    const ico = readFileSync(at('public/favicon.ico'));
    expect([ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([1, 3]);
  });

  it('has a preview picture of the size it claims', () => {
    const html = read('index.html');
    const png = readFileSync(at(file(html.match(/og:image" content="([^"]+)"/)[1])));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(html).toMatch(/og:image:width" content="1200"/);
  });

  it('keeps the file that proves to Google whose site this is', () => {
    const name = 'googleb614b9c92ad0b0dd.html';
    expect(read(`public/${name}`)).toBe(`google-site-verification: ${name}`);
  });

  it('gives away nothing about the paper while it is being reviewed', () => {
    // Every mention of a paper has to be followed by the note that its details are withheld.
    const mentions = pages.flatMap((page) => [...read(page).matchAll(/research paper[^<]*/g)].map((m) => m[0]));
    for (const mention of mentions) expect(mention).toMatch(/\[Title and conference withheld for double-blind review\.\]/);
  });
});
