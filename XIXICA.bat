@echo off
rem Dois cliques aqui (ou no atalho da Área de Trabalho) ligam o XIXICA inteiro.
rem Pra desligar: feche esta janela ou aperte Ctrl+C.
title XIXICA
cd /d "%~dp0"
node scripts\iniciar.js
rem se algo der errado logo no começo, a janela fica aberta pra dar pra ler o erro
if errorlevel 1 pause
