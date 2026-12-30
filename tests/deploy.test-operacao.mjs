import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { validateFtpConfig } from '../scripts/validate-ftp.mjs';
import { checkDeployment } from '../scripts/check-deployment.mjs';

const config = {
  FTP_SERVER: 'ftp.example.test',
  FTP_USERNAME: 'deploy-demo',
  FTP_PASSWORD: 'valor fictício',
  FTP_DIR: '/',
};

test('FTPS aceita host ou IPv4 e pasta da conta dedicada', () => {
  validateFtpConfig(config);
  validateFtpConfig({ ...config, FTP_SERVER: '192.0.2.5', FTP_DIR: '/public_html/' });
});

test('FTPS identifica o campo incorreto sem exibir o valor', () => {
  const invalid = {
    FTP_SERVER: ['ftp://ftp.example.test', 'ftp.example.test:21', '999.0.0.0', 'ftp.example.test/site'],
    FTP_USERNAME: [' demo', 'demo\nuser'],
    FTP_PASSWORD: ['valor fictício ', 'senha\rteste'],
    FTP_DIR: ['/site', '../site/', '/site/../', 'site\\dir/', '//site/'],
  };
  for (const [field, values] of Object.entries(invalid)) {
    for (const value of [undefined, '', ...values]) {
      assert.throws(() => validateFtpConfig({ ...config, [field]: value }), error => {
        assert.ok(error.message.includes(field));
        assert.ok(!value || !error.message.includes(value));
        assert.ok(!error.message.includes(config.FTP_PASSWORD));
        return true;
      });
    }
  }
});

const hosts = ['helpdesk.embrag.com.br', 'helpdesk.asbras.org.br'];
const js = '/assets/index-demo.js';
const css = '/assets/index-demo.css';
const html = `<script src="${js}"></script><link rel="stylesheet" href="${css}">`;
const files = {
  '/': [html, 'text/html; charset=utf-8'],
  [js]: ['console.log(1)', 'application/x-javascript'],
  [css]: ['body { color: blue }', 'text/css'],
};

// Intercepta toda leitura HTTP sem abrir conexões.
function simulatedSites(change, visits = []) {
  return async (url, options) => {
    const { hostname, pathname, protocol } = new URL(url);
    assert.equal(protocol, 'https:');
    assert.equal(options.redirect, 'error');
    assert.ok(hosts.includes(hostname));
    visits.push(hostname + pathname);
    const [body, mime, status = 200] = change?.(hostname, pathname) ?? files[pathname];
    return new Response(body, { status, headers: { 'Content-Type': mime } });
  };
}

test('monitor lê o HTML, o JS e o CSS de cada empresa', async () => {
  const visits = [];
  await checkDeployment(undefined, simulatedSites(undefined, visits));
  assert.deepEqual(visits.sort(), hosts.flatMap(host => ['/', js, css].map(path => host + path)).sort());
});

for (const [scenario, target, replacement, expected] of [
  ['erro HTTP', '/', ['indisponível', 'text/html', 503], /HTTP 503/],
  ['index incompleto', '/', [`<script src="${js}"></script>`, 'text/html'], /index/],
  ['fallback da SPA com HTTP 200', js, files['/'], /tipo/],
  ['HTML rotulado como JS', js, [html, 'text/javascript'], /inválido/],
  ['CSS vazio', css, ['', 'text/css'], /inválido/],
  ['CSS diferente sob o mesmo caminho', css, ['body{}', 'text/css'], /divergente/],
]) {
  test(`monitor rejeita ${scenario} no segundo domínio`, async () => {
    const request = simulatedSites((host, path) => {
      if (host === hosts[1] && path === target) return replacement;
    });
    await assert.rejects(checkDeployment(undefined, request), error => {
      assert.ok(error.message.includes(hosts[1]));
      assert.match(error.message, expected);
      return true;
    });
  });
}

test('dois sites iguais podem divergir do pacote aprovado e voltar à versão anterior', async t => {
  const dist = await mkdtemp(join(tmpdir(), 'helpdesk-qa-'));
  t.after(() => rm(dist, { recursive: true, force: true }));
  await mkdir(join(dist, 'assets'));
  for (const [path, [body]] of Object.entries(files)) {
    await writeFile(join(dist, path === '/' ? 'index.html' : path), body);
  }
  const previous = simulatedSites();
  const unexpected = simulatedSites((_, path) => {
    if (path === js) return ['console.log(2)', 'application/javascript'];
  });
  await checkDeployment(dist, previous);
  await Promise.all([
    assert.rejects(checkDeployment(dist, unexpected), /divergente/),
    checkDeployment(undefined, unexpected),
  ]);
  await checkDeployment(dist, previous);
});
