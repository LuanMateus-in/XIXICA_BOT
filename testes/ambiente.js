// Prepara o ambiente dos testes: TEM que ser o primeiro import de cada arquivo de teste.
// Os módulos do bot que guardam coisas em disco (modos, histórico, sessões, comandos) leem o
// caminho do arquivo quando são carregados. Aqui cada processo de teste ganha uma pasta
// temporária só dele, pra nenhum teste encostar na pasta dados/ de verdade.
// (O "node --test" roda cada arquivo de teste num processo separado.)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const PASTA_DE_TESTE = mkdtempSync(join(tmpdir(), 'xixica-teste-'));

process.env.ARQUIVO_PREFERENCIAS = join(PASTA_DE_TESTE, 'preferencias.json');
process.env.ARQUIVO_HISTORICO = join(PASTA_DE_TESTE, 'historico.json');
process.env.ARQUIVO_SESSOES = join(PASTA_DE_TESTE, 'sessoes.json');
process.env.ARQUIVO_COMANDOS = join(PASTA_DE_TESTE, 'comandos.json');
process.env.ARQUIVO_LINKS = join(PASTA_DE_TESTE, 'links-do-painel.json');
