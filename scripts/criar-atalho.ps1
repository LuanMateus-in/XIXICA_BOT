# Cria o atalho "XIXICA" na Área de Trabalho e no Menu Iniciar (Windows).
# O atalho abre o ícone da bandeja (scripts/bandeja.ps1), sem janela preta.
# O ícone é a foto de perfil do bot no Discord, recortada em círculo (a mesma do painel).
# Sem foto (ou sem internet), usa o ícone padrão: scripts/xixica.ico.
# Rode uma vez com: npm run atalho
# Rode de novo se mudar a pasta do projeto de lugar ou trocar a foto do bot.

$raiz = Split-Path -Parent $PSScriptRoot
Add-Type -AssemblyName System.Drawing

# ---------- o ícone: a foto do bot ----------
$iconePadrao = "$raiz\scripts\xixica.ico"
# A foto vira scripts\xixica-avatar-<código da foto>.ico (fora do git). O nome muda junto com
# a foto porque, com o mesmo nome, o Windows continuaria mostrando a antiga (ele guarda em
# cache os ícones dos atalhos).
function ApagarFotosVelhas { Remove-Item "$raiz\scripts\xixica-avatar*.ico" -ErrorAction SilentlyContinue }

# a foto recortada em círculo, no tamanho pedido
function Recortar([System.Drawing.Image]$foto, [int]$t) {
  $bmp = New-Object System.Drawing.Bitmap $t, $t, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  $reduzida = New-Object System.Drawing.Bitmap $foto, $t, $t
  $pincel = New-Object System.Drawing.TextureBrush $reduzida
  $g.FillEllipse($pincel, 0, 0, $t, $t)
  $pincel.Dispose(); $reduzida.Dispose(); $g.Dispose()
  return $bmp
}

# .ico com vários tamanhos: os pequenos em BMP de 32 bits (o que o Windows lê em todo lugar)
# e o de 256 em PNG
function SalvarIco([System.Drawing.Image]$foto, [string]$destino) {
  $tamanhos = 16, 20, 24, 32, 40, 48, 64, 256
  $imagens = foreach ($t in $tamanhos) {
    $bmp = Recortar $foto $t
    $ms = New-Object System.IO.MemoryStream
    if ($t -eq 256) {
      $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    } else {
      $w = New-Object System.IO.BinaryWriter $ms
      $w.Write([int]40); $w.Write([int]$t); $w.Write([int]($t * 2)); $w.Write([int16]1); $w.Write([int16]32)
      $w.Write([int]0); $w.Write([int]0); $w.Write([int]0); $w.Write([int]0); $w.Write([int]0); $w.Write([int]0)
      for ($y = $t - 1; $y -ge 0; $y--) {
        for ($x = 0; $x -lt $t; $x++) {
          $p = $bmp.GetPixel($x, $y)
          $w.Write([byte]$p.B); $w.Write([byte]$p.G); $w.Write([byte]$p.R); $w.Write([byte]$p.A)
        }
      }
      $w.Write((New-Object byte[] ([int]([math]::Ceiling($t / 32.0) * 4) * $t))) # máscara (vazia)
      $w.Flush()
    }
    $bmp.Dispose()
    , $ms.ToArray()
  }
  $arquivo = [System.IO.File]::Create($destino)
  $w = New-Object System.IO.BinaryWriter $arquivo
  $w.Write([int16]0); $w.Write([int16]1); $w.Write([int16]$tamanhos.Count)
  $posicao = 6 + 16 * $tamanhos.Count
  for ($i = 0; $i -lt $tamanhos.Count; $i++) {
    $t = $tamanhos[$i] % 256 # no .ico, 256 se escreve 0
    $w.Write([byte]$t); $w.Write([byte]$t); $w.Write([byte]0); $w.Write([byte]0)
    $w.Write([int16]1); $w.Write([int16]32); $w.Write([int]$imagens[$i].Length); $w.Write([int]$posicao)
    $posicao += $imagens[$i].Length
  }
  foreach ($imagem in $imagens) { $w.Write($imagem) }
  $w.Close()
}

$icone = $iconePadrao
try {
  # o token do bot vem do .env (só pra perguntar ao Discord qual é a foto)
  $token = (Get-Content "$raiz\.env" -ErrorAction Stop | Where-Object { $_ -match '^\s*DISCORD_TOKEN\s*=' }) -replace '^\s*DISCORD_TOKEN\s*=\s*', '' -replace '^["'']|["'']$', ''
  if (-not $token) { throw 'sem DISCORD_TOKEN no .env' }
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $bot = Invoke-RestMethod 'https://discord.com/api/v10/users/@me' -Headers @{ Authorization = "Bot $token" }
  if (-not $bot.avatar) { throw 'o bot não tem foto de perfil' }
  $bytes = (Invoke-WebRequest "https://cdn.discordapp.com/avatars/$($bot.id)/$($bot.avatar).png?size=256" -UseBasicParsing).Content
  $foto = [System.Drawing.Image]::FromStream((New-Object System.IO.MemoryStream (, $bytes)))
  ApagarFotosVelhas
  $iconeDoBot = "$raiz\scripts\xixica-avatar-$($bot.avatar.Substring(0, 8)).ico"
  SalvarIco $foto $iconeDoBot
  $foto.Dispose()
  $icone = $iconeDoBot
  Write-Host "Ícone: a foto do bot ($($bot.username))."
} catch {
  Write-Host "Não peguei a foto do bot ($($_.Exception.Message)): usando o ícone padrão."
  ApagarFotosVelhas # senão a bandeja usaria uma foto velha
}

# ---------- os atalhos ----------
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$shell = New-Object -ComObject WScript.Shell
foreach ($pasta in [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs')) {
  $caminho = Join-Path $pasta 'XIXICA.lnk'
  $atalho = $shell.CreateShortcut($caminho)
  $atalho.TargetPath = $powershell
  $atalho.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$raiz\scripts\bandeja.ps1`""
  $atalho.WorkingDirectory = $raiz
  $atalho.IconLocation = "$icone,0"
  $atalho.WindowStyle = 7 # minimizado: a janela do PowerShell nem chega a piscar na tela
  $atalho.Description = 'Liga o XIXICA (ícone perto do relógio)'
  $atalho.Save()
  Write-Host "Atalho criado: $caminho"
}
Write-Host 'Pronto! Abra o XIXICA pelo atalho: o ícone aparece perto do relógio.'
