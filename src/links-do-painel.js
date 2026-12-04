// O link do painel só pode ficar no chat enquanto o bot está na call. Fora dela, quem clica
// num "Cheguei" antigo cai numa página de erro (o painel ou o túnel estão desligados) e acha
// que o bot quebrou.
// Por isso o bot apaga a mensagem com o link quando sai da call. Pra dar conta também de quando
// o XIXICA é fechado à força (o PC desligou, travou), fica anotado em dados/links-do-painel.json
// qual mensagem tem o link: na próxima vez que ligar, ele apaga a que ficou pra trás.
// Não importa nada do Discord: quem chama passa como achar o canal (buscarCanal).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// ARQUIVO_LINKS: só pros testes usarem outro arquivo
const ARQUIVO = process.env.ARQUIVO_LINKS ?? fileURLToPath(new URL('../dados/links-do-painel.json', import.meta.url));

// guildId -> { canalId, mensagemId }: a mensagem com o link, uma por servidor
const links = carregar();

function carregar() {
  if (!existsSync(ARQUIVO)) return {};
  try {
    const lido = JSON.parse(readFileSync(ARQUIVO, 'utf8'));
    return lido && typeof lido === 'object' && !Array.isArray(lido) ? lido : {};
  } catch {
    return {}; // arquivo estragado: no pior caso, um link antigo fica no chat
  }
}

// grava num arquivo temporário e troca (mesmo cuidado do sessoes.js)
function salvar() {
  try {
    mkdirSync(dirname(ARQUIVO), { recursive: true });
    writeFileSync(`${ARQUIVO}.tmp`, JSON.stringify(links, null, 2));
    renameSync(`${ARQUIVO}.tmp`, ARQUIVO);
  } catch (erro) {
    console.error(`Não consegui salvar ${ARQUIVO}:`, erro.message);
  }
}

// Anota qual mensagem tem o link deste servidor (chamar depois de mandar o "Cheguei").
export function guardarLink(guildId, canalId, mensagemId) {
  links[guildId] = { canalId, mensagemId };
  salvar();
}

// os servidores com um link anotado (ao ligar, todos são de uma call que já acabou)
export const servidoresComLink = () => Object.keys(links);

// Os erros do Discord que querem dizer "não tem mais o que apagar": a mensagem já foi apagada
// (10008), o canal não existe mais (10003) ou o bot perdeu o acesso a ele (50001).
const JA_NAO_EXISTE = [10003, 10008, 50001];

// Apaga a mensagem com o link deste servidor, se houver.
//   buscarCanal(canalId) -> o canal do Discord (o client.channels.fetch do index.js)
// Tira da lista ANTES de apagar: duas chamadas seguidas (ex.: o desligar e o evento de saída)
// não tentam apagar a mesma mensagem duas vezes. Nunca lança erro: no pior caso o link fica.
export async function apagarLink(guildId, buscarCanal) {
  const link = links[guildId];
  if (!link) return false;
  delete links[guildId];
  salvar();
  try {
    const canal = await buscarCanal(link.canalId);
    await canal.messages.delete(link.mensagemId);
    return true;
  } catch (erro) {
    if (!JA_NAO_EXISTE.includes(erro.code)) console.error('Não consegui apagar o link do painel:', erro.message);
    return false;
  }
}
