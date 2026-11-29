import * as fs from 'node:fs';
import * as path from 'node:path';

let loadedEnvFiles = false;

function loadLocalEnvFiles(): void {
  if (loadedEnvFiles) return;
  loadedEnvFiles = true;

  const rootDir = path.resolve(__dirname, '..');
  for (const relPath of ['.env.local', '.env', path.join('apps', 'api', '.env')]) {
    const fullPath = path.join(rootDir, relPath);
    if (!fs.existsSync(fullPath)) continue;
    const raw = fs.readFileSync(fullPath, 'utf8');
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  }
}

export function getUser1Password(): string {
  loadLocalEnvFiles();
  const pwd = (process.env.ERP_U1_PASSWORD || process.env.USER1_PASSWORD || '').trim();
  if (!pwd) {
    throw new Error(
      'Missing ERP_U1_PASSWORD (or USER1_PASSWORD). Set it in .env.local before running E2E/QA scripts.',
    );
  }
  return pwd;
}

export function getSuperAdminPassword(): string {
  loadLocalEnvFiles();
  const pwd = (process.env.SYS_ADMIN_PASSWORD || '').trim();
  if (!pwd) {
    throw new Error(
      'Missing SYS_ADMIN_PASSWORD. Set it in .env.local before running E2E/QA scripts.',
    );
  }
  return pwd;
}
