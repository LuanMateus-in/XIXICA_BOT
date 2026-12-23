# XIXICA

[![testes](https://github.com/LuanMateus-in/XIXICA_BOT/actions/workflows/testes.yml/badge.svg)](https://github.com/LuanMateus-in/XIXICA_BOT/actions/workflows/testes.yml)
![Node.js 22+](https://img.shields.io/badge/node-22%2B-3c873a)
[![licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-c8a04a)](LICENSE)

Bot de música para Discord com um **painel web** onde todo mundo da call controla a fila, ao vivo, pelo navegador ou pelo celular.

**[⬇ Baixar o XIXICA pra Windows](https://github.com/LuanMateus-in/XIXICA_BOT/releases/latest/download/XIXICA-portatil.zip)** (versão portátil, uns 90 MB) · [guia de instalação com imagens](docs/GUIA.md)

![O painel: a música tocando no toca-discos, a fila revezando entre quem pediu e uma votação pra pular em andamento](docs/imagens/painel-claro.webp)

<table>
  <tr>
    <td width="40%"><img src="docs/imagens/painel-escuro.webp" alt="O painel no modo escuro"></td>
    <td width="40%"><img src="docs/imagens/retrospectiva-escuro.webp" alt="A retrospectiva: mais tocadas e quem mais pediu"></td>
    <td width="20%"><img src="docs/imagens/celular-claro.webp" alt="O painel no celular"></td>
  </tr>
</table>

## Destaques

- **Painel ao vivo:** busca, fila arrastável, pausar, pular, embaralhar, repetir e barra de progresso. Qualquer mudança aparece na hora pra todo mundo.
- **Regras pra call em grupo:**
  - **fila justa:** as músicas se revezam entre quem pediu;
  - **votação pra pular:** com 3 ou mais na call, precisa da maioria;
  - **modo rádio:** quando a fila acaba, continua com músicas parecidas.
- **Retrospectiva:** as mais tocadas, quem mais pediu e o que tocou, com "tocar de novo".
- **Login com o Discord:** só quem está na call do bot mexe no painel.
- **Instalação em dois cliques no Windows:** o instalador pergunta só três coisas e confere cada uma na hora, um diagnóstico explica o que estiver errado, e um atualizador traz as versões novas.
- **115 testes automatizados**, rodando no GitHub Actions a cada push, junto com o lint e o build do painel.

## Como funciona

```mermaid
flowchart LR
    pessoas([Pessoas na call]) -->|"/tocar, /pular..."| discord[Discord]
    discord <-->|"comandos e eventos"| bot["Bot<br/>Node.js + discord.js"]
    bot <-->|"fila e controle"| lavalink["Lavalink<br/>Java"]
    lavalink ---|"busca e áudio"| youtube[(YouTube)]
    lavalink -->|"áudio"| voz[Canal de voz]
    navegador([Navegador ou celular]) -->|"HTTPS via ngrok"| painel["Painel<br/>Express + Socket.IO + React"]
    painel <-->|"mesmo processo"| bot
    navegador -.->|"login"| oauth[Discord OAuth2]
```

- O **bot** conversa com o Discord e cuida da fila. O áudio não passa por ele: o **Lavalink** busca a música no YouTube e toca direto no canal de voz.
- O **painel** roda no mesmo processo do bot. Toda mudança na fila vira um evento do **Socket.IO** que chega ao vivo em cada navegador conectado. As ações do painel e os comandos do Discord passam pela mesma lógica (`src/musica.js`).
- **Quem entra:** o login com o Discord (OAuth2) diz quem a pessoa é, e o bot confere a cada ação se ela continua na call. O **ngrok** dá ao painel um endereço público sem abrir portas no roteador.

## Tecnologias

- **Bot:** Node.js 22+, discord.js 14, lavalink-client
- **Áudio:** Lavalink 4 (Java), com o plugin do YouTube e, opcional, o LavaSrc (Spotify)
- **Painel:** React 19, Vite, Socket.IO, dnd-kit (arrastar a fila), Express 5
- **Qualidade:** testes com `node:test`, oxlint e GitHub Actions
- **Windows:** ícone na bandeja (PowerShell + WinForms), instalador e atualizador em `.bat` + Node

---

Daqui pra baixo, o guia é pra quem quer **rodar o próprio XIXICA** no próprio servidor do Discord.

## Antes de começar: onde o bot vai rodar

O XIXICA toca áudio do YouTube, e o YouTube **bloqueia quase sempre** pedidos vindos de servidores de nuvem (AWS, Oracle, Hetzner, hospedagens "grátis para bots"...). O erro típico é *"Sign in to confirm you're not a bot"*.

Por isso, o jeito mais confiável é rodar **num computador da sua casa** (internet residencial). Pode ser o seu PC, um notebook velho ou um mini PC. O bot fica ligado enquanto esse computador estiver ligado com o XIXICA aberto. Pros amigos acessarem o painel de fora, usamos um túnel gratuito (ngrok, o instalador configura).

> Tocar áudio do YouTube por um bot vai contra os termos de uso do YouTube. Para um bot pequeno, entre amigos, o risco prático é baixo, mas é por isso que o YouTube muda as coisas de tempos em tempos e às vezes algo para de funcionar até sair uma atualização (veja [Problemas comuns](#problemas-comuns)).

## O que você precisa

- Um **computador com Windows** que fique ligado enquanto o bot toca. Em Linux ou Mac também roda, mas sem o instalador e sem o ícone perto do relógio: veja a [instalação manual](#instalação-manual).
- Nada de conta no GitHub: o projeto é público, qualquer um baixa.
- Uma conta Google **secundária**: o YouTube exige login, e não vale arriscar a sua conta principal.
- (Opcional) Uma conta grátis no [ngrok](https://ngrok.com), pros amigos abrirem o painel de fora da sua casa.

O resto é resolvido sozinho: a versão portátil já traz o Node.js e o Java dentro da pasta, e o instalador cuida do Lavalink e das senhas.

---

## Instalação

**Nunca fez isso? Siga o [guia com imagens](docs/GUIA.md)**: ele mostra cada tela, na ordem em que o instalador pede.

### 1. Baixar o projeto

**O jeito mais fácil: a versão portátil.**

1. **[Clique aqui pra baixar o XIXICA-portatil.zip](https://github.com/LuanMateus-in/XIXICA_BOT/releases/latest/download/XIXICA-portatil.zip)** (uns 90 MB).
   Se for pela página de [Releases](https://github.com/LuanMateus-in/XIXICA_BOT/releases/latest), baixe o **XIXICA-portatil.zip**, não o "Source code" (esse é só o código, sem o que o XIXICA precisa pra funcionar).
2. Clique com o **botão direito** no arquivo baixado e escolha **Extrair tudo...** e depois **Extrair**. Escolha uma pasta fácil de achar, como Documentos.
   Não abra os arquivos direto de dentro do ZIP: eles só funcionam depois de extraídos (se abrir, o próprio XIXICA avisa).
3. Abra a pasta que apareceu e siga pro passo 2, aqui embaixo.

Se aparecer **"O Windows protegeu o computador"** ao abrir algum arquivo do XIXICA: clique em **Mais informações** e depois em **Executar assim mesmo**. Isso aparece com qualquer programa baixado da internet que não seja de uma empresa grande, e só na primeira vez: o instalador tira o aviso dos outros arquivos da pasta.

A versão portátil já traz o Node.js e o Java 21 dentro da pasta:
- nada é instalado no Windows;
- um Java ou um Node antigo que já exista no PC não atrapalha (é o erro mais comum em instalações novas);
- não precisa de Git: o `Atualizar XIXICA.bat` baixa as versões novas sozinho.

**Ou com o Git**, pra quem quer mexer no código:
```
git clone https://github.com/LuanMateus-in/XIXICA_BOT.git
```
Nesse caso o instalador instala o Node.js, o Java e o Git no Windows, se faltarem.

### 2. Dois cliques no `Instalar XIXICA.bat`

Ele está na pasta do projeto. Faz sozinho:
- na versão com Git: instala o que faltar (Node.js, Java e Git, pelo instalador de programas do Windows) e as dependências (na portátil, tudo isso já vem pronto);
- baixa o Lavalink (o programa que toca o áudio);
- cria a senha entre o bot e o Lavalink (ninguém precisa digitar);
- cria o atalho **XIXICA** na Área de Trabalho e no Menu Iniciar.

E pergunta só o que não dá pra adivinhar, abrindo a página certa em cada passo:
1. **O token do bot.** Se ainda não criou o bot: no [Developer Portal](https://discord.com/developers/applications), **New Application**, e no menu **Bot**, **Reset Token**. O resto do app (o Application ID) ele descobre pelo token.
2. **O Client Secret** (o login do painel): em **OAuth2 > Reset Secret**.
3. **Se os amigos vão abrir o painel de outras casas.** Na dúvida, responda "não": o bot funciona do mesmo jeito, e dá pra ligar depois rodando o instalador de novo. Se responder "sim", ele instala o ngrok e pede o *authtoken* e o domínio grátis da sua conta.

Cada valor é conferido no Discord (ou no ngrok) na hora: um token errado é avisado ali, não quando o bot não ligar. Os segredos aparecem como `****` enquanto você cola.

No fim, ele mostra o endereço de volta do login (já copiado: é só colar com Ctrl+V em **OAuth2 > Redirects** e clicar em **Save Changes**) e abre o convite do bot pro seu servidor.

Pode rodar o instalador de novo quando quiser (trocar de bot, ligar o ngrok depois...): o que já estiver certo fica, é só apertar Enter.

### 3. Ligar pela primeira vez

O instalador oferece ligar no fim (ou: o atalho **XIXICA**). Ele liga sem janela, pelo ícone perto do relógio.

Na primeira vez, o YouTube pede um login, e o XIXICA faz quase tudo sozinho:
1. o navegador abre na página do Google, com o código **já copiado**;
2. você cola (Ctrl+V) e entra com a **conta Google secundária**;
3. aparece a notificação "Login do YouTube feito": das próximas vezes ele não pede mais.

Perdeu a página ou fechou o navegador? Clique no ícone do XIXICA > **Fazer o login do YouTube** (ou na notificação): ele abre a página de novo e copia o código de novo. Ligando pelo `XIXICA.bat` (com janela), o código também aparece destacado em amarelo na janela.

Pronto: entre numa call e use `/tocar`. O bot entra, toca e manda no chat o link do painel. Quando ele sai da call, apaga essa mensagem: o link só fica no chat enquanto funciona (fora da call ele levaria a uma página de erro).

### No dia a dia

Abra pelo atalho **XIXICA**: ele liga sem janela nenhuma, e o ícone aparece perto do relógio (se não aparecer, olhe na setinha **^**):
- favinho (hexágono) amarelo no canto: ligando ou desligando;
- favinho verde: ligado;
- ícone cinza: desligado.

Clicando no ícone:
- **Abrir painel**, **Ligar**, **Desligar** e **Ver logs**;
- **Conferir instalação**: confere tudo e diz, em português, o que está errado e como consertar (o mesmo que `npm run diagnostico`);
- **Gerar pacote pra suporte**: cria um ZIP na Área de Trabalho com o Conferir instalação e os logs, **sem** o token, as senhas, o login do YouTube, o domínio do ngrok e o seu nome de usuário do Windows. É só mandar pra quem vai te ajudar (o mesmo que `npm run suporte`);
- **Fazer o login do YouTube**: só aparece enquanto falta o login (veja acima);
- **Atualizar o XIXICA**: baixa a versão mais nova (o mesmo que o `Atualizar XIXICA.bat`);
- **Fechar**.

Quando fica pronto, quando dá erro e quando o YouTube pede login, aparece uma notificação do Windows (com o nome "Windows PowerShell", porque o ícone é um script do PowerShell). Ao desligar, o bot avisa no chat e sai das calls.

### Atualizar

Dois cliques no `Atualizar XIXICA.bat` (ou **Atualizar o XIXICA** no ícone).

**Na versão portátil**, ele baixa o ZIP da versão mais nova da página de Releases, troca os arquivos e mostra o que mudou. O seu `.env`, `dados/`, `temas/`, `logs/` e o login do YouTube (no `lavalink/application.yml`) ficam.

**Na versão com Git**, ele:
- baixa a versão mais nova do GitHub e mostra o que mudou;
- conserta sozinho pastas que vieram em ZIP, que estão no ramo errado ou que dão "no tracking information" no `git pull`;
- instala as dependências novas;
- não toca no seu `.env`, `dados/`, `temas/`, `logs/` nem no Lavalink.

Se você mexeu à mão em algum arquivo do projeto, ele avisa antes e, se você confirmar, guarda um backup no git.

### Desinstalar

Dois cliques no `Desinstalar XIXICA.bat`. Antes de apagar qualquer coisa, ele mostra o que vai e o que não vai ser apagado, e pergunta.

**Apaga:** a pasta do XIXICA inteira (o bot, o Lavalink, o login do YouTube, o histórico e os logs) e os atalhos da Área de Trabalho e do Menu Iniciar. Se o XIXICA estiver ligado, ele desliga antes (o bot avisa no chat e sai das calls).

**Oferece:** guardar uma cópia das configurações em Documentos e desinstalar o ngrok, se você não usa ele pra mais nada. Se você instalar de novo depois, o instalador acha a cópia sozinho e pergunta se é pra usar: volta o mesmo bot, o login do YouTube e o histórico, e o resto é só apertar Enter. No fim, ele oferece apagar a cópia (ela tem o token).

**Não apaga** (e explica no fim como tirar, se quiser):
- **o bot no Discord**: o app continua no Developer Portal e nos servidores, só que offline. Pra apagar de vez: no Developer Portal, **Excluir aplicativo** (*Delete App*);
- **a permissão do YouTube na conta Google secundária**: o código de acesso é apagado junto com a pasta, mas a permissão continua na conta até você remover em [myaccount.google.com/connections](https://myaccount.google.com/connections);
- **o ngrok**, se você não pediu pra desinstalar, com a sua conta e o domínio grátis no site dele;
- **na versão com Git: o Node.js, o Java e o Git**, porque outros programas do PC podem usar;
- **o `XIXICA-portatil.zip`** que você baixou, se ainda estiver nos Downloads.

### Ao ligar, o XIXICA se conserta sozinho

Antes de ligar, o XIXICA confere e conserta o que não precisa de ninguém pra decidir:
- dependências faltando ou desatualizadas: roda o `npm install`;
- `Lavalink.jar` faltando: baixa;
- `lavalink/application.yml` faltando, ou com uma senha diferente da do `.env`: cria ou iguala;
- uma versão nova do plugin do YouTube que veio com uma atualização: troca a versão no `application.yml` (o resto do arquivo, com a senha e o login do YouTube, fica). Se você trocou a versão à mão, ele respeita a sua escolha.

E se o build do painel falhar, avisa com destaque (inclusive na notificação), em vez de deixar o painel em branco.

---

## Instalação manual

Pra Linux, Mac, ou quem prefere fazer na mão.

1. Instale o [Node.js](https://nodejs.org) 22 ou mais novo e o [Java](https://adoptium.net) 17 ou mais novo.
2. Na pasta do projeto: `npm install` (instala o bot e o painel).
3. Crie o bot no [Developer Portal](https://discord.com/developers/applications):
   - **Bot > Reset Token**: o `DISCORD_TOKEN`. Não precisa ligar nenhum "Privileged Gateway Intent".
   - **General Information > Application ID**: o `CLIENT_ID`.
   - **OAuth2 > Client Secret**: o `DISCORD_CLIENT_SECRET`. Em **Redirects**, adicione `http://localhost:3000/auth/callback` e clique em **Save Changes** (é fácil esquecer, e sem isso o login do painel dá erro).
   - Convide o bot: `https://discord.com/oauth2/authorize?client_id=SEU_CLIENT_ID&scope=bot+applications.commands&permissions=3148800` (ver canais, enviar mensagens, conectar e falar).
4. Copie o `.env.example` com o nome `.env` e preencha. A senha do Lavalink pode ficar vazia: o XIXICA cria.
5. `npm run iniciar`. Na primeira vez ele baixa o Lavalink, cria o `lavalink/application.yml` e pede o login do YouTube (veja o passo 3 acima). Pra desligar: Ctrl+C.
6. (Opcional) `npm run diagnostico` confere tudo.

### Painel para os amigos, com ngrok (na mão)

O instalador faz isto sozinho; na mão:
1. Crie uma conta grátis em [ngrok.com](https://dashboard.ngrok.com/signup) e pegue o seu domínio fixo grátis em **Domains** (algo como `nome-nome-nome.ngrok-free.dev`).
2. Instale o ngrok **pela Microsoft Store** (link na [página de download](https://ngrok.com/download)). O `winget` instala uma versão antiga demais, e o `ngrok update` costuma ser barrado pelo antivírus do Windows.
3. `ngrok config add-authtoken SEU_TOKEN` (o token fica em **Your Authtoken**, no site do ngrok, e é secreto).
4. No `.env`: `PAINEL_URL=https://seu-dominio.ngrok-free.dev` (sem barra no final).
5. No Developer Portal, em **OAuth2 > Redirects**, adicione `https://seu-dominio.ngrok-free.dev/auth/callback` e clique em **Save Changes**.

O XIXICA liga o túnel junto. Na primeira visita, o ngrok mostra uma página de aviso; é só clicar em **Visit Site**.

## (Opcional, experimental) Playlists do Spotify

Liga a opção de colar links do Spotify (playlist, álbum ou música) no `/tocar` e no painel. O Spotify só entrega a **lista**; cada música é tocada **no YouTube**. Vem desligado: quem não fizer nada continua com o XIXICA igual.

Em resumo: o dono do app precisa de **Spotify Premium**; você cria um app no painel de desenvolvedor do Spotify, cola o Client ID e o Client Secret no `lavalink/application.yml` e troca `spotify: false` por `spotify: true`. Playlists feitas pelo próprio Spotify (Top Brasil, Daily Mix...) não funcionam.

**O passo a passo completo, o que funciona e o que não funciona, e os problemas comuns estão em [docs/SPOTIFY.md](docs/SPOTIFY.md).**

> **Experimental:** pronto e testado do lado do XIXICA, mas ainda não testado com chaves de verdade (precisa de Premium). Se você testar, conte se funcionou.

---

## Usando

| Comando | O que faz |
|---|---|
| `/tocar <busca ou link>` | Entra na sua call e toca. Com link de playlist, adiciona a playlist inteira (até 100 músicas) |
| `/fila` | Mostra a música atual e as próximas |
| `/pular` | Pula a música atual. Com 3 ou mais pessoas na call, vira uma votação com um botão pros outros votarem |
| `/pausar` e `/continuar` | Pausa e volta a tocar a música atual |
| `/embaralhar` | Embaralha as próximas músicas |
| `/repetir <modo>` | Repete a fila inteira, só a música atual, ou desliga o repetir |
| `/remover <posição>` | Tira uma música da fila |
| `/historico [período]` | A retrospectiva: esta call, os últimos 7 dias ou desde sempre |
| `/modo [qual] [estado]` | Liga ou desliga a fila justa, a votação e o modo rádio. Sem opções, mostra como estão |
| `/painel` | Manda o link do painel, só pra quem pediu |
| `/sair` | Sai da call |

No **painel**, quem estiver na call entra com o Discord e consegue:
- buscar e escolher o resultado;
- colar links de vídeo ou de playlist;
- pausar, pular, embaralhar e repetir (os botões embaixo da música atual);
- arrastar a barra de progresso pra ir pra outro ponto da música;
- arrastar a fila pela alça ⠿ pra mudar a ordem;
- remover músicas;
- ligar e desligar os modos da call (as caixinhas embaixo da música atual);
- abrir a **Retrospectiva** (o relógio no topo, ao lado do seu nome) e pôr de volta na fila qualquer música que já tocou;
- trocar entre o painel claro e o escuro (o sol ou a lua no topo). Sem escolher, ele segue o claro/escuro do sistema; a escolha fica guardada no navegador de cada pessoa.

As suas músicas na fila ficam marcadas com um filete de mel na margem.

O botão de repetir passa por três modos a cada clique: **desligado → a fila inteira → só esta música** (aceso quando ligado; com um "1" no ícone quando é só a música).

### Os modos da call

Valem pro servidor do Discord inteiro e ficam salvos de uma call pra outra (em `dados/preferencias.json`). Quem muda um modo muda pra todo mundo, e os outros recebem um aviso no painel dizendo quem foi. Com o bot tocando, só quem está na call pode mudar.

- **Fila justa** (começa ligada). A fila reveza entre quem pediu: uma de cada pessoa por rodada, começando por quem ainda não tocou nada. Arrastar e embaralhar continuam valendo, mas só mudam a ordem das músicas *de cada pessoa*: arrastar a sua 3ª música pro topo faz dela a sua próxima, na sua vez. Com a fila cheia (300), a pessoa com mais músicas cede a última pra quem tem menos.
- **Votação pra pular** (começa ligada). Com 1 ou 2 pessoas na call, pular é direto. Com 3 ou mais, cada pedido vira um voto e a música pula quando a maioria votou (3 pessoas: 2 votos; 4: 3; 5: 3). Quem pediu a música e as músicas da rádio pulam direto. Quem sai da call leva o voto junto.
- **Modo rádio** (começa desligado). Quando a fila acaba e tem gente na call, o bot toca uma música parecida com a última (do "Mix" do YouTube), uma por vez: qualquer pedido entra na frente. Não repete o que tocou há pouco e pula lives e vídeos com mais de 12 minutos. Sem ninguém na call, a rádio não toca.

### Retrospectiva

Tudo o que toca fica anotado em `dados/historico.json` (as últimas 3000 músicas de cada servidor). Uma música só entra nas contas (mais tocadas, quem mais pediu, tempo de som) se tocou inteira, por 30 segundos ou por metade dela: as puladas no começo aparecem só na lista de recentes.

### Temas especiais (o easter egg)

Quando uma música específica toca, o painel de todo mundo muda de cara e volta ao normal quando ela acaba. É só visual: a fila e os botões continuam iguais. O projeto vem com um: toque **Shake It Bololô** (do canal AOM) e veja. 🔊

Pra criar os seus (as piadas internas do seu servidor):
1. Crie a pasta `temas` na pasta do projeto e copie o `temas.example.json` pra dentro dela com o nome `temas.json`. A pasta inteira fica fora do git, então as piadas e as imagens não vão pro GitHub, e o painel só mostra elas pra quem entrou com o Discord.
2. Pra cada tema, diga **quando** ele liga, em `gatilho`:
   - `ids`: o ID do vídeo do YouTube (o que vem depois de `v=` ou de `youtu.be/` no link);
   - `palavras`: palavras do título (sem diferença de maiúscula e acento). Escolha palavras raras, senão outras músicas ligam o tema sem querer.
3. E **como** ele fica (tudo opcional):
   - `textos`: `titulo` (no lugar do "XIXICA" no topo), `tocandoAgora`, `faixa` (a faixa que rola no topo: uma frase ou uma lista delas, que passam uma depois da outra) e `aba` (o título da aba do navegador);
   - `emojis`: os que caem no fundo;
   - `fundo`: o nome de uma imagem (`.jpg`, `.png`, `.gif` ou `.webp`) que você colocou na mesma pasta `temas`;
   - `cores`: os nomes estão no `painel/src/index.css`, como `--bg` e `--accent`.

   O `estilo` por enquanto é só `"zoeira"`.
4. Salve e recarregue o painel. Não precisa reiniciar o bot.

Um tema seu que pega a mesma música de um tema do projeto **substitui** o do projeto. Dá pra ter a sua versão do Bololô, por exemplo.

Quem pediu ao sistema pra reduzir animações vê só as cores e os textos, sem nada balançando.

## Testes

```
npm test
```

Testa a fila, a fila justa, a votação, o histórico, a rádio, os eventos do player e os comandos do Discord, sem precisar do Discord, do Lavalink nem de internet (o player e o Discord são de mentira; a fila é a da lib de verdade). Os testes usam arquivos temporários: a pasta `dados/` não é tocada.

No GitHub, eles rodam sozinhos a cada push (GitHub Actions, em `.github/workflows/testes.yml`), no Node 22 e na LTS mais nova, junto com o lint e o build do painel. O selo **testes** no topo deste README mostra o resultado do último push.

## Publicar uma versão nova (pra quem mantém o projeto)

A versão portátil é montada e publicada pelo GitHub Actions (`.github/workflows/release.yml`), num Windows limpo:
1. Mude a `"version"` do `package.json` (por exemplo, pra `1.1.0`) e faça o commit.
2. Marque a versão e mande pro GitHub:
   ```
   git tag v1.1.0
   git push origin v1.1.0
   ```
3. Em alguns minutos, a Release `v1.1.0` aparece na página de Releases com o `XIXICA-portatil.zip`. O texto dela tem as instruções pra quem baixa (`.github/release-notas.md`) e a lista dos commits desde a versão anterior. Se um teste falhar, nada é publicado.
4. O link de download do topo deste README passa a baixar a versão nova sozinho, e quem já tem o XIXICA recebe um aviso de versão nova ao ligar.

**Se o YouTube quebrou:** troque a versão do plugin do YouTube no `lavalink/application.example.yml` (veja os [releases do youtube-source](https://github.com/lavalink-devs/youtube-source/releases)) e publique uma versão nova. Quem atualizar recebe o plugin novo sozinho: ao ligar, o XIXICA copia a versão do modelo pro `application.yml` de cada instalação.

A tag tem que ser igual à versão do `package.json`. Pra montar o ZIP aqui mesmo, sem publicar: `npm run empacotar` (sai em `pacote/`, fora do git; precisa de Windows).

## Problemas comuns

**Primeiro passo pra qualquer problema:** no ícone perto do relógio, **Conferir instalação** (ou `npm run diagnostico`). Ele confere o Node, o Java, as dependências, se o painel compila, o token, o Client Secret, se o bot está no servidor, o `GUILD_ID`, a senha e o login do Lavalink, o ngrok e se o painel abre de fora, e diz como consertar cada coisa.

**Não resolveu?** No ícone, **Gerar pacote pra suporte**: ele cria um ZIP na Área de Trabalho, sem nenhum segredo, com tudo o que alguém precisa pra descobrir o problema à distância. Mande pra quem vai te ajudar.

**O painel abre só com a cor de fundo, sem nada.**
O painel agora explica o que aconteceu: espere uns segundos e ele mostra a mensagem de erro (mande um print pra quem hospeda). Quem hospeda: rode o **Conferir instalação**, que testa se o painel compila. Do lado de quem abre, um **Ctrl+F5** resolve quando o navegador guardou uma versão velha.

**"Não consegui tocar ..." ou o YouTube recusando tudo.**
Abra o `logs/lavalink.log` e procure linhas `Client [...] failed:`. O YouTube muda com frequência; o que costuma resolver:
- Atualizar o XIXICA (`Atualizar XIXICA.bat`): quando o YouTube quebra, a correção costuma vir numa versão nova, com o plugin do YouTube atualizado, e o XIXICA troca a versão sozinho ao ligar.
- Se ainda não saiu versão nova: troque você mesmo a versão do plugin no `lavalink/application.yml` (veja os [releases do youtube-source](https://github.com/lavalink-devs/youtube-source/releases)). O XIXICA anota a versão que ele pôs e não desfaz a sua troca.
- Refazer o login do YouTube: no `lavalink/application.yml`, apague a linha `refreshToken` (ou ponha um `#` na frente) e ligue de novo.

**O login do painel dá erro 400.**
O endereço de volta não está cadastrado. No Developer Portal, em **OAuth2 > Redirects**, precisa estar exatamente `<PAINEL_URL>/auth/callback`, salvo com **Save Changes**. Abra o painel pelo mesmo endereço do `PAINEL_URL` (por exemplo, `localhost` e `127.0.0.1` contam como sites diferentes).

**"O XIXICA já parece estar rodando".**
Já tem um XIXICA aberto, numa janela ou no ícone perto do relógio. Se não tiver nenhum, use o `Parar XIXICA.bat` (ou `npm run parar`) e tente de novo.

**`git pull` dá "There is no tracking information" (ou outro erro do git).**
Use o `Atualizar XIXICA.bat` em vez do `git pull`: ele conserta a pasta sozinho.

**O ícone não aparece perto do relógio.**
O Windows costuma esconder ícones novos na setinha **^**. Dá pra arrastar o ícone de lá pra barra, pra ele ficar sempre visível.

**O atalho parou de funcionar depois que mudei a pasta de lugar, ou troquei a foto do bot e o ícone não mudou.**
O atalho guarda o caminho da pasta e uma cópia da foto. Rode `npm run atalho` de novo (com o XIXICA fechado, pro ícone da bandeja mudar também).

**Os comandos novos não aparecem no Discord.**
O bot manda a lista sozinho ao ligar, e a janela mostra "Comandos atualizados no Discord". Se mostrar um erro, rode `npm run deploy` pra ver o motivo. Sem `GUILD_ID`, o Discord pode levar alguns minutos (ou pedir pra reabrir o app).

**Comandos aparecendo duas vezes.**
Acontece quando você usou o deploy com `GUILD_ID` e depois sem (ou o contrário). Com o `.env` no modo que você **não** quer mais, rode `npm run deploy -- --limpar` (apaga os comandos daquele modo). Depois volte o `.env` ao modo certo.

**Mudei o código do painel e nada mudou.**
O `npm run iniciar` refaz o build do painel sozinho quando o código muda. Se você usa o `npm start` direto, rode `npm run build` antes.

---

## Como o projeto é organizado

```
src/
  index.js            o bot: entrar e sair da call, quem está ouvindo, mensagens no chat
  comandos.js         os slash commands: como aparecem no Discord e o que fazem
  eventos.js          o que acontece quando uma música começa, termina ou a fila acaba
  musica.js           a lógica da fila (buscar, adicionar, pular, remover, mover)
  fila-justa.js       o revezamento entre quem pediu
  votacao.js          a votação pra pular
  radio.js            o modo rádio
  historico.js        o que tocou (a retrospectiva)
  preferencias.js     os modos da call de cada servidor
  links-do-painel.js  apaga do chat a mensagem com o link do painel quando o bot sai da call
  web.js              o servidor do painel (Express + Socket.IO)
  auth.js             o login com Discord (OAuth2)
  sessoes.js          as sessões de login (salvas em dados/, valem 1 semana)
  deploy-commands.js  registra os comandos no Discord
painel/               o painel web (React + Vite)
Instalar XIXICA.bat   o instalador (scripts/instalar.js)
Atualizar XIXICA.bat  o atualizador (scripts/atualizar.js)
Desinstalar XIXICA.bat  o desinstalador (scripts/desinstalar.js)
XIXICA.bat            liga com janela (scripts/iniciar.js)
scripts/
  instalar.js         o assistente de instalação (npm run instalar)
  atualizar.js        baixa a versão nova do GitHub e conserta a pasta (npm run atualizar)
  atualizar-portatil.js  o mesmo, na versão portátil: baixa o ZIP novo da página de Releases
  empacotar.js        monta o ZIP da versão portátil (npm run empacotar)
  diagnostico.js      confere a instalação inteira (npm run diagnostico)
  desinstalar.js      apaga a pasta e os atalhos, e explica o que fica fora dela
  suporte.js          o pacote pra suporte: o diagnóstico e os logs num ZIP, sem os segredos (npm run suporte)
  comum.js            o que os scripts acima e o iniciar.js usam em comum
  iniciar.js          conserta o que der, e liga Lavalink, bot e túnel numa janela só
  bandeja.ps1         o ícone perto do relógio (Windows): liga o iniciar.js sem janela
  criar-atalho.ps1    cria o atalho do ícone (npm run atalho)
  xixica.ico          o ícone padrão (o atalho usa a foto do bot, quando tem)
  parar.js            desliga quando ficou rodando sem janela (Windows)
lavalink/             Lavalink.jar + application.yml (criados sozinhos; ficam fora do git)
dados/                criada sozinha, fora do git: os logins do painel (sessoes.json; apagar = deslogar
                      todo mundo), os modos (preferencias.json), o histórico (historico.json) e o
                      registro dos comandos enviados ao Discord (comandos.json) e qual mensagem
                      tem o link do painel (links-do-painel.json), e a última versão dos plugins
                      do Lavalink que o XIXICA pôs no application.yml (plugins-do-lavalink.json)
testes/               os testes (npm test)
docs/
  SPOTIFY.md          guia pra ligar os links do Spotify (opcional)
temas.example.json    modelo das piadas internas (copie como temas/temas.json; a pasta temas/ fica fora do git)
```

---

## Licença

[MIT](LICENSE) © Luan Mateus. Pode usar, modificar e distribuir à vontade, desde que mantenha o aviso de copyright do arquivo `LICENSE`.
