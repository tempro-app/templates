#!/usr/bin/env node
// Validates every templates/*/template.toml against schema/template.schema.json
// and checks that the files it references exist inside the template folder.
//
// Usage: node scripts/validate.mjs [templates-dir]

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse as parseToml } from 'smol-toml';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const schema = JSON.parse(readFileSync(join(repoRoot, 'schema', 'template.schema.json'), 'utf8'));

const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
addFormats(ajv);
const validateManifest = ajv.compile(schema);

/**
 * Validates one template folder.
 * @param {string} dir absolute path of the template folder
 * @returns {string[]} human readable errors (empty when valid)
 */
export function validateTemplate(dir) {
  const manifestPath = join(dir, 'template.toml');
  if (!existsSync(manifestPath)) return ['missing template.toml'];

  let manifest;
  try {
    manifest = parseToml(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    return [`template.toml is not valid TOML: ${error.message}`];
  }

  if (!validateManifest(manifest)) {
    return validateManifest.errors.map((e) => `template.toml${e.instancePath || ''}: ${e.message}`);
  }

  const errors = [];
  const folderName = dir.split(/[\\/]/).filter(Boolean).at(-1);
  if (manifest.template.id !== folderName) {
    errors.push(`template.id "${manifest.template.id}" must match folder name "${folderName}"`);
  }

  const files = [manifest.layout.base, manifest.layout.stylesheet];
  if (manifest.template.preview) files.push(manifest.template.preview);
  for (const section of Object.values(manifest.sections)) files.push(section.file);
  for (const file of files) {
    if (!existsSync(join(dir, file))) errors.push(`referenced file not found: ${file}`);
  }

  for (const id of manifest.layout.default_order) {
    if (!(id in manifest.sections)) errors.push(`layout.default_order references unknown section "${id}"`);
  }

  for (const [key, option] of Object.entries(manifest.options ?? {})) {
    if (option.type === 'select' && !option.choices.includes(option.default)) {
      errors.push(`options.${key}.default must be one of its choices`);
    }
    if (option.type === 'text' && option.max_length && option.default.length > option.max_length) {
      errors.push(`options.${key}.default is longer than max_length`);
    }
  }

  return errors;
}

/** Lists template folders inside `root`. */
export function listTemplates(root) {
  return readdirSync(root)
    .map((name) => join(root, name))
    .filter((path) => statSync(path).isDirectory());
}

function main() {
  const root = resolve(process.argv[2] ?? join(repoRoot, 'templates'));
  const templates = listTemplates(root);
  if (templates.length === 0) {
    console.error(`No templates found in ${root}`);
    process.exit(1);
  }

  let failed = false;
  for (const dir of templates) {
    const errors = validateTemplate(dir);
    if (errors.length === 0) {
      console.log(`ok    ${dir}`);
    } else {
      failed = true;
      console.error(`FAIL  ${dir}`);
      for (const error of errors) console.error(`      - ${error}`);
    }
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
