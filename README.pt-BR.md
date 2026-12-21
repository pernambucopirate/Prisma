<p align="center"><img src="icon.png" width="128" alt="Prisma Player"></p>

<h1 align="center">Prisma Player</h1>

<p align="center">
Player de vídeo livre e de código aberto para <b>Smart TVs Samsung</b> (Tizen).<br>
Pendrive, pastas na rede, links e Jellyfin, com 4K/8K HDR pelo hardware da TV e legendas do seu jeito.
</p>

<p align="center"><a href="README.md">English</a> · <b>Português</b></p>

![Tela inicial](docs/screenshots/home.jpg)

## Por quê

Criei o Prisma para a minha TV e, depois de usar, decidi compartilhar. Ele toca os arquivos direto no decodificador de hardware da TV (**AVPlay**), então você tem 4K/8K, HDR10, HDR10+ e HLG nativos, sem recompressão. O que a TV não faz sozinha o app resolve: a maioria dos formatos de legenda, o estilo e a sincronia delas, as legendas embutidas em MP4 e o áudio DTS.

Não tem anúncios, contas nem rastreamento.

## Recursos

**Fontes**
- **USB** (pendrive e HD externo), com um cartão para cada aparelho conectado. Encontra legendas ao lado do vídeo e nas pastas `Subs/` e `Legendas/`, mostra um medidor de espaço e exclui vídeos já vistos.
- **Pastas na rede**: índice HTTP do nginx, Apache, Caddy, miniserve, `python -m http.server`…
- **Links**: arquivos HTTP, HLS, DASH e listas M3U.
- **Jellyfin / Emby** no estilo dos apps de streaming:
  - Abas Início, Filmes, Séries, Minha lista e Buscar.
  - Página de detalhes com elenco, temporadas, títulos semelhantes e ficha técnica.
  - Selos de classificação indicativa, miniaturas (trickplay), pular abertura e créditos, e progresso sincronizado.

**Legendas** (desenhadas pelo próprio app)
- Formatos: SRT, VTT, ASS/SSA, SAMI e MicroDVD, além das faixas de texto embutidas.
- **Legendas embutidas em MP4** (tx3g, TTML, WEB-DL fragmentado) são extraídas em segundo plano, inclusive de arquivos maiores que 2 GB. Uma cópia `.srt` fica salva ao lado do vídeo.
- Estilo com prévia ao vivo: fonte, tamanho, cores, contorno, sombra, fundo, posição e entrelinha.
- A codificação é detectada sozinha (UTF-8, UTF-16 ou Windows-1252).
- **Sincronia rápida** com um botão. Com dois pontos, corrige também a velocidade (25 × 23,976 qps). Os ajustes ficam salvos por vídeo.
- **OpenSubtitles**: busca pelo hash do arquivo e pode baixar sozinho quando falta a legenda no seu idioma.
- Legendas de imagem (PGS/VobSub) no Jellyfin: o app procura antes uma versão em texto, para o servidor não precisar reconverter o vídeo.

**Reprodução**
- Retoma de onde parou, voltando alguns segundos conforme o tempo que passou.
- Toca o próximo episódio com contagem e segue a fila da pasta.
- Capítulos, timer de desligamento, proporção, pulo por porcentagem (teclas 0–9) e painel técnico.
- Escolhe áudio e legenda pelo idioma. Pula as faixas que a TV não decodifica (DTS nas TVs de 2018 em diante, TrueHD).
- Avisa antes de tocar sobre codecs que a TV não reproduz (H.264 10-bit, Dolby Vision perfil 5, AV1/VP9 em modelos antigos…).
- Funciona com controle remoto, teclado e controles Xbox / DualSense.

**Interface**
- **10 idiomas**: Português, English, Español, 中文（简体）, हिन्दी, Français, العربية, বাংলা, Русский, اردو. Por padrão segue o idioma da TV, e árabe e urdu aparecem da direita para a esquerda.
- Guia dos ajustes de imagem da própria TV e aba Áudio e Bluetooth.
- Modo leve para TVs lentas.

## Compatibilidade

O Prisma consulta o que a TV consegue fazer, em vez de supor um modelo.

| Ano da TV | Tizen | Observações |
|---|---|---|
| 2015–2016 | 2.3 / 2.4 | Polyfills e CSS alternativo carregados automaticamente. Essas TVs tocam DTS. |
| 2017–2018 | 3.0 / 4.0 | CSS alternativo quando necessário. HDR10+ a partir de 2018. |
| 2019–2025+ | 5.0 → 9+ | Suporte completo. AV1 a partir dos modelos de 2020. |

