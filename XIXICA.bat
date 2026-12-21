@echo off
rem Dois cliques aqui (ou no atalho da Área de Trabalho) ligam o XIXICA inteiro.
rem Pra desligar: feche esta janela ou aperte Ctrl+C.
title XIXICA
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
rem versão portátil (o ZIP da página de Releases): o Node vem na pasta runtime\
set "NODE=node"
if exist "runtime\node\node.exe" set "NODE=%~dp0runtime\node\node.exe"
"%NODE%" scripts\iniciar.js
rem se algo der errado logo no começo, a janela fica aberta pra dar pra ler o erro
if errorlevel 1 pause
