#!/usr/bin/env node
/**
 * Пересобирает apps.json из манифестов приложений (apps/<slug>/app.json).
 *
 *   node scripts/build-catalog.mjs          — обновить apps.json
 *   node scripts/build-catalog.mjs --check  — только проверить (для CI), код 1 при расхождении
 *
 * Без зависимостей: обычный Node 18+.
 */
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), '..');
const APPS_DIR = path.join(ROOT, 'apps');
const OUTPUT = path.join(ROOT, 'apps.json');
const CHECK_ONLY = process.argv.includes('--check');

const REQUIRED = ['slug', 'name', 'description', 'category', 'icon', 'version'];
const ICON_SIZES = (size) => `icons/icon-${size}.png`;

const warnings = [];
const errors = [];

const slugify = (value) =>
  String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

async function buildApp(entry) {
  const dir = path.join(APPS_DIR, entry.name);
  const manifestPath = path.join(dir, 'app.json');

  if (!existsSync(manifestPath)) {
    warnings.push(`${entry.name}: нет app.json — папка пропущена`);
    return null;
  }

  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch (error) {
    errors.push(`${entry.name}/app.json: невалидный JSON (${error.message})`);
    return null;
  }

  for (const field of REQUIRED) {
    if (!manifest[field]) errors.push(`${entry.name}/app.json: отсутствует поле "${field}"`);
  }

  const slug = slugify(manifest.slug || entry.name);
  if (slug !== entry.name) {
    warnings.push(`${entry.name}: slug "${manifest.slug}" не совпадает с именем папки`);
  }

  for (const file of ['index.html', 'manifest.webmanifest', 'sw.js']) {
    if (!existsSync(path.join(dir, file))) {
      errors.push(`${entry.name}: нет обязательного файла ${file}`);
    }
  }

  const icon = manifest.icon || `apps/${slug}/icons/icon-192.png`;
  if (!existsSync(path.join(ROOT, icon))) {
    if (existsSync(path.join(dir, ICON_SIZES(192)))) {
      warnings.push(`${entry.name}: иконка не найдена по пути ${icon}, но есть локальная`);
    } else {
      errors.push(`${entry.name}: иконка не найдена (${icon})`);
    }
  }

  const statResult = await stat(manifestPath);
  const updated = manifest.updated || statResult.mtime.toISOString().slice(0, 10);

  return {
    slug,
    name: manifest.name,
    short_name: manifest.short_name || manifest.name,
    description: manifest.description || '',
    category: manifest.category || 'Другое',
    tags: Array.isArray(manifest.tags) ? manifest.tags : [],
    icon,
    theme_color: manifest.theme_color || '#7c5cff',
    background_color: manifest.background_color || '#0a0c18',
    version: String(manifest.version || '1.0.0'),
    author: manifest.author || 'HeadMad',
    pwa: manifest.pwa !== false,
    updated,
  };
}

async function main() {
  if (!existsSync(APPS_DIR)) {
    console.error('Нет папки apps/');
    process.exit(1);
  }

  const entries = (await readdir(APPS_DIR, { withFileTypes: true })).filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith('_') && !entry.name.startsWith('.')
  );

  const apps = [];
  for (const entry of entries) {
    const app = await buildApp(entry);
    if (app) apps.push(app);
  }

  apps.sort((a, b) => a.name.localeCompare(b.name, 'ru'));

  const catalog = {
    generated: new Date().toISOString().slice(0, 10),
    count: apps.length,
    apps,
  };

  const json = `${JSON.stringify(catalog, null, 2)}\n`;

  if (CHECK_ONLY) {
    const current = existsSync(OUTPUT) ? await readFile(OUTPUT, 'utf8') : '';
    const strip = (value) => value.replace(/"generated": "[^"]*",\n/, '');
    if (strip(current) !== strip(json)) {
      console.error('apps.json устарел — запустите node scripts/build-catalog.mjs');
      process.exit(1);
    }
  } else {
    await writeFile(OUTPUT, json, 'utf8');
  }

  for (const warning of warnings) console.warn(`⚠ ${warning}`);
  for (const error of errors) console.error(`✖ ${error}`);

  console.log(`✔ приложений в каталоге: ${apps.length}`);
  if (apps.length) console.log(`  ${apps.map((app) => app.slug).join(', ')}`);

  if (errors.length) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