- **Telas**: Full HD, 4K e 8K. A interface é feita para 1920×1080 e se ajusta sozinha quando a TV entrega aos apps uma página de 1280×720.
- **Codecs**: o app lê as capacidades da TV (painel, HDR, ano do modelo) e só avisa do que aquela TV realmente não toca.
- Foi desenvolvido e testado numa QLED 4K de 2020 (Tizen 5.5). Relatos de outros modelos são muito bem-vindos: abra uma issue.

## Instalação

Você precisa de um computador na mesma rede que a TV.

### 1. Ligue o modo desenvolvedor da TV
1. Descubra o IP do computador (`hostname -I` no Linux).
2. Na TV, abra **Apps**. Com a tela de Apps em foco, digite **1 2 3 4 5** no controle. Nos controles sem números, use o botão **123** da tela.
3. Ligue o **Developer mode**, digite o IP do computador e confirme.
4. Reinicie a TV **segurando o botão de ligar** até ela religar.
5. Anote o IP da TV: *Configurações › Geral › Rede › Status da rede*.

### 2. Instale com contêiner (mais fácil, qualquer Linux)
Você precisa do `podman` ou do `docker`. Baixe este repositório e rode:
```bash
./tv-install.sh <IP-da-TV>
```
O script usa a imagem [`vitalets/tizen-webos-sdk`](https://hub.docker.com/r/vitalets/tizen-webos-sdk). Na primeira vez, ele cria um certificado de assinatura. Depois empacota, instala e abre o app. Para atualizar, rode o mesmo comando.

### 3. Ou com o Tizen Studio
Instale o [Tizen Studio](https://developer.tizen.org/development/tizen-studio/download) com a **Samsung Certificate Extension** e as **TV Extensions**. Depois rode:
```bash
~/tizen-studio/tools/sdb connect <IP-da-TV>
./build.sh <IP-da-TV>
```

### Certificado Samsung
Alguns modelos recusam apps assinados com o certificado Tizen comum. Se a instalação falhar com erro de certificado:
1. Com a TV conectada, abra o **Certificate Manager** do Tizen Studio e crie um perfil **Samsung › TV** chamado `prisma`. Ele lê o DUID da TV e pede login com uma conta Samsung.
2. No **Device Manager**, clique com o botão direito na TV e escolha **Permit to install applications**.
3. Rode `./build.sh <IP-da-TV>` de novo.

### Opcional: chaves gratuitas
Os pôsteres e sinopses vêm do [TMDB](https://www.themoviedb.org/settings/api), e as legendas online do [OpenSubtitles](https://www.opensubtitles.com/consumers). As duas chaves são gratuitas.

Dá para digitá-las em *Configurações › Contas e chaves*. Para não digitar com o controle, copie `chaves.exemplo.json` para `chaves.json` antes de instalar. O git ignora o `chaves.json`, então ele nunca é publicado.

## Controle remoto

| Tecla | Ação |
|---|---|
| OK | Pausar/continuar. Com o botão "Pular" na tela, pula o trecho |
| ◀ ▶ | Buscar (segure para acelerar) |
| ▲ ▼ | Mostrar os controles |
| CH ▲ / CH ▼ | Próximo / anterior capítulo |
| 🔴 Vermelho | Legendas |
| 🟢 Verde | Áudio |
| 🟡 Amarelo | Sincronia rápida da legenda (nas listas: remover item) |
| 🔵 Azul / Info | Informações técnicas |
| 0–9 | Pular para 0%–90% |
| Voltar | Fecha o painel, esconde os controles ou para |

Aperte **?** no teclado, ou **View/Create** no controle de videogame, para ver todos os atalhos.

## Privacidade

O Prisma não coleta, não envia e não vende nenhum dado. Não tem estatísticas de uso nem relatórios de erro.

O app só se conecta aos servidores que você usa:
- seu servidor Jellyfin, pastas na rede e links;
- TMDB e OpenSubtitles, só se você colocar as chaves.

Configurações, histórico e chaves ficam na TV.

## Apoie o projeto

O Prisma é gratuito e vai continuar sendo. Se ele for útil para você, dá para apoiar:
- ☕ **Ko-fi**: <https://ko-fi.com/pernambucopirate>
- 🇧🇷 **Pix** (chave aleatória): `7794a7c2-b1c8-4f7a-af95-3ae05116a46c`

Os dois também estão no app, com QR codes, no fim de *Configurações › Doação*.

## Licença

Copyright © 2026 PernambucoPirate. Software livre sob a **GNU GPL versão 3 ou posterior**. Veja [LICENSE](LICENSE).
