# XIXICA

Bot de música para Discord com um **painel web** onde todo mundo da call controla a fila.

- `/tocar` com nome de música, link de vídeo ou link de playlist do YouTube (e do Spotify, opcional: passo 8)
- Painel no navegador (inclusive no celular):
  - busca com escolha do resultado;
  - fila que dá pra **arrastar** pra reordenar;
  - pausar, pular e remover músicas;
  - barra de progresso que dá pra arrastar pra adiantar ou voltar a música;
  - embaralhar e repetir (a fila inteira ou só a música atual);
  - importar playlists inteiras;
  - **retrospectiva**: o que tocou na call, na semana ou desde sempre, as mais tocadas, quem mais pediu, e um botão pra pôr qualquer uma de volta na fila.
- **Modos da call** (liga e desliga no painel ou com `/modo`):
  - **fila justa**: as músicas se revezam entre quem pediu, em vez de quem importou uma playlist de 100 músicas tomar a call;
  - **votação pra pular**: com 3 ou mais pessoas na call, pular precisa da maioria (quem pediu a música pula direto);
  - **modo rádio**: quando a fila acaba, continua com músicas parecidas com a última, em vez de ficar em silêncio.
- Login com Discord no painel: só quem está na call do bot consegue mexer, e cada música mostra quem pediu. O login vale por uma semana, mesmo que o bot reinicie
- Tudo atualiza ao vivo pra todo mundo
- Sai sozinho da call quando a fila acaba (10 minutos depois) ou quando fica sozinho (5 minutos depois)

Este guia é para quem quer **rodar o próprio XIXICA** no próprio servidor do Discord.

---

## Antes de começar: onde o bot vai rodar

O XIXICA toca áudio do YouTube, e o YouTube **bloqueia quase sempre** pedidos vindos de servidores de nuvem (AWS, Oracle, Hetzner, hospedagens "grátis para bots"...). O erro típico é *"Sign in to confirm you're not a bot"*.

Por isso, o jeito mais confiável é rodar **num computador da sua casa** (internet residencial). Pode ser o seu PC, um notebook velho ou um mini PC. O bot fica ligado enquanto esse computador estiver ligado com o XIXICA aberto. Pros amigos acessarem o painel de fora, usamos um túnel gratuito (ngrok, passo 7).

