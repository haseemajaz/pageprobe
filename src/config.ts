import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PageprobeConfig } from './types.js';

export const DEFAULT_CONFIG_FILE = 'pageprobe.config.json';

function validateConfig(raw: unknown, filePath: string): PageprobeConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Invalid config in ${filePath}: expected a JSON object.`);
  }
  const obj = raw as Record<string, unknown>;

  if (obj.ignoreChecks !== undefined) {
    if (!Array.isArray(obj.ignoreChecks) || !obj.ignoreChecks.every((v) => typeof v === 'string')) {
      throw new Error(`Invalid config in ${filePath}: "ignoreChecks" must be an array of strings.`);
    }
  }
  if (obj.categories !== undefined) {
    if (!Array.isArray(obj.categories) || !obj.categories.every((v) => typeof v === 'string')) {
      throw new Error(`Invalid config in ${filePath}: "categories" must be an array of strings.`);
    }
  }
  if (obj.skipCategories !== undefined) {
    if (
      !Array.isArray(obj.skipCategories) ||
      !obj.skipCategories.every((v) => typeof v === 'string')
    ) {
      throw new Error(
        `Invalid config in ${filePath}: "skipCategories" must be an array of strings.`,
      );
    }
  }
  if (obj.headers !== undefined) {
    if (
      !obj.headers ||
      typeof obj.headers !== 'object' ||
      Array.isArray(obj.headers) ||
      !Object.values(obj.headers as Record<string, unknown>).every((v) => typeof v === 'string')
    ) {
      throw new Error(
        `Invalid config in ${filePath}: "headers" must be an object mapping header names to string values.`,
      );
    }
  }

  return obj as PageprobeConfig;
}

/**
 * Loads `pageprobe.config.json` from `cwd` or an explicit `configPath`.
 * Returns `undefined` when no explicit path is given and the default file does not exist.
 */
export function loadConfig(configPath?: string, cwd = process.cwd()): PageprobeConfig | undefined {
  if (configPath) {
    const resolved = resolve(cwd, configPath);
    if (!existsSync(resolved)) {
      throw new Error(`Config file not found: ${resolved}`);
    }
    try {
      const parsed = JSON.parse(readFileSync(resolved, 'utf8')) as unknown;
      return validateConfig(parsed, resolved);
    } catch (err) {
      if (err instanceof SyntaxError) {
        throw new Error(`Invalid JSON in config file ${resolved}: ${err.message}`);
      }
      throw err;
    }
  }

  const defaultPath = resolve(cwd, DEFAULT_CONFIG_FILE);
  if (!existsSync(defaultPath)) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(readFileSync(defaultPath, 'utf8')) as unknown;
    return validateConfig(parsed, defaultPath);
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error(`Invalid JSON in config file ${defaultPath}: ${err.message}`);
    }
    throw err;
  }
}
