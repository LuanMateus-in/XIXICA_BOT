@echo off
rem Emergencia: desliga o XIXICA quando ele ficou rodando sem janela.
rem O jeito normal e fechar a janela do XIXICA (assim o bot avisa no chat e sai das calls).
title Parar XIXICA
cd /d "%~dp0"
node scripts\parar.js
pause
