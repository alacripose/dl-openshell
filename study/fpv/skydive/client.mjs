// Openlock wrapper: the shared skydive client and turn publish live in the office tools.
// It sets the project root to this openlock checkout and loads the office client.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
process.env.SKYDIVE_PROJECT_ROOT = process.env.SKYDIVE_PROJECT_ROOT || ROOT;
const OFFICE = process.env.DEVKIT_ROOT || 'F:/Documents/systems_orchestration_manager';
await import(pathToFileURL(path.join(OFFICE, 'tools', 'skydive', 'client.mjs')).href);
