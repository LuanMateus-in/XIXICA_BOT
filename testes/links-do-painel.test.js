import './ambiente.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { apagarLink, guardarLink, servidoresComLink } from '../src/links-do-painel.js';

// Um canal do Discord de mentira: guarda quais mensagens foram apagadas.
//   erro: o código de erro do Discord que o delete vai lançar (ou nada)
function criarCanal(erro) {
  const apagadas = [];
  return {
    apagadas,
    messages: {
      async delete(id) {
        if (erro) throw Object.assign(new Error('Discord recusou'), { code: erro });
        apagadas.push(id);
      },
    },
  };
}
const buscarEsse = (canal) => async () => canal;

describe('links do painel', () => {
  test('apaga a mensagem anotada do servidor, e só uma vez', async () => {
    const canal = criarCanal();
    guardarLink('servidor-a', 'canal-1', 'mensagem-1');
    assert.equal(await apagarLink('servidor-a', buscarEsse(canal)), true);
    assert.deepEqual(canal.apagadas, ['mensagem-1']);
    // o desligar e o evento de saída chamam os dois: a segunda vez não tem o que apagar
    assert.equal(await apagarLink('servidor-a', buscarEsse(canal)), false);
    assert.deepEqual(canal.apagadas, ['mensagem-1']);
  });

  test('a anotação fica no arquivo (pra apagar depois de um desligamento à força)', () => {
    guardarLink('servidor-b', 'canal-2', 'mensagem-2');
    const arquivo = JSON.parse(readFileSync(process.env.ARQUIVO_LINKS, 'utf8'));
    assert.deepEqual(arquivo['servidor-b'], { canalId: 'canal-2', mensagemId: 'mensagem-2' });
    assert.ok(servidoresComLink().includes('servidor-b'));
  });

  test('um link novo no mesmo servidor substitui o anterior', async () => {
    const canal = criarCanal();
    guardarLink('servidor-c', 'canal-3', 'antiga');
    guardarLink('servidor-c', 'canal-3', 'nova');
    await apagarLink('servidor-c', buscarEsse(canal));
    assert.deepEqual(canal.apagadas, ['nova']);
  });

  test('mensagem já apagada (ou canal sumido): sem erro e sem aviso', async (t) => {
    const aviso = t.mock.method(console, 'error', () => {});
    for (const codigo of [10008, 10003, 50001]) {
      guardarLink('servidor-d', 'canal-4', 'mensagem-4');
      assert.equal(await apagarLink('servidor-d', buscarEsse(criarCanal(codigo))), false);
    }
    assert.equal(aviso.mock.callCount(), 0);
    assert.ok(!servidoresComLink().includes('servidor-d'));
  });

  test('outro erro do Discord: avisa no terminal, mas não derruba nada', async (t) => {
    const aviso = t.mock.method(console, 'error', () => {});
    guardarLink('servidor-e', 'canal-5', 'mensagem-5');
    assert.equal(await apagarLink('servidor-e', buscarEsse(criarCanal(500))), false);
    assert.equal(aviso.mock.callCount(), 1);
  });

  test('servidor sem link anotado: nada a fazer', async () => {
    assert.equal(await apagarLink('servidor-sem-nada', async () => { throw new Error('não devia buscar'); }), false);
  });
});
