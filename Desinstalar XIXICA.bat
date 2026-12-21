@echo off
rem Dois cliques aqui desinstalam o XIXICA: apaga esta pasta e os atalhos, e explica o que fica
rem fora dela (o bot no Discord, a conta Google...). Pergunta antes. Detalhes no scripts\desinstalar.js.
title Desinstalar XIXICA
cd /d "%~dp0"

rem Aberto de dentro do ZIP, sem extrair: o Windows tira so este arquivo do ZIP, e o resto
rem do XIXICA nao vem junto. Explica o que fazer, em vez de dar um erro estranho.
if not exist "scripts\iniciar.js" (
  echo.
  echo  Voce abriu o XIXICA de dentro do arquivo ZIP, sem extrair.
  echo  Se voce nunca extraiu o XIXICA, nao tem nada pra desinstalar:
  echo  e so apagar o arquivo XIXICA-portatil.zip.
  echo.
  pause
  exit /b 1
)

rem O Windows nao deixa apagar a pasta onde um programa esta rodando. Por isso roda de fora dela:
rem na versao portatil, de uma copia do Node na pasta temporaria.
set "PASTA=%~dp0"
set "NODE=node"
if exist "runtime\node\node.exe" (
  copy /y "runtime\node\node.exe" "%TEMP%\xixica-desinstalador-node.exe" >nul
  set "NODE=%TEMP%\xixica-desinstalador-node.exe"
)
cd /d "%TEMP%"
rem Tudo numa linha so, comecando pelo (goto): ele encerra este .bat antes, e o resto da linha roda
rem mesmo depois de a pasta (e este arquivo) ser apagada, sem o Windows reclamar que sumiu.
(goto) 2>nul & "%NODE%" "%PASTA%scripts\desinstalar.js" & del "%TEMP%\xixica-desinstalador-node.exe" >nul 2>nul
