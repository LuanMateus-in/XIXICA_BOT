# Ícone do XIXICA na bandeja do Windows (perto do relógio).
# Liga o XIXICA sem janela e controla tudo pelo menu do ícone (clique nele):
# Abrir painel, Ligar, Desligar, Ver logs, Conferir instalação, Gerar pacote pra suporte,
# Atualizar e Fechar. Enquanto falta o login do YouTube, aparece também "Fazer o login do YouTube".
#   - ícone colorido com um favinho verde no canto: ligado;
#   (o ícone é a foto do bot no Discord, gerada pelo npm run atalho; sem ela, scripts/xixica.ico)
#   - favinho amarelo: ligando ou desligando;
#   - ícone cinza: desligado.
# Avisos importantes (pronto, erros, login do YouTube) aparecem como notificação.
# Por baixo é o mesmo scripts/iniciar.js do XIXICA.bat, rodando com --bandeja.
# O atalho na Área de Trabalho e no Menu Iniciar é criado com: npm run atalho

$raiz = Split-Path -Parent $PSScriptRoot
Add-Type -AssemblyName System.Windows.Forms

# só um ícone por vez (dois XIXICAs brigariam pelas mesmas portas)
$criado = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\XIXICA-bandeja', [ref]$criado)
if (-not $criado) {
  [System.Windows.Forms.MessageBox]::Show(
    "O XIXICA já está aberto: procure o ícone do XIXICA perto do relógio (às vezes ele fica escondido na setinha ^).",
    'XIXICA', 'OK', 'Information') | Out-Null
  exit
}

