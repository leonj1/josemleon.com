import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

const PERSON_ID = 'https://josemleon.com/#person';
const SAME_AS = [
  'https://github.com/leonj1',
  'https://leonj1.substack.com',
  'https://x.com/leonj1',
  'https://www.linkedin.com/in/josemleon/',
  'https://medium.com/@leonj1',
];

function jsonLdBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/g)]
    .map((match) => match[1]);
}

function graphNodes(data) {
  if (Array.isArray(data['@graph'])) return data['@graph'];
  if (Array.isArray(data)) return data;
  return [data];
}

test('index.html serves valid Person JSON-LD with profile sameAs links and no worksFor', () => {
  const blocks = jsonLdBlocks(indexHtml);
  assert.equal(blocks.length > 0, true);

  const parsed = blocks.map((block) => JSON.parse(block));
  const nodes = parsed.flatMap(graphNodes);
  const website = nodes.find((node) => node['@type'] === 'WebSite');
  const person = nodes.find((node) => node['@type'] === 'Person');

  assert.ok(website);
  assert.equal(website.name, 'Jose M. Leon');
  assert.equal(website.url, 'https://josemleon.com/');
  assert.equal(website.publisher?.['@id'] ?? website.publisher, PERSON_ID);
  assert.equal(website.author?.['@id'] ?? website.author, PERSON_ID);

  assert.ok(person);
  assert.equal(person['@id'], PERSON_ID);
  assert.equal(person.name, 'Jose M. Leon');
  assert.equal(person.url, 'https://josemleon.com/');
  assert.equal(person.jobTitle, 'Software Engineer');
  assert.equal(
    person.description,
    'Software engineer building reliable systems in TypeScript, Rust, and Go.',
  );
  assert.deepEqual(person.knowsAbout, [
    'TypeScript',
    'Rust',
    'Go',
    'AI coding agents',
    'Cloud architecture',
    'Developer platforms',
  ]);
  assert.deepEqual(person.sameAs, SAME_AS);
  assert.equal(person.image, 'https://josemleon.com/jose.jpg');

  const serialized = JSON.stringify(parsed);
  assert.equal(serialized.includes('worksFor'), false);
  assert.equal(serialized.includes('alumniOf'), false);
  assert.equal(/\b(Blackstone|Google|Goldman|Bloomberg)\b/.test(serialized), false);
});
