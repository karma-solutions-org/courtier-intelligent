import { execSync } from 'node:child_process';
import path from 'node:path';

/** Construit l'extension pour les E2E (`npm run build:e2e` dans `extension/`) : chargée par `support/extension.ts`. */
export default function globalSetup(): void {
  execSync('npm run build:e2e', {
    cwd: path.resolve(__dirname, '../../../extension'),
    stdio: 'inherit',
  });
}
