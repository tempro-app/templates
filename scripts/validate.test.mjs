import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkScriptElements, checkUrlAttributes, validateTemplate } from './validate.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const classic = join(repoRoot, 'templates', 'classic-barber');

// Every test gets its own temporary directory, removed afterwards, so tests
// never depend on each other or on their order.
const tempDirs = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function freshDir() {
  const dir = mkdtempSync(join(tmpdir(), 'tempro-templates-'));
  tempDirs.push(dir);
  return dir;
}

/**
 * Copies classic-barber into a new temp folder named `name` and edits its
 * manifest. Defaults to the real folder name so only the edit can fail.
 */
function copyWith(edit, name = 'classic-barber') {
  const dir = join(freshDir(), name);
  cpSync(classic, dir, { recursive: true });
  const manifestPath = join(dir, 'template.toml');
  writeFileSync(manifestPath, edit(readFileSync(manifestPath, 'utf8')));
  return dir;
}

describe('validateTemplate', () => {
  it('accepts the official classic-barber template', () => {
    assert.deepEqual(validateTemplate(classic), []);
  });

  it('rejects a folder without template.toml', () => {
    const dir = freshDir();
    assert.deepEqual(validateTemplate(dir), ['missing template.toml']);
  });

  it('rejects invalid TOML', () => {
    const dir = copyWith(() => '[template\n');
    assert.match(validateTemplate(dir)[0], /not valid TOML/);
  });

  it('reports schema violations', () => {
    const dir = copyWith((toml) => toml.replace('version = "0.1.0"', 'version = "1.0"'));
    assert.ok(validateTemplate(dir).some((e) => e.includes('/template/version')));
  });

  it('requires the id to match the folder name', () => {
    const dir = copyWith((toml) => toml, 'other-name');
    assert.deepEqual(validateTemplate(dir), [
      'template.id "classic-barber" must match folder name "other-name"',
    ]);
  });

  it('requires a sections/<id>.html file for every section', () => {
    const dir = copyWith((toml) => toml);
    rmSync(join(dir, 'sections', 'team.html'));
    assert.deepEqual(validateTemplate(dir), ['section "team" needs the file sections/team.html']);
  });

  it('rejects directories where files are expected', () => {
    const dir = copyWith((toml) => toml.replace('stylesheet = "assets/style.css"', 'stylesheet = "assets"'));
    rmSync(join(dir, 'sections', 'hours.html'));
    mkdirSync(join(dir, 'sections', 'hours.html'));
    assert.deepEqual(validateTemplate(dir), [
      'referenced file not found: assets',
      'section "hours" needs the file sections/hours.html',
    ]);
  });

  it('reports unknown sections in the default order', () => {
    const dir = copyWith((toml) => toml.replace('"hours"]', '"hours", "gallery"]'));
    assert.deepEqual(validateTemplate(dir), ['layout.default_order references unknown section "gallery"']);
  });

  it('rejects duplicated sections in the default order', () => {
    const dir = copyWith((toml) => toml.replace('"hours"]', '"hours", "hero"]'));
    assert.ok(validateTemplate(dir).some((e) => e.startsWith('template.toml/layout/default_order')));
  });

  it('requires required sections to be in the default order', () => {
    const dir = copyWith((toml) => toml.replace('default_order = ["hero", ', 'default_order = ['));
    assert.deepEqual(validateTemplate(dir), ['required section "hero" is missing from layout.default_order']);
  });

  it('rejects colors that are not #RRGGBB', () => {
    const dir = copyWith((toml) => toml.replace('"#b08d57"', '"red; background: url(x)"'));
    const errors = validateTemplate(dir);
    assert.ok(
      errors.some((e) => e.startsWith('template.toml/options/accent_color/default')),
      errors.join('\n'),
    );
  });

  it('requires select defaults to be one of the choices', () => {
    const dir = copyWith((toml) => toml.replace('default = "serif"', 'default = "mono"'));
    assert.deepEqual(validateTemplate(dir), ['options.heading_font.default must be one of its choices']);
  });

  it('rejects text defaults longer than max_length', () => {
    const dir = copyWith((toml) => toml.replace('max_length = 120', 'max_length = 5'));
    assert.deepEqual(validateTemplate(dir), ['options.tagline.default is longer than max_length']);
  });

  it('rejects <script> elements', () => {
    const dir = copyWith((toml) => toml);
    const hero = join(dir, 'sections', 'hero.html');
    writeFileSync(hero, `${readFileSync(hero, 'utf8')}\n<script>alert(1)</script>\n`);
    assert.deepEqual(validateTemplate(dir), [
      'sections/hero.html: <script> is not allowed; templates must not contain JavaScript',
    ]);
  });

  it('reports dynamic URLs that do not come from an allowed field', () => {
    const dir = copyWith((toml) => toml);
    const hero = join(dir, 'sections', 'hero.html');
    writeFileSync(hero, `${readFileSync(hero, 'utf8')}\n<a href="{{ business.website }}">Web</a>\n`);
    assert.deepEqual(validateTemplate(dir), [
      'sections/hero.html: URL attribute uses "business.website"; only server-validated URL fields are allowed',
    ]);
  });
});

