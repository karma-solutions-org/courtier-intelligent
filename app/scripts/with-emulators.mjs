// Exécute une commande avec les émulateurs du backend démarrés (D-05) : ceux du checkout voisin
// `../courtier-intelligent-back`, lancés par son script `emulators-e2e.mjs`, qui y publie le catalogue
// et les arrête quand la commande se termine.
//
//   node scripts/with-emulators.mjs playwright test [options…]
//
// Le backend doit être cloné à côté de ce repo, ses dépendances installées (`npm ci` dans functions/), avec Java 21+.
// COURTIER_BACKEND_DIR désigne un autre checkout (la CI le clone dans le dossier du front).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const _APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const _BACKEND = process.env['COURTIER_BACKEND_DIR']
  ? path.resolve(process.env['COURTIER_BACKEND_DIR'])
  : path.resolve(_APP, '..', '..', 'courtier-intelligent-back');
const _SCRIPT = path.join(_BACKEND, 'functions', 'scripts', 'emulators-e2e.mjs');

if (!existsSync(_SCRIPT)) {
  console.error(
    `${_SCRIPT} introuvable : clonez courtier-intelligent-back à côté de ce repo (docs/WORKFLOW.md § Installation locale).`,
  );
  process.exit(1);
}

const _command = process.argv.slice(2);
if (!_command.length) {
  console.error('Usage : node scripts/with-emulators.mjs <commande…>');
  process.exit(1);
}

// `npx` pour que la commande trouve les binaires de ce projet (playwright…).
const { status } = spawnSync(process.execPath, [_SCRIPT, 'npx', ..._command], {
  cwd: _APP,
  stdio: 'inherit',
});
process.exit(status ?? 1);
