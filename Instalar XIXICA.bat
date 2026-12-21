@echo off
rem Dois cliques aqui instalam e configuram o XIXICA (pode rodar de novo quando quiser).
rem O que ele faz esta no scripts\instalar.js. Aqui so garante o Node.js, que roda o resto.
title Instalar XIXICA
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

rem versao portatil (o ZIP da pagina de Releases): o Node ja vem na pasta runtime\
if exist "runtime\node\node.exe" (
  "%~dp0runtime\node\node.exe" scripts\instalar.js
  pause
  exit /b
)

where node >nul 2>nul
if not errorlevel 1 goto instalar

echo O Node.js nao esta instalado. Ele e o programa que roda o XIXICA.
echo Vou instalar pelo winget (o instalador de programas do Windows)...
echo.
winget install --id OpenJS.NodeJS.LTS --exact --accept-source-agreements --accept-package-agreements
rem o Windows so atualiza o PATH nas proximas janelas: nesta, usa o caminho de onde ele instala
set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if not errorlevel 1 goto instalar
echo.
echo Nao consegui instalar o Node.js sozinho. Baixe a versao LTS em https://nodejs.org,
echo instale, e de dois cliques neste arquivo de novo.
pause
exit /b 1

:instalar
node scripts\instalar.js
pause