describe('checkUrlAttributes', () => {
  it('accepts literals, server-generated URLs and allow-listed fields', () => {
    const html = [
      '<a href="#main">Skip</a>',
      '<a href="{{ urls.booking }}">Book</a>',
      '<a href="tel:{{ business.phone }}">Call</a>',
      '<a href="{{business.map_url}}">Map</a>',
      '<img src="{{ member.photo_url }}" alt="">',
    ].join('\n');
    assert.deepEqual(checkUrlAttributes(html), []);
  });

  it('rejects owner-controlled values at the start of a URL attribute', () => {
    assert.deepEqual(checkUrlAttributes(`<a HREF = '{{ options.tagline }}'>x</a>`), ['options.tagline']);
    assert.deepEqual(checkUrlAttributes('<img src="{{ business.name | lower }}">'), ['business.name | lower']);
    assert.deepEqual(checkUrlAttributes('<form action="{{ business.email }}"></form>'), ['business.email']);
  });

  it('checks unquoted attribute values', () => {
    assert.deepEqual(checkUrlAttributes('<a href={{ options.link }}>x</a>'), ['options.link']);
    assert.deepEqual(checkUrlAttributes('<img alt="" src={{-options.logo-}}>'), ['options.logo']);
    assert.deepEqual(checkUrlAttributes('<a href={{urls.booking}}>Book</a>'), []);
  });

  it('checks single-quoted attribute values', () => {
    assert.deepEqual(checkUrlAttributes("<a href=' {{- options.link }}'>x</a>"), ['options.link']);
    assert.deepEqual(checkUrlAttributes("<a href='{{ urls.booking }}'>Book</a>"), []);
  });
  it('ignores text outside tags', () => {
    assert.deepEqual(checkUrlAttributes('<p>src = {{ options.x }}</p>'), []);
    assert.deepEqual(checkUrlAttributes('href={{ options.x }} and src="{{ options.y }}"'), []);
    assert.deepEqual(checkUrlAttributes('<!-- <a href="{{ options.x }}"> -->'), []);
    assert.deepEqual(checkUrlAttributes('<p>a < b</p><p>src={{ options.x }}</p>'), []);
  });

  it('leaves <script> and <style> content to their own rules', () => {
    assert.deepEqual(checkUrlAttributes('<script>var src = {{ options.x }};</script>'), []);
    assert.deepEqual(checkUrlAttributes('<style>a { --src: {{ options.x }} }</style>'), []);
  });

  it('finds the end of a tag past template syntax', () => {
    assert.deepEqual(checkUrlAttributes('<a title="{{ a > b }}" href="{{ options.x }}">x</a>'), ['options.x']);
    assert.deepEqual(
      checkUrlAttributes('<a {% if n > 1 %}href={{ options.y }}{% endif %}>x</a>'),
      ['options.y'],
    );
  });

  it('checks every URL attribute of a tag', () => {
    assert.deepEqual(
      checkUrlAttributes('<img src="{{ member.photo_url }}" srcset="{{ options.x }}" alt="">'),
      ['options.x'],
    );
  });

  it('checks every expression that can start the URL', () => {
    assert.deepEqual(checkUrlAttributes('<a href="{{ urls.booking }}{{ options.x }}">x</a>'), ['options.x']);
    assert.deepEqual(
      checkUrlAttributes('<a href="{% if options.a %}{{ options.a }}{% else %}{{ urls.booking }}{% endif %}">x</a>'),
      ['options.a'],
    );
    // Literal text first fixes the scheme: later expressions are fine.
    assert.deepEqual(checkUrlAttributes('<a href="tel:{{ business.phone }}{{ options.x }}">x</a>'), []);
  });
});

describe('checkScriptElements', () => {
  it('counts <script> elements, not the word in text or comments', () => {
    assert.equal(checkScriptElements('<SCRIPT src="x.js"></SCRIPT><script>1</script>'), 2);
    assert.equal(checkScriptElements('<p>no <b>script</b> here</p><!-- <script> -->'), 0);
  });
});
