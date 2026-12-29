// Sert un dossier statique en local : `node scripts/serve-static.mjs <dossier> <port>`.
// Pour les E2E de l'extension, qui remplit l'extranet de démo (`extension/demo-extranet/`, port 8090) ; sans
// dépendance, pour ne rien télécharger au lancement des tests.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [directory, port] = process.argv.slice(2);
if (!directory || !port) {
  console.error('Usage : node scripts/serve-static.mjs <dossier> <port>');
  process.exit(1);
}
const root = path.resolve(directory);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
};

http
  .createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    const file = path.join(root, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(file).pipe(response);
  })
  .listen(Number(port), '127.0.0.1', () =>
    console.log(`${root} servi sur http://localhost:${port}`),
  );