> Tocar áudio do YouTube por um bot vai contra os termos de uso do YouTube. Para um bot pequeno, entre amigos, o risco prático é baixo, mas é por isso que o YouTube muda as coisas de tempos em tempos e às vezes algo para de funcionar até sair uma atualização (veja [Problemas comuns](#problemas-comuns)).

## O que você precisa

| | Versão | Pra quê |
|---|---|---|
| [Node.js](https://nodejs.org) | 22 ou mais nova | roda o bot e o painel |
| [Java](https://adoptium.net) (Temurin) | 17 ou mais nova | roda o Lavalink, o programa que toca o áudio |
| Uma conta Google **secundária** | | o YouTube exige login; não use a sua conta principal |
| [ngrok](https://ngrok.com) (opcional) | 3.28 ou mais nova | pros amigos abrirem o painel de fora da sua casa |

O ícone na bandeja e os atalhos de ligar e desligar (`XIXICA.bat`, `Parar XIXICA.bat`) são para **Windows**. Em Linux ou Mac, use `npm run iniciar` e desligue com Ctrl+C.

---

## Instalação

### 1. Baixar o projeto

```
git clone https://github.com/LuanMateus-in/XIXICA_BOT.git
cd XIXICA_BOT
npm install
```

(Ou baixe o ZIP pelo GitHub e extraia.) O `npm install` instala o bot e o painel.

### 2. Criar o bot no Discord

1. Abra o [Developer Portal](https://discord.com/developers/applications) e clique em **New Application**. O nome que você der aqui é o nome do bot.
2. Em **Bot**, clique em **Reset Token** e guarde o token (vai no `DISCORD_TOKEN`). Não precisa ligar nenhum dos "Privileged Gateway Intents".
3. Em **General Information**, copie o **Application ID** (vai no `CLIENT_ID`).
4. Em **OAuth2**:
   - copie o **Client Secret** (vai no `DISCORD_CLIENT_SECRET`);
   - em **Redirects**, adicione `http://localhost:3000/auth/callback`;
   - clique em **Save Changes** no rodapé. É fácil esquecer, e sem isso o login do painel dá erro.
5. Convide o bot para o seu servidor abrindo este link, com o seu Application ID no lugar de `SEU_CLIENT_ID`:
   ```
   https://discord.com/oauth2/authorize?client_id=SEU_CLIENT_ID&scope=bot+applications.commands&permissions=3148800
   ```
   (`3148800` = ver canais, enviar mensagens, conectar e falar em canais de voz.)

### 3. Preencher o `.env`

Copie o arquivo `.env.example` com o nome `.env` e preencha. Cada campo tem uma explicação dentro do arquivo. A senha do Lavalink você inventa: só precisa ser igual nos dois arquivos (este e o do passo 4).

> O `.env` tem segredos. Ele já está fora do git; nunca mande ele pra ninguém.

### 4. Lavalink (o programa que toca o áudio)

1. Baixe o `Lavalink.jar` (versão **4.2 ou mais nova**) nos [releases do Lavalink](https://github.com/lavalink-devs/Lavalink/releases) e coloque na pasta `lavalink/`.
2. Copie `lavalink/application.example.yml` com o nome `lavalink/application.yml` e troque a senha (`password`) pela mesma do `LAVALINK_PASSWORD`.

O plugin do YouTube é baixado sozinho na primeira vez que o Lavalink liga.

### 5. Registrar os comandos

```
npm run deploy
```

Com `GUILD_ID` no `.env`, os comandos aparecem na hora, só naquele servidor. Sem `GUILD_ID`, valem em todos os servidores do bot (pode levar alguns minutos pra aparecerem).

Daqui pra frente o bot faz isso sozinho: toda vez que liga, confere se a lista de comandos mudou (por exemplo, depois de atualizar o projeto) e só então manda de novo pro Discord.

### 6. Ligar

Dois jeitos, e os dois ligam tudo na ordem certa (Lavalink, bot e túnel):

**Pelo ícone perto do relógio (Windows, o jeito do dia a dia).** Rode uma vez:

```
npm run atalho
```

Isso cria o atalho **XIXICA** na Área de Trabalho e no Menu Iniciar, com a foto de perfil do seu bot como ícone (a mesma que aparece na aba do painel; sem foto, fica um favo de mel com uma abelha). Abrindo por ele, o XIXICA liga sem janela nenhuma e o ícone aparece perto do relógio (se não aparecer, olhe na setinha **^**):
- favinho (hexágono) amarelo no canto: ligando ou desligando;
- favinho verde: ligado;
- ícone cinza: desligado.

Clicando no ícone: **Abrir painel**, **Ligar** ou **Desligar**, **Ver logs** e **Fechar**. Quando fica pronto, quando dá erro e quando o YouTube pede login, aparece uma notificação do Windows. As notificações vêm com o nome "Windows PowerShell", porque o ícone é um script do PowerShell.

**Com janela:** dois cliques no `XIXICA.bat` (Windows) ou `npm run iniciar` (qualquer sistema). Tudo o que acontece aparece na janela, e ela avisa quando estiver pronto ("Tudo ligado!"). Pra desligar, feche a janela ou aperte **Ctrl+C**.

Dos dois jeitos, ao desligar o bot avisa no chat e sai das calls.

**Na primeira vez, use o jeito com janela.** O Lavalink pede o login do YouTube, e aparece na janela algo como:

```
OAUTH INTEGRATION: To give youtube-source access to your account, go to https://www.google.com/device and enter code XXX-XXX-XXXX
```

1. Abra o link, digite o código e entre com a **conta Google secundária**.
2. Depois de autorizar, o Lavalink mostra um `refresh token`, que também fica no `logs/lavalink.log`.
3. Cole esse token no `lavalink/application.yml`, na linha `refreshToken` (tire o `#`), pra não precisar fazer o login de novo.

Pronto: entre numa call e use `/tocar`. O bot entra, toca e manda no chat o link do painel.

### 7. (Opcional) Painel para os amigos, com ngrok

Sem isto, o painel (`http://localhost:3000`) só abre no computador do bot.

1. Crie uma conta grátis em [ngrok.com](https://dashboard.ngrok.com/signup). Em **Domains**, pegue o seu domínio fixo grátis (algo como `nome-nome-nome.ngrok-free.dev`).
2. Instale o ngrok **pela Microsoft Store** (link na [página de download](https://ngrok.com/download)).
   - O `winget` instala uma versão antiga demais.
   - O `ngrok update` costuma ser barrado pelo antivírus do Windows.
3. Conecte o ngrok à sua conta. O token fica em **Your Authtoken**, no site do ngrok, e é secreto:
   ```
   ngrok config add-authtoken SEU_TOKEN
   ```
4. No `.env`: `PAINEL_URL=https://seu-dominio.ngrok-free.dev` (sem barra no final).
5. No Developer Portal, em **OAuth2 > Redirects**, adicione `https://seu-dominio.ngrok-free.dev/auth/callback` e clique em **Save Changes**.

O `npm run iniciar` liga o túnel junto, e o link que o bot manda no chat passa a funcionar pra qualquer um. Na primeira visita, o ngrok mostra uma página de aviso; é só clicar em **Visit Site**.

### 8. (Opcional, experimental) Playlists do Spotify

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
- abrir a **Retrospectiva** (no topo, ao lado do seu nome) e pôr de volta na fila qualquer música que já tocou.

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

## Problemas comuns

**"Não consegui tocar ..." ou o YouTube recusando tudo.**
Abra o `logs/lavalink.log` e procure linhas `Client [...] failed:`. O YouTube muda com frequência; o que costuma resolver:
- Atualizar o plugin do YouTube: a versão fica no `lavalink/application.yml`, veja os [releases do youtube-source](https://github.com/lavalink-devs/youtube-source/releases).
- Refazer o login do YouTube: apague o `refreshToken` e ligue de novo.

**O login do painel dá erro 400.**
O endereço de volta não está cadastrado. No Developer Portal, em **OAuth2 > Redirects**, precisa estar exatamente `<PAINEL_URL>/auth/callback`, salvo com **Save Changes**. Abra o painel pelo mesmo endereço do `PAINEL_URL` (por exemplo, `localhost` e `127.0.0.1` contam como sites diferentes).

**"O XIXICA já parece estar rodando".**
Já tem um XIXICA aberto, numa janela ou no ícone perto do relógio. Se não tiver nenhum, use o `Parar XIXICA.bat` (ou `npm run parar`) e tente de novo.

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
  web.js              o servidor do painel (Express + Socket.IO)
  auth.js             o login com Discord (OAuth2)
  sessoes.js          as sessões de login (salvas em dados/, valem 1 semana)
  deploy-commands.js  registra os comandos no Discord
painel/               o painel web (React + Vite)
scripts/
  iniciar.js          liga Lavalink, bot e túnel numa janela só
  bandeja.ps1         o ícone perto do relógio (Windows): liga o iniciar.js sem janela
  criar-atalho.ps1    cria o atalho do ícone (npm run atalho)
  xixica.ico          o ícone padrão (o atalho usa a foto do bot, quando tem)
  parar.js            desliga quando ficou rodando sem janela (Windows)
lavalink/             Lavalink.jar + application.yml (você coloca; ficam fora do git)
dados/                criada sozinha, fora do git: os logins do painel (sessoes.json; apagar = deslogar
                      todo mundo), os modos (preferencias.json), o histórico (historico.json) e o
                      registro dos comandos enviados ao Discord (comandos.json)
testes/               os testes (npm test)
docs/
  SPOTIFY.md          guia pra ligar os links do Spotify (opcional)
temas.example.json    modelo das piadas internas (copie como temas/temas.json; a pasta temas/ fica fora do git)
```

---

## Licença

[MIT](LICENSE) © Luan Mateus. Pode usar, modificar e distribuir à vontade, desde que mantenha o aviso de copyright do arquivo `LICENSE`.
