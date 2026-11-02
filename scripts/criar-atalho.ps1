# Cria o atalho "XIXICA" na Área de Trabalho e no Menu Iniciar (Windows).
# O atalho abre o ícone da bandeja (scripts/bandeja.ps1), sem janela preta.
# Rode uma vez com: npm run atalho
# Se mudar a pasta do projeto de lugar, rode de novo (o atalho guarda o caminho).

$raiz = Split-Path -Parent $PSScriptRoot
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$shell = New-Object -ComObject WScript.Shell

foreach ($pasta in [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs')) {
  $caminho = Join-Path $pasta 'XIXICA.lnk'
  $atalho = $shell.CreateShortcut($caminho)
  $atalho.TargetPath = $powershell
  $atalho.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$raiz\scripts\bandeja.ps1`""
  $atalho.WorkingDirectory = $raiz
  $atalho.IconLocation = "$raiz\scripts\xixica.ico,0"
  $atalho.WindowStyle = 7 # minimizado: a janela do PowerShell nem chega a piscar na tela
  $atalho.Description = 'Liga o XIXICA (ícone perto do relógio)'
  $atalho.Save()
  Write-Host "Atalho criado: $caminho"
}
Write-Host 'Pronto! Abra o XIXICA pelo atalho: o ícone aparece perto do relógio.'
