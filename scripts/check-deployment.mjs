import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const sites = ['helpdesk.embrag.com.br', 'helpdesk.asbras.org.br'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function assets(html) {
  const paths = [...html.matchAll(/(?:src|href)=["'](\/assets\/[\w.-]+\.(?:js|css))["']/g)]
    .map(match => match[1]);
  if (!paths.some(p => p.endsWith('.js')) || !paths.some(p => p.endsWith('.css'))) {
    throw new Error('O index não aponta para o JS e o CSS do build.');
  }
  return [...new Set(paths)].sort();
}

async function download(request, site, path, type) {
  const response = await request(`https://${site}${path}`, {
    signal: AbortSignal.timeout(15000), redirect: 'error', cache: 'no-store',
  });
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (response.status >= 400 && response.status < 500 && ![404, 408, 429].includes(response.status)) {
    throw new PermanentError(`${path} retornou HTTP ${response.status}.`);
  }
  if (response.status !== 200 || !type.test(mime ?? '')) {
    throw new Error(`${path} retornou HTTP ${response.status} ou tipo inesperado.`);
  }
  const body = Buffer.from(await response.arrayBuffer());
  if (!body.length || (path !== '/' && /^\s*</.test(body.toString('utf8', 0, 256)))) {
    throw new Error(`Conteúdo inválido em ${path}.`);
  }
  return body;
}

async function fingerprint(html, read) {
  const hashes = {};
  for (const path of assets(html)) hashes[path] = digest(await read(path));
  return JSON.stringify(hashes);
}

export async function checkDeployment(dist, request = fetch) {
  let expected;
  if (dist) {
    expected = await fingerprint(await readFile(join(dist, 'index.html'), 'utf8'),
      path => readFile(join(dist, path)));
  }
  for (const site of sites) {
    try {
      const html = await download(request, site, '/', /^text\/html$/);
      const actual = await fingerprint(html.toString(), path => download(request, site, path,
        path.endsWith('.js') ? /^(application|text)\/(x-)?javascript$/ : /^text\/css$/));
      expected ??= actual;
      if (actual !== expected) throw new Error('JS ou CSS divergente da referência.');
    } catch (error) {
      const Failure = error instanceof PermanentError ? PermanentError : Error;
      throw new Failure(`${site}: ${error.message}`, { cause: error });
    }
  }
}

class PermanentError extends Error {}

if (import.meta.main) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await checkDeployment(process.argv[2]);
      console.log('JS e CSS conferidos nos dois domínios.');
      break;
    } catch (error) {
      console.error(error.message);
      if (error instanceof PermanentError || attempt === 3) {
        process.exitCode = 1;
        break;
      }
      await delay(10000);
    }
  }
}
