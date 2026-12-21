@echo off
rem Dois cliques aqui baixam a versao mais nova do XIXICA do GitHub.
rem O .env, os dados, os temas e o Lavalink nao sao tocados. Detalhes no scripts\atualizar.js.
title Atualizar XIXICA
cd /d "%~dp0"

rem Aberto de dentro do ZIP, sem extrair: o Windows tira so este arquivo do ZIP, e o resto
rem do XIXICA nao vem junto. Explica o que fazer, em vez de dar um erro estranho.
if not exist "scripts\iniciar.js" (
  echo.
  echo  Voce abriu o XIXICA de dentro do arquivo ZIP, sem extrair.
  echo  Ele so funciona depois de extraido:
  echo.
  echo  1. Feche esta janela.
  echo  2. Clique com o botao DIREITO no arquivo XIXICA-portatil.zip
  echo     e escolha "Extrair tudo..." e depois "Extrair".
  echo  3. Na pasta que aparecer, de dois cliques no "Instalar XIXICA.bat".
  echo.
  pause
  exit /b 1
)

rem versao portatil (o ZIP da pagina de Releases): o Node da pasta runtime\ tambem e trocado na
rem atualizacao, e o Windows nao deixa trocar um programa aberto. Por isso roda uma copia dele,
rem de fora da pasta.
if exist "runtime\node\node.exe" (
  copy /y "runtime\node\node.exe" "%TEMP%\xixica-atualizador-node.exe" >nul
  "%TEMP%\xixica-atualizador-node.exe" scripts\atualizar.js
  del "%TEMP%\xixica-atualizador-node.exe" >nul 2>nul
  pause
  exit /b
)

node scripts\atualizar.js
pause
