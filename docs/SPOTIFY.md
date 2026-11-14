# Links do Spotify no XIXICA (opcional, experimental)

Com esta opção ligada, dá pra colar um link do Spotify (playlist, álbum ou música) no `/tocar` ou no painel, e o XIXICA coloca as músicas na fila.

**Como funciona:** o Spotify não deixa bots tocarem o áudio dele. Ele só entrega a **lista** das músicas (nome, artista, capa). Na hora de tocar, cada música é procurada e tocada **no YouTube**, como se alguém tivesse buscado pelo nome.

**É opcional:** vem desligado. Quem não fizer nada continua com o XIXICA igualzinho.

**É experimental:** a parte do XIXICA está pronta e testada (o bot percebe se o Spotify está ligado, avisa direito quando não está e quando o Spotify recusa um link), mas **ainda não foi testada com chaves de verdade**, porque isso exige Spotify Premium. Se você testar, conte pra gente se funcionou ([abrir uma issue](https://github.com/LuanMateus-in/XIXICA_BOT/issues)).

---

## Antes de começar

Você precisa de:

| | Por quê |
|---|---|
| O XIXICA já funcionando com o YouTube | este guia só acrescenta o Spotify (passos 1 a 6 do [README](../README.md)) |
| Uma conta **Spotify Premium** | desde 2026, o Spotify só libera a API pra apps cujo **dono** tem Premium. É só quem hospeda o bot: quem ouve na call não precisa de nada |
| Uns 10 minutos | |

Se o Premium da conta acabar, o Spotify para de responder (os links passam a dar erro) até a assinatura voltar. O resto do XIXICA continua funcionando.

## O que funciona e o que não funciona

| Link do Spotify | Funciona? |
|---|---|
| Playlist **pública** criada por uma pessoa (você, um amigo, qualquer um) | ✅ sim |
| Álbum | ✅ sim |
| Música avulsa | ✅ sim |
| Playlist **privada** | ❌ não: torne ela pública no Spotify (⋯ → Tornar pública) |
| Playlist feita **pelo próprio Spotify**: Top Brasil, Top 50, Daily Mix, Descobertas da Semana, Radar de Novidades, "This Is ..." | ❌ não: o Spotify não deixa apps de terceiros lerem essas |
| Perfil de artista | ❌ provavelmente não: o Spotify tirou esse acesso dos apps novos em 2026 |
| Podcast ou episódio | ❌ não |

Outros limites:
- **Até 100 músicas por vez**, igual às playlists do YouTube. Playlist maior: entram as 100 primeiras.
- **Às vezes vem outra versão** da música (ao vivo, remix, cover), porque ela é procurada no YouTube. Primeiro o XIXICA procura pelo código da gravação (ISRC), que costuma acertar a versão de estúdio; se não achar, procura pelo nome e artista.
- **Cada música é uma busca no YouTube** na hora de tocar. Não muda nada pra quem ouve, mas é por isso que é melhor não ficar importando playlists enormes o tempo todo: o YouTube não gosta de muitas buscas seguidas.

---

## Passo 1. Criar o app no Spotify

1. Abra o [painel de desenvolvedor do Spotify](https://developer.spotify.com/dashboard) e entre com a **conta Premium**. Na primeira vez, ele pede pra aceitar os termos de desenvolvedor.
2. Clique em **Create app** e preencha:
   - **App name**: qualquer um (por exemplo, `XIXICA`);
   - **App description**: qualquer uma (por exemplo, `Bot de música do meu servidor`);
   - **Redirect URIs**: `http://127.0.0.1:3000` e clique em **Add**. O campo é obrigatório, mas o XIXICA não usa;
   - em **Which API/SDKs are you planning to use?**, marque **Web API**;
   - aceite os termos e clique em **Save**.
3. Na página do app, clique em **Settings**. Lá estão:
   - o **Client ID**: pode copiar direto;
   - o **Client secret**: clique em **View client secret** pra ver e copiar.

> O **Client secret** é uma senha: quem tiver ele usa a sua conta de desenvolvedor do Spotify. Não cole no chat, não mande pra ninguém, não coloque no GitHub. Ver [Segurança](#segurança).

## Passo 2. Colocar as chaves no Lavalink

Tudo acontece no arquivo `lavalink/application.yml` (o mesmo onde está a senha do Lavalink e o login do YouTube). Abra ele num editor de texto (Bloco de Notas serve; o VS Code é melhor porque mostra os espaços).

> **Cuidado com os espaços.** Neste arquivo, a quantidade de espaços no começo de cada linha importa: é ela que diz o que fica "dentro" de quê. Use **espaços, nunca Tab**, e copie os trechos abaixo exatamente como estão.

### 2a. Confira se o plugin está na lista

Procure, perto do começo do arquivo, a parte `lavalink:` → `plugins:`. Tem que ter **estas duas linhas** (logo abaixo do plugin do YouTube):

```yaml
lavalink:
  plugins:
    - dependency: "dev.lavalink.youtube:youtube-plugin:..."   # o do YouTube, que você já tem
      snapshot: true
    - dependency: "com.github.topi314.lavasrc:lavasrc-plugin:4.8.3"
      snapshot: false
```

Se as duas linhas do `lavasrc-plugin` **não** estiverem lá (o seu `application.yml` foi criado antes desta opção existir), copie elas do `lavalink/application.example.yml` e cole logo abaixo das do YouTube, com o mesmo recuo.

### 2b. O bloco do Spotify

Procure, no **fim** do arquivo, o bloco `lavasrc:` (ele fica dentro do `plugins:` de baixo, o mesmo onde está o `youtube:`). Se ele não existir, copie do `application.example.yml`. Deixe ele assim, com as **suas** chaves:

```yaml
plugins:
  youtube:
    # ... (a configuração do YouTube, não mexa)

  lavasrc:
    providers:
      - "ytsearch:\"%ISRC%\""
      - "ytsearch:%QUERY%"
    sources:
      spotify: true                 # <- era false
    spotify:
      clientId: "cole aqui o Client ID"
      clientSecret: "cole aqui o Client secret"
      countryCode: "BR"
      playlistLoadLimit: 1
      albumLoadLimit: 2
```

O que mudou em relação ao exemplo: `spotify: false` virou `spotify: true`, e as duas chaves (entre as aspas). O resto pode ficar como está.

Salve o arquivo.

## Passo 3. Ligar e conferir

1. Feche o XIXICA (ícone da bandeja → **Desligar e fechar**, ou Ctrl+C na janela) e ligue de novo.
   - Na primeira vez depois disso, o Lavalink **baixa o plugin sozinho** (leva alguns segundos a mais).
2. Na janela do XIXICA (ou no `logs/bot.log`, ou na bandeja → Ver logs → Bot), procure:

   ```
   Lavalink conectado (principal) · links do Spotify: ligado
   ```

   Se aparecer **`desligado`**, veja [Problemas comuns](#problemas-comuns).
3. Teste: numa call, use `/tocar` com o link de uma playlist **pública criada por alguém** (uma sua, por exemplo). Pra copiar o link no Spotify: na playlist, **⋯ → Compartilhar → Copiar link da playlist**.

Se a música começar a tocar: está funcionando. 🐝

---

## Como usar

- **No Discord:** `/tocar` com o link. Playlist ou álbum: entram todas as músicas (até 100). Música avulsa: entra só ela.
- **No painel:** cole o link na busca. Com playlist ou álbum, aparece o cartão com **Adicionar todas**, igual às playlists do YouTube.

O link pode ser de qualquer jeito que o Spotify gera: `https://open.spotify.com/playlist/...`, com `?si=...` no fim, com `/intl-pt/` no meio, ou no formato `spotify:playlist:...`.

## Problemas comuns

| O que acontece | Por quê | O que fazer |
|---|---|---|
| O bot responde **"Este XIXICA não está com o Spotify ligado"** | o Lavalink está sem o Spotify | confira os passos 2a e 2b (`spotify: true`) e ligue o XIXICA de novo; o log tem que dizer `links do Spotify: ligado` |
| O log diz `links do Spotify: desligado` mesmo com `spotify: true` | o plugin não carregou, ou o `spotify: true` ficou no lugar errado | confira se as linhas do `lavasrc-plugin` estão no passo 2a; confira os espaços do bloco `lavasrc` (passo 2b); no `logs/lavalink.log` procure `Loaded 'lavasrc-plugin` e `Registering Spotify audio source manager` |
| O Lavalink não liga mais depois de mexer no arquivo (aparece `APPLICATION FAILED` no `logs/lavalink.log`) | erro de espaço ou de aspas no `application.yml` | confira o recuo de cada linha que você colou (espaços, não Tab) e se todas as aspas abrem e fecham. Na dúvida, copie o bloco de novo do `application.example.yml` |
| **Todo** link do Spotify dá **"O Spotify recusou esse link"** | as chaves estão erradas, ou o Premium do dono do app acabou | copie o Client ID e o Client secret de novo (sem espaço sobrando dentro das aspas); confira o Premium; o `logs/bot.log` mostra a dica e o motivo que o Spotify deu |
| **Uma** playlist dá **"O Spotify recusou esse link"** e outras funcionam | a playlist é privada | no Spotify, torne ela pública (⋯ → Tornar pública) |
| **"Playlists feitas pelo próprio Spotify não funcionam"** | é uma playlist editorial do Spotify (Top Brasil, Daily Mix...) | não tem como: o Spotify bloqueia. Uma saída é criar uma playlist sua com as mesmas músicas |
| Tocou uma versão diferente da música | a música é procurada no YouTube e às vezes acha outra versão | pra essa música, use o link do YouTube da versão certa |

## Como desligar

No `lavalink/application.yml`, troque `spotify: true` por `spotify: false` e ligue o XIXICA de novo. Pode deixar as chaves lá: desligado, elas não são usadas.

Pra tirar de vez: apague também as duas linhas do `lavasrc-plugin` (passo 2a) e o bloco `lavasrc` (passo 2b).

## Segurança

- O `lavalink/application.yml` **não vai pro GitHub** (está no `.gitignore`), então as chaves ficam só no seu PC. Mesmo assim, não mande esse arquivo pra ninguém: ele também tem a senha do Lavalink e o login do YouTube.
- **Se o Client secret vazar** (você colou num chat, mandou num print...): no painel do Spotify, em **Settings**, gere um novo (**Rotate client secret**) e troque no `application.yml`. O antigo para de funcionar na hora.
- O app do Spotify só **lê** playlists públicas. Ele não entra na sua conta, não vê o que você escuta e não mexe nas suas playlists.

---

## Detalhes técnicos (pra quem quer mexer)

- **Plugin:** [LavaSrc](https://github.com/topi314/LavaSrc) 4.8.3 (maio de 2026), que já usa os endereços novos da API do Spotify de 2026. Para atualizar, troque a versão na linha do `lavasrc-plugin` pela última dos [releases](https://github.com/topi314/LavaSrc/releases).
- **Onde cada música é procurada:** a lista `providers` do bloco `lavasrc`. Primeiro `ytsearch:"%ISRC%"` (o código da gravação), depois `ytsearch:%QUERY%` (nome e artista).
- **Limites de carregamento:** `playlistLoadLimit: 1` = 1 página de 100 músicas (o XIXICA põe no máximo 100 na fila de uma vez, então mais que isso só gastaria tempo); `albumLoadLimit: 2` = até 100 músicas de álbum.
- **Só chaves oficiais:** com `clientId` e `clientSecret` preenchidos, o plugin usa a API oficial. O XIXICA não usa o "token anônimo" do player web do Spotify (que contorna as regras e quebra com frequência).
- **No código do bot** (`src/musica.js`):
  - um link do Spotify é reconhecido por `open.spotify.com/...` ou `spotify:...`;
  - o bot só manda o link pro Lavalink se a fonte `spotify` estiver na lista de fontes do Lavalink (o `node.info.sourceManagers`, que o plugin preenche quando o Spotify está ligado). Senão, responde com o aviso de "não está ligado";
  - quando o Spotify recusa, o motivo vai pro `logs/bot.log`, e quem está na call recebe uma mensagem curta;
  - o log `links do Spotify: ligado/desligado` sai do `src/index.js`, quando o bot conecta no Lavalink.

## Status do teste

| O que | Testado? |
|---|---|
| Lavalink liga e baixa o plugin, com o Spotify desligado | ✅ |
| Com o Spotify desligado: o bot avisa direito, e a busca do YouTube continua funcionando | ✅ |
| Com o Spotify ligado: o bot percebe, e as mensagens de erro (chave errada, playlist do Spotify) saem certas | ✅ (com chaves falsas) |
| O plugin **não** usa o token anônimo quando as chaves estão erradas | ✅ |
| Carregar uma playlist de verdade e tocar | ⏳ falta alguém com Premium testar |
