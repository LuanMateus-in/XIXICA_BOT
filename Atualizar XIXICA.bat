@echo off
rem Dois cliques aqui baixam a versao mais nova do XIXICA do GitHub.
rem O .env, os dados, os temas e o Lavalink nao sao tocados. Detalhes no scripts\atualizar.js.
title Atualizar XIXICA
cd /d "%~dp0"
node scripts\atualizar.js
pause
