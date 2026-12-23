# Guia de instalação, com imagens

Este guia é pra quem nunca criou um bot nem mexeu com programação. Ele segue, na ordem, cada pergunta que o instalador faz. Leva uns 15 minutos.

**Antes de começar, tenha à mão:**
- um **computador com Windows** que vai ficar ligado enquanto o bot toca (o bot "mora" nele);
- a sua conta do **Discord** e um **servidor** onde você seja dono ou administrador;
- uma **conta Google secundária** (não use a principal), porque o YouTube pede login.

> **Dois segredos aparecem no caminho: o token e o Client Secret.** Eles são como a senha do bot: quem tiver um deles controla o seu bot. Não mande pra ninguém e não poste print deles. Se vazar, é só gerar outro no mesmo lugar onde você pegou.

---

## 1. Baixar e extrair

**[Clique aqui pra baixar o XIXICA-portatil.zip](https://github.com/LuanMateus-in/XIXICA_BOT/releases/latest/download/XIXICA-portatil.zip)** (uns 90 MB). Ele vai pra sua pasta de **Downloads**.

Clique com o **botão direito** no arquivo baixado e escolha **Extrair Tudo...**:

![O menu do botão direito no XIXICA-portatil.zip, com a opção Extrair Tudo destacada](guia/01-extrair-tudo.webp)

Na janela que abre, clique em **Extrair**. Se quiser, troque a pasta em **Procurar...** (Documentos é um bom lugar).

![A janela Extrair Pastas Compactadas, com o botão Extrair destacado](guia/02-extrair.webp)

Vai abrir a pasta do XIXICA. **Use sempre essa pasta, e não o arquivo .zip**: dentro do ZIP os arquivos não funcionam (se você tentar, o próprio XIXICA avisa).

## 2. Abrir o instalador

Na pasta, dê dois cliques no **Instalar XIXICA.bat**.

Se aparecer uma tela azul dizendo **"O Windows protegeu o computador"**, não se assuste: o Windows mostra isso pra qualquer programa baixado da internet que não seja de uma empresa grande. Clique em **Mais informações** e depois em **Executar assim mesmo**. Só acontece na primeira vez.

Abre uma janela preta. É assim que o instalador conversa com você:
- quando ele pergunta algo com **(S/n)** ou **(s/N)**, digite `s` (sim) ou `n` (não) e aperte **Enter**;
- se você só apertar **Enter**, vale a letra **maiúscula**: o instalador já escolhe a resposta mais comum;
- ele abre sozinho no navegador cada página de que você vai precisar.

Primeiro ele baixa o Lavalink (o programa que toca o áudio). Espere: pode levar alguns minutos.

## 3. Criar o bot no Discord

O instalador pergunta **"Abrir o Developer Portal agora?"**. Aperte Enter, e o site de desenvolvedores do Discord abre (se pedir, entre com a sua conta do Discord).

Clique em **Novo aplicativo** (no Discord em inglês: *New Application*):

![A página Aplicativos do Developer Portal, com o botão Novo aplicativo destacado](guia/03-novo-aplicativo.webp)

Dê um nome pro bot, marque a caixinha de concordar com os termos e clique em **Criar**:

![A janela Criar um novo app: o campo Nome, a caixa dos termos e o botão Criar destacados](guia/04-criar-app.webp)

O nome é o que aparece no Discord. A foto, você pode trocar depois em **Informações gerais**.

## 4. O token do bot

No menu da esquerda, clique em **Bot**. Clique em **Redefinir token** (*Reset Token*) e confirme. Se o Discord pedir, digite a sua senha ou o código de verificação. Depois, clique em **Copiar**:

![A seção Token da página Bot, com os botões Redefinir token e Copiar destacados](guia/05-token.webp)

Volte pra janela preta e **cole** (Ctrl+V, ou clique com o botão direito). O token aparece como `****`: é de propósito, pra ninguém ver por cima do seu ombro. Aperte **Enter**.

O instalador confere na hora com o Discord. Se aparecer *"O Discord recusou esse token"*, provavelmente faltou um pedaço: volte, clique em **Redefinir token** de novo e copie outra vez.

Mais embaixo, na mesma página, tem várias chaves (as "intenções"). **Não precisa mexer em nenhuma**:

![As opções da página Bot: Bot público ligado, e o código OAuth2 e as três intenções desligados](guia/06-opcoes-do-bot.webp)

## 5. O Client Secret (o login do painel)

O instalador pergunta **"Abrir a página do OAuth2 do seu bot?"**. Aperte Enter.

Clique em **Redefinir segredo** (*Reset Secret*), confirme e copie o código que aparece. Cole na janela preta e aperte Enter (também aparece como `****`).

![A página OAuth2: o botão Redefinir segredo e o campo de Redirecionamentos destacados](guia/07-oauth2.webp)

Deixe essa página aberta: você volta nela daqui a pouco, pra parte 2 da imagem.

## 6. "Ligar o painel pros amigos agora?"

O painel é o site onde todo mundo da call controla a fila. Essa pergunta é sobre os amigos abrirem o painel **de outras casas**.

**Na dúvida, aperte Enter (não).** O bot funciona igualzinho; só o painel fica abrindo apenas neste computador. Dá pra ligar depois, rodando o instalador de novo.

Se responder `s`, ele instala o ngrok (pela Microsoft Store) e pede duas coisas da sua conta grátis no [ngrok](https://dashboard.ngrok.com/signup): o *authtoken* (outro segredo) e o seu domínio grátis. Ele abre as páginas certas.

## 7. O endereço de volta do login

O instalador mostra um endereço (algo como `http://localhost:3000/auth/callback`) e **já deixa ele copiado**.

Na página do OAuth2, em **Redirecionamentos** (*Redirects*):
1. clique no botão de adicionar um redirecionamento (*Add Redirect*), se não tiver um campo vazio;
2. cole o endereço no campo (Ctrl+V);
3. vai aparecer um aviso no rodapé da página: clique em **Salvar alterações** (*Save Changes*).

**Não esqueça de salvar**: é o passo que mais passa batido, e sem ele o login do painel dá erro.

Volte pra janela preta e aperte Enter.

## 8. Convidar o bot pro seu servidor

O instalador abre o convite do bot. Escolha o seu servidor, clique em **Continuar** e depois em **Autorizar**:

![A tela de convite do Discord: a lista de servidores e o botão de continuar destacados](guia/08-convite.webp)

Na janela preta, aperte Enter em **"Já convidou?"**.

Se o seu servidor não aparece na lista, é porque você não tem a permissão **Gerenciar servidor** nele. Nesse caso, responda `n`: o instalador mostra o link do convite, pra você mandar pro dono do servidor.

## 9. O atalho e a primeira vez ligando

Aperte Enter pra criar o atalho **XIXICA** na Área de Trabalho e no Menu Iniciar.

Por último, em **"Ligar o XIXICA agora?"**, aperte Enter. A janela preta já pode ser fechada: o XIXICA liga sem janela, e o ícone dele aparece perto do relógio (se não aparecer, olhe na setinha **^**).

Na primeira vez, o YouTube pede um login. Em alguns segundos:
- o navegador abre sozinho na página do Google, com o código **já copiado**;
- cole o código na página (Ctrl+V) e entre com a sua **conta Google secundária**.

Aparece a notificação **"Login do YouTube feito"**: pronto, das próximas vezes ele não pede mais.

Perdeu a página ou fechou o navegador sem querer? Clique no ícone do XIXICA e escolha **Fazer o login do YouTube**: ele abre a página de novo, com o código copiado de novo.

## 10. Tocar a primeira música

No Discord, **entre numa call** (um canal de voz) no seu servidor. Em qualquer canal de texto, digite `/tocar`, escreva o nome da música (ou cole um link do YouTube) e aperte **Enter**:

![A caixa de mensagem do Discord com o comando /tocar e a busca purple rain](guia/09-tocar.webp)

O bot entra na call, toca, e manda no chat o link do painel.

> Se o `/tocar` ainda não aparecer quando você digitar, espere uns minutos (na primeira vez, o Discord demora um pouco pra mostrar os comandos) ou feche e abra o Discord.

---

## No dia a dia

- **Pra ligar:** use o atalho **XIXICA**. Ele liga sem janela, e um ícone aparece perto do relógio (se não aparecer, olhe na setinha **^**).
- **Pra desligar, abrir o painel ou ver se está tudo certo:** clique nesse ícone.
- **Pra atualizar:** dois cliques no **Atualizar XIXICA.bat** (ou **Atualizar o XIXICA**, no ícone). As suas configurações ficam.
- **Pra desinstalar:** dois cliques no **Desinstalar XIXICA.bat**. Antes de apagar, ele mostra o que vai e o que não vai ser apagado (o bot no Discord, por exemplo, continua lá), e pergunta. No fim, explica como tirar o resto, se você quiser. Se ele guardar uma cópia das configurações e você instalar de novo depois, o instalador acha a cópia sozinho: volta o mesmo bot, sem refazer nada.

O bot só funciona enquanto o computador estiver ligado com o XIXICA aberto.

## Deu errado?

1. Clique no ícone perto do relógio e escolha **Conferir instalação**. Ele testa tudo e diz, em português, o que está errado e como consertar.
2. Não resolveu? No mesmo ícone, escolha **Gerar pacote pra suporte**. Ele cria um arquivo na Área de Trabalho com o que alguém precisa pra descobrir o problema, **sem** o token, as senhas e o login do YouTube. Mande esse arquivo pra quem vai te ajudar (no Discord, por exemplo).
3. Veja os [problemas comuns](../README.md#problemas-comuns) no README.
4. Pode rodar o **Instalar XIXICA.bat** de novo a qualquer hora: o que já estiver certo fica (é só apertar Enter), e ele refaz só o que faltar.