try {
  Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;

public class XixicaBandeja : ApplicationContext
{
    enum Estado { Desligado, Ligando, Ligado, Desligando }

    static readonly Regex Cores = new Regex(@"\x1b\[[0-9;]*m");

    readonly string raiz;
    // o Node que roda o XIXICA: o da pasta runtime\ (versão portátil) ou o instalado no PC
    readonly string node;
    readonly NotifyIcon icone;
    readonly Icon iconeDesligado, iconeLigando, iconeLigado;
    readonly ToolStripMenuItem itemEstado, itemYoutube, itemPainel, itemLigar, itemDesligar, itemFechar;
    readonly Timer relogio;
    // as linhas do iniciar.js chegam em outra thread; a fila leva elas pra thread do ícone
    readonly ConcurrentQueue<string> linhas = new ConcurrentQueue<string>();
    readonly List<string> avisosPendentes = new List<string>();
    readonly List<string> errosAoLigar = new List<string>();

    Process processo;          // o node scripts/iniciar.js --bandeja
    Estado estado = Estado.Desligado;
    string painelUrl;
    // o login do YouTube que falta fazer (o iniciar.js manda a página e o código): null = nenhum
    string codigoYoutube, enderecoYoutube;
    bool desligarPedido, fecharDepois;
    // o que acontece ao clicar na notificação aberta (null: nada)
    Action aoClicar;
    DateTime ultimoBalao = DateTime.MinValue;
    DateTime prazoParaForcar = DateTime.MaxValue;

    public XixicaBandeja(string raiz)
    {
        this.raiz = raiz;
        string nodeDaPasta = Path.Combine(raiz, @"runtime\node\node.exe");
        node = File.Exists(nodeDaPasta) ? nodeDaPasta : "node";
        // a foto do bot (gerada pelo npm run atalho) ou, sem ela, o ícone padrão
        string[] fotos = Directory.GetFiles(Path.Combine(raiz, "scripts"), "xixica-avatar*.ico");
        string arquivoIcone = fotos.Length > 0 ? fotos[0] : Path.Combine(raiz, @"scripts\xixica.ico");
        using (Icon original = new Icon(arquivoIcone, SystemInformation.SmallIconSize))
        {
            iconeLigado = Variante(original, false, Color.FromArgb(34, 197, 94));
            iconeLigando = Variante(original, false, Color.FromArgb(245, 158, 11));
            iconeDesligado = Variante(original, true, Color.Empty);
        }

        itemEstado = new ToolStripMenuItem("XIXICA");
        itemEstado.Enabled = false;
        itemYoutube = new ToolStripMenuItem("Fazer o login do YouTube", null, delegate { FazerLoginDoYoutube(); });
        itemYoutube.Font = new Font(itemYoutube.Font, FontStyle.Bold);
        itemPainel =new ToolStripMenuItem("Abrir painel", null, delegate { Abrir(painelUrl ?? "http://localhost:3000"); });
        itemPainel.Font = new Font(itemPainel.Font, FontStyle.Bold);
        itemLigar = new ToolStripMenuItem("Ligar", null, delegate { Ligar(); });
        itemDesligar = new ToolStripMenuItem("Desligar", null, delegate { Desligar(false); });
        ToolStripMenuItem itemLogs = new ToolStripMenuItem("Ver logs");
        itemLogs.DropDownItems.Add("Resumo", null, delegate { AbrirLog("xixica.log"); });
        itemLogs.DropDownItems.Add("Bot", null, delegate { AbrirLog("bot.log"); });
        itemLogs.DropDownItems.Add("Lavalink", null, delegate { AbrirLog("lavalink.log"); });
        itemLogs.DropDownItems.Add("ngrok", null, delegate { AbrirLog("ngrok.log"); });
        itemLogs.DropDownItems.Add(new ToolStripSeparator());
        itemLogs.DropDownItems.Add("Abrir a pasta", null, delegate { Abrir(Path.Combine(raiz, "logs")); });
        // abrem numa janela, porque mostram um relatório (e o atualizar faz perguntas)
        ToolStripMenuItem itemConferir = new ToolStripMenuItem("Conferir instalação", null, delegate {
            Janela("/c title Conferir o XIXICA & \"" + node + "\" scripts\\diagnostico.js & pause");
        });
        // um ZIP na Área de Trabalho, sem os segredos, pra mandar pra quem vai ajudar
        ToolStripMenuItem itemSuporte = new ToolStripMenuItem("Gerar pacote pra suporte", null, delegate {
            Janela("/c title Pacote pra suporte & \"" + node + "\" scripts\\suporte.js & pause");
        });
        // atualizar precisa do XIXICA desligado: desliga com educação e fecha o ícone; o
        // atualizador espera ele terminar e, no fim, oferece ligar de novo
        ToolStripMenuItem itemAtualizar = new ToolStripMenuItem("Atualizar o XIXICA", null, delegate {
            Janela("/c \"\"" + Path.Combine(raiz, "Atualizar XIXICA.bat") + "\"\"");
            Desligar(true);
        });
        itemFechar = new ToolStripMenuItem("Fechar", null, delegate { Desligar(true); });

        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.AddRange(new ToolStripItem[] {
            itemEstado, new ToolStripSeparator(),
            itemYoutube, itemPainel, itemLigar, itemDesligar, new ToolStripSeparator(),
            itemLogs, itemConferir, itemSuporte, itemAtualizar, new ToolStripSeparator(),
            itemFechar });

        icone = new NotifyIcon();
        icone.ContextMenuStrip = menu;
        // clique esquerdo também abre o menu (o Windows, por padrão, só abre no direito)
        icone.MouseUp += delegate (object s, MouseEventArgs e) {
            if (e.Button != MouseButtons.Left) return;
            MethodInfo mostrar = typeof(NotifyIcon).GetMethod("ShowContextMenu", BindingFlags.Instance | BindingFlags.NonPublic);
            if (mostrar != null) mostrar.Invoke(icone, null);
        };
        icone.BalloonTipClicked += delegate { if (aoClicar != null) aoClicar(); };
        icone.Visible = true;

        relogio = new Timer();
        relogio.Interval = 250;
        relogio.Tick += delegate { Conferir(); };
        relogio.Start();

        // o Windows desligando/saindo da conta: desliga o bot com educação antes
        SystemEvents.SessionEnding += delegate { DesligarJa(); };

        Atualizar();
        Ligar();
    }

    // ---------- ligar e desligar ----------
    void Ligar()
    {
        if (processo != null) return;
        desligarPedido = false;
        errosAoLigar.Clear();
        painelUrl = null;
        ProcessStartInfo info = new ProcessStartInfo(node, @"scripts\iniciar.js --bandeja");
        info.WorkingDirectory = raiz;
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        info.RedirectStandardInput = true;
        info.RedirectStandardOutput = true;
        info.RedirectStandardError = true;
        info.StandardOutputEncoding = Encoding.UTF8;
        info.StandardErrorEncoding = Encoding.UTF8;
        try
        {
            processo = Process.Start(info);
        }
        catch (Exception erro)
        {
            aoClicar = null;
            Balao("Não consegui ligar o XIXICA", "O Node.js está instalado? (" + erro.Message + ")", ToolTipIcon.Error);
            return;
        }
        processo.OutputDataReceived += Recebeu;
        processo.ErrorDataReceived += Recebeu;
        processo.BeginOutputReadLine();
        processo.BeginErrorReadLine();
        estado = Estado.Ligando;
        Atualizar();
    }

    void Recebeu(object s, DataReceivedEventArgs e)
    {
        if (e.Data != null) linhas.Enqueue(e.Data);
    }

    // pede pro iniciar.js desligar (ele desliga o bot com educação e depois o resto)
    void Desligar(bool fechar)
    {
        fecharDepois = fecharDepois || fechar;
        if (processo == null)
        {
            if (fecharDepois) ExitThread();
            return;
        }
        if (estado == Estado.Desligando) return;
        desligarPedido = true;
        estado = Estado.Desligando;
        prazoParaForcar = DateTime.Now.AddSeconds(15);
        Atualizar();
        try { processo.StandardInput.WriteLine("desligar"); } catch (Exception) { }
    }

    // o Windows vai desligar: não dá pra esperar o relógio, espera aqui mesmo
    void DesligarJa()
    {
        if (processo == null) return;
        try
        {
            processo.StandardInput.WriteLine("desligar");
            processo.WaitForExit(8000);
        }
        catch (Exception) { }
    }

    // não desligou em 15s: derruba o node e tudo o que ele ligou
    void Forcar()
    {
        prazoParaForcar = DateTime.MaxValue;
        try
        {
            ProcessStartInfo info = new ProcessStartInfo("taskkill", "/PID " + processo.Id + " /T /F");
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            Process.Start(info);
        }
        catch (Exception) { }
    }

    // ---------- o que o iniciar.js escreve ----------
    void Conferir()
    {
        LerLinhas();
        if (processo != null && processo.HasExited)
        {
            processo.WaitForExit(); // espera as últimas linhas chegarem
            LerLinhas();
            Terminou();
        }
        else if (DateTime.Now > prazoParaForcar)
        {
            Forcar();
        }
        // vários avisos juntos viram uma notificação só (e no máximo uma a cada 10s)
        if (avisosPendentes.Count > 0 && (DateTime.Now - ultimoBalao).TotalSeconds > 10)
        {
            aoClicar = AbrirResumo;
            Balao("Aviso do XIXICA", Juntar(avisosPendentes), ToolTipIcon.Warning);
            avisosPendentes.Clear();
        }
    }

    void LerLinhas()
    {
        string linha;
        while (linhas.TryDequeue(out linha))
        {
            linha = Cores.Replace(linha, "");
            if (linha.StartsWith("[xixica] Tudo ligado!"))
            {
                Match url = Regex.Match(linha, @"Painel: (\S+)");
                if (url.Success) painelUrl = url.Groups[1].Value;
                estado = Estado.Ligado;
                Atualizar();
                if (codigoYoutube != null)
                {
                    // esta notificação apagaria a do login, que chegou antes: lembra dele aqui
                    aoClicar = FazerLoginDoYoutube;
                    Balao("XIXICA ligado, mas falta o login do YouTube",
                        "Clique aqui: abro a página do Google com o código " + codigoYoutube +
                        " já copiado. É só colar (Ctrl+V) e entrar com a conta Google secundária.", ToolTipIcon.Warning);
                }
                else
                {
                    aoClicar = null;
                    Balao("XIXICA ligado", "Entre numa call no Discord e use /tocar. Painel: " + painelUrl, ToolTipIcon.Info);
                }
            }
            else if (linha.StartsWith("[erro]"))
            {
                string texto = linha.Substring(6).Trim();
                if (estado == Estado.Ligando) errosAoLigar.Add(texto);
                avisosPendentes.Add(texto);
            }
            else if (linha.StartsWith("[youtube]"))
            {
                // primeira vez: o YouTube pede um login. O iniciar.js já abriu a página no
                // navegador e copiou o código. Aqui: a notificação (clicar nela abre de novo, com o
                // código copiado de novo) e o item "Fazer o login do YouTube" no menu, pra quem perdeu.
                Match endereco = Regex.Match(linha, @"https?://\S+");
                if (endereco.Success) enderecoYoutube = endereco.Value;
                Match codigo = Regex.Match(linha, @"digo: (\S+)");
                if (codigo.Success)
                {
                    codigoYoutube = codigo.Groups[1].Value;
                    itemYoutube.Text = "Fazer o login do YouTube (código " + codigoYoutube + ")";
                    Atualizar();
                    aoClicar = FazerLoginDoYoutube;
                    Balao("Falta um passo: o login do YouTube",
                        "Abri a página do Google no navegador, com o código " + codigoYoutube +
                        " já copiado: cole (Ctrl+V) e entre com a conta Google secundária. Perdeu a página? Clique aqui.",
                        ToolTipIcon.Warning);
                }
            }
            else if (linha.Contains("Login do YouTube feito"))
            {
                codigoYoutube = null;
                Atualizar();
                aoClicar = null;
                Balao("Login do YouTube feito", "O XIXICA já pode tocar. Não vai precisar fazer isso de novo.", ToolTipIcon.Info);
            }
            else if (linha.StartsWith("[novidade]"))
            {
                // tem versão nova no GitHub
                aoClicar = null;
                Balao("Tem uma versão nova do XIXICA", linha.Substring(10).Trim(), ToolTipIcon.Info);
            }
        }
    }

    void Terminou()
    {
        Estado anterior = estado;
        processo.Dispose();
        processo = null;
        estado = Estado.Desligado;
        prazoParaForcar = DateTime.MaxValue;
        avisosPendentes.Clear();
        codigoYoutube = null; // o código vale só pra esta vez: ligando de novo, vem outro
        if (fecharDepois)
        {
            ExitThread();
            return;
        }
        Atualizar();
        if (desligarPedido)
        {
            aoClicar = null;
            Balao("XIXICA desligado", "Pra ligar de novo: clique no ícone > Ligar.", ToolTipIcon.Info);
            return;
        }
        // parou sem ninguém pedir: na hora de ligar (ex.: falta algo no .env) ou depois
        aoClicar = AbrirResumo;
        string detalhe = errosAoLigar.Count > 0 ? Juntar(errosAoLigar) : "Clique aqui pra ver o log.";
        Balao(anterior == Estado.Ligando ? "O XIXICA não ligou" : "O XIXICA parou", detalhe, ToolTipIcon.Error);
    }

    // ---------- aparência ----------
    void Atualizar()
    {
        string[] nomes = { "desligado", "ligando...", "ligado", "desligando..." };
        string nome = nomes[(int)estado];
        itemEstado.Text = "XIXICA: " + nome;
        icone.Text = "XIXICA (" + nome + ")";
        icone.Icon = estado == Estado.Ligado ? iconeLigado : estado == Estado.Desligado ? iconeDesligado : iconeLigando;
        itemPainel.Enabled = estado == Estado.Ligado;
        itemYoutube.Visible = codigoYoutube != null && estado != Estado.Desligado;
        itemLigar.Visible = estado == Estado.Desligado;
        itemDesligar.Visible = estado == Estado.Ligando || estado == Estado.Ligado;
        itemFechar.Text = estado == Estado.Desligado ? "Fechar" : "Desligar e fechar";
    }

    // o ícone em cinza (desligado) ou com um favinho de cor no canto (ligado / ligando)
    static Icon Variante(Icon original, bool cinza, Color bolinha)
    {
        int t = original.Width;
        Bitmap bmp = new Bitmap(t, t, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(bmp))
        using (Bitmap imagem = original.ToBitmap())
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            if (cinza)
            {
                ColorMatrix matriz = new ColorMatrix(new float[][] {
                    new float[] { 0.3f, 0.3f, 0.3f, 0, 0 },
                    new float[] { 0.59f, 0.59f, 0.59f, 0, 0 },
                    new float[] { 0.11f, 0.11f, 0.11f, 0, 0 },
                    new float[] { 0, 0, 0, 1, 0 },
                    new float[] { 0, 0, 0, 0, 1 } });
                using (ImageAttributes atributos = new ImageAttributes())
                {
                    atributos.SetColorMatrix(matriz);
                    g.DrawImage(imagem, new Rectangle(0, 0, t, t), 0, 0, t, t, GraphicsUnit.Pixel, atributos);
                }
            }
            else
            {
                g.DrawImage(imagem, 0, 0, t, t);
            }
            if (!bolinha.IsEmpty)
            {
                // um hexágono em pé (um favo de mel), como os do painel
                float raio = t * 0.28f;
                float cx = t - raio - 0.5f, cy = t - raio - 0.5f;
                PointF[] favo = new PointF[6];
                for (int i = 0; i < 6; i++)
                {
                    double angulo = Math.PI / 180 * (60 * i - 90);
                    favo[i] = new PointF(cx + raio * (float)Math.Cos(angulo), cy + raio * (float)Math.Sin(angulo));
                }
                using (SolidBrush pincel = new SolidBrush(bolinha)) g.FillPolygon(pincel, favo);
                using (Pen borda = new Pen(Color.White, Math.Max(1f, t / 16f))) g.DrawPolygon(borda, favo);
            }
        }
        return Icon.FromHandle(bmp.GetHicon());
    }

    // ---------- utilidades ----------
    void Balao(string titulo, string texto, ToolTipIcon tipo)
    {
        if (string.IsNullOrEmpty(texto)) texto = " ";
        if (texto.Length > 250) texto = texto.Substring(0, 247) + "...";
        icone.ShowBalloonTip(5000, titulo, texto, tipo);
        ultimoBalao = DateTime.Now;
    }

    static string Juntar(List<string> textos)
    {
        int quantos = Math.Min(3, textos.Count);
        string texto = string.Join("\n", textos.GetRange(0, quantos).ToArray());
        if (textos.Count > quantos) texto += "\n(mais no log)";
        return texto;
    }

    // o login do YouTube, de novo: copia o código e abre a página do Google (quem perdeu a
    // página, fechou o navegador ou copiou outra coisa por cima)
    void FazerLoginDoYoutube()
    {
        if (codigoYoutube == null) return;
        try { Clipboard.SetText(codigoYoutube); } catch (Exception) { }
        Abrir(enderecoYoutube ?? "https://www.google.com/device");
    }

    void AbrirResumo()
    {
        AbrirLog("xixica.log");
    }

    void Abrir(string alvo)
    {
        try
        {
            ProcessStartInfo info = new ProcessStartInfo(alvo);
            info.UseShellExecute = true;
            Process.Start(info);
        }
        catch (Exception) { }
    }

    // abre uma janela do cmd na pasta do projeto, rodando o comando (argumentos do cmd.exe)
    void Janela(string argumentos)
    {
        try
        {
            ProcessStartInfo info = new ProcessStartInfo("cmd.exe", argumentos);
            info.WorkingDirectory = raiz;
            info.UseShellExecute = true;
            Process.Start(info);
        }
        catch (Exception) { }
    }

    void AbrirLog(string nome)
    {
        string caminho = Path.Combine(raiz, "logs", nome);
        if (!File.Exists(caminho))
        {
            aoClicar = null;
            Balao("Esse log ainda não existe", "Ele aparece depois que o XIXICA ligar.", ToolTipIcon.Info);
            return;
        }
        try { Process.Start("notepad.exe", "\"" + caminho + "\""); } catch (Exception) { }
    }

    protected override void ExitThreadCore()
    {
        relogio.Stop();
        icone.Visible = false; // sem isso o ícone fica "fantasma" até passar o mouse
        icone.Dispose();
        base.ExitThreadCore();
    }
}
'@
  [System.Windows.Forms.Application]::EnableVisualStyles()
  [System.Windows.Forms.Application]::Run((New-Object XixicaBandeja $raiz))
} catch {
  [System.Windows.Forms.MessageBox]::Show("Não consegui abrir o XIXICA:`n`n$($_.Exception.Message)", 'XIXICA', 'OK', 'Error') | Out-Null
} finally {
  $mutex.ReleaseMutex()
}
