import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { validateTemplate } from './validate.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const classic = join(repoRoot, 'templates', 'classic-barber');
const workDir = mkdtempSync(join(tmpdir(), 'tempro-templates-'));

after(() => rmSync(workDir, { recursive: true, force: true }));

/** Copies classic-barber into a temp folder and edits its manifest. */
function copyWith(name, edit) {
  const dir = join(workDir, name);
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
    assert.deepEqual(validateTemplate(workDir), ['missing template.toml']);
  });

  it('rejects invalid TOML', () => {
    const dir = copyWith('broken-toml', () => '[template\n');
    assert.match(validateTemplate(dir)[0], /not valid TOML/);
  });

  it('reports schema violations', () => {
    const dir = copyWith('bad-version', (toml) => toml.replace('version = "0.1.0"', 'version = "1.0"'));
    assert.ok(validateTemplate(dir).some((e) => e.includes('/template/version')));
  });

  it('requires the id to match the folder name', () => {
    const dir = copyWith('other-name', (toml) => toml);
    assert.deepEqual(validateTemplate(dir), [
      'template.id "classic-barber" must match folder name "other-name"',
    ]);
  });

  it('reports missing section files and unknown sections in the order', () => {
    const dir = copyWith('classic-barber', (toml) =>
      toml
        .replace('sections/team.html', 'sections/missing.html')
        .replace('"hours"]', '"hours", "gallery"]'),
    );
    const errors = validateTemplate(dir);
    assert.ok(errors.includes('referenced file not found: sections/missing.html'));
    assert.ok(errors.includes('layout.default_order references unknown section "gallery"'));
  });

  it('rejects colors that are not #RRGGBB', () => {
    const dir = copyWith('bad-color', (toml) => toml.replace('"#b08d57"', '"red; background: url(x)"'));
    assert.ok(validateTemplate(dir).length > 0);
  });

  it('requires select defaults to be one of the choices', () => {
    rmSync(join(workDir, 'classic-barber'), { recursive: true, force: true });
    const dir = copyWith('classic-barber', (toml) => toml.replace('default = "serif"', 'default = "mono"'));
    assert.deepEqual(validateTemplate(dir), ['options.heading_font.default must be one of its choices']);
  });

  it('rejects text defaults longer than max_length', () => {
    rmSync(join(workDir, 'classic-barber'), { recursive: true, force: true });
    const dir = copyWith('classic-barber', (toml) => toml.replace('max_length = 120', 'max_length = 5'));
    assert.deepEqual(validateTemplate(dir), ['options.tagline.default is longer than max_length']);
  });
});
