import './ambiente.js';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { tokenDaLinha, versaoMaisNova } from '../scripts/comum.js';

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
