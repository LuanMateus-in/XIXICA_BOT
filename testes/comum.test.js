import './ambiente.js';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { NOME_DA_COPIA, igualarPlugins, tokenDaLinha, versaoMaisNova } from '../scripts/comum.js';

describe('versaoMaisNova (o atualizador da versão portátil decide por ela)', () => {
  test('compara número por número, não como texto', () => {
    assert.equal(versaoMaisNova('1.10.0', '1.9.2'), true);
    assert.equal(versaoMaisNova('2.0.0', '1.99.99'), true);
    assert.equal(versaoMaisNova('1.0.1', '1.0.0'), true);
  });

  test('igual ou mais velha: não é mais nova', () => {
    assert.equal(versaoMaisNova('1.0.0', '1.0.0'), false);
    assert.equal(versaoMaisNova('1.0.0', '1.0.1'), false);
    assert.equal(versaoMaisNova('1.2', '1.2.0'), false);
  });
});

describe('tokenDaLinha (o login do YouTube salvo sozinho)', () => {
  test('acha o refresh token na linha do Lavalink', () => {
    const linha = 'INFO YoutubeOauth2Handler : OAUTH INTEGRATION: Token retrieved successfully. Store your refresh token as this can be reused. (1//0gFAKE-token_123)';
    assert.equal(tokenDaLinha(linha), '1//0gFAKE-token_123');
  });

  test('a linha do código de login não é o token', () => {
    assert.equal(tokenDaLinha('OAUTH INTEGRATION: To give youtube-source access to your account, go to https://www.google.com/device and enter code ABC-DEF-GHI'), null);
  });
});

describe('NOME_DA_COPIA (o instalador acha a cópia que o desinstalador guardou)', () => {
  test('aceita o nome que o desinstalador dá, com ou sem o número do fim', () => {
    assert.deepEqual('XIXICA-backup-2026-12-23'.match(NOME_DA_COPIA).slice(1, 4), ['2026', '12', '23']);
    assert.ok(NOME_DA_COPIA.test('XIXICA-backup-2026-12-23-2'));
  });

  test('não confunde com outras pastas', () => {
    for (const nome of ['XIXICA', 'XIXICA-backup', 'XIXICA-backup-velho', 'XIXICA-backup-2026-12-23 (1)', 'meu-XIXICA-backup-2026-12-23']) {
      assert.equal(NOME_DA_COPIA.test(nome), false, nome);
    }
  });
});

describe('igualarPlugins (a versão nova do plugin do YouTube chega a quem já instalou)', () => {
  const YT = 'dev.lavalink.youtube:youtube-plugin';
  const yml = (versaoYt, snapshot, extra = '') => [
    'lavalink:',
    '  plugins:',
    '    # Plugin de YouTube',
    `    - dependency: "${YT}:${versaoYt}"`,
    `      snapshot: ${snapshot}`,
    '    - dependency: "com.github.topi314.lavasrc:lavasrc-plugin:4.8.3"',
    '      snapshot: false',
    '  server:',
    '    password: "senha-de-quem-instalou"',
    '      refreshToken: "1//login-de-quem-instalou"',
    extra,
  ].join('\n');

  test('troca a versão (e o snapshot junto) e não mexe em mais nada', () => {
    const r = igualarPlugins(yml('2be8e542d3f6', 'true'), yml('1.18.3', 'false'));
    assert.equal(r.texto, yml('1.18.3', 'false'));
    assert.deepEqual(r.trocados, [{ nome: 'youtube-plugin', de: '2be8e542d3f6', para: '1.18.3' }]);
    assert.ok(r.texto.includes('senha-de-quem-instalou') && r.texto.includes('1//login-de-quem-instalou'));
    assert.equal(r.registro[YT], '1.18.3');
  });

  test('já igual: não troca nada, mas anota (pra saber depois se alguém mudou à mão)', () => {
    const r = igualarPlugins(yml('1.18.3', 'false'), yml('1.18.3', 'false'));
    assert.deepEqual(r.trocados, []);
    assert.equal(r.registro[YT], '1.18.3');
  });

  test('quem trocou à mão depois da última versão do XIXICA: fica como a pessoa deixou', () => {
    const aplicados = { [YT]: '1.18.2' }; // o XIXICA tinha posto a 1.18.2; a pessoa pôs a 1.18.4
    const r = igualarPlugins(yml('1.18.4', 'false'), yml('1.18.3', 'false'), aplicados);
    assert.equal(r.texto, yml('1.18.4', 'false'));
    assert.deepEqual(r.mantidos, ['youtube-plugin']);
    assert.deepEqual(r.trocados, []);
  });

  test('a versão que o XIXICA tinha posto continua lá: troca pela nova', () => {
    const r = igualarPlugins(yml('1.18.2', 'false'), yml('1.18.3', 'false'), { [YT]: '1.18.2' });
    assert.equal(r.trocados[0]?.para, '1.18.3');
  });

  test('a pessoa tinha trocado à mão e o XIXICA alcançou a mesma versão: volta a cuidar dela', () => {
    const r = igualarPlugins(yml('1.18.4', 'false'), yml('1.18.4', 'false'), { [YT]: '1.18.2' });
    assert.equal(r.registro[YT], '1.18.4');
    const depois = igualarPlugins(yml('1.18.4', 'false'), yml('1.18.5', 'false'), r.registro);
    assert.equal(depois.trocados[0]?.para, '1.18.5');
  });

  test('não põe plugin que a pessoa tirou, e mantém as quebras de linha do Windows', () => {
    const semLavasrc = yml('1.18.2', 'false').replace(/ {4}- dependency: "com[^\n]*\n {6}snapshot: false\n/, '').replace(/\n/g, '\r\n');
    const r = igualarPlugins(semLavasrc, yml('1.18.3', 'false'));
    assert.ok(!r.texto.includes('lavasrc'));
    assert.ok(r.texto.includes('youtube-plugin:1.18.3"\r\n      snapshot: false\r\n'));
  });
});
