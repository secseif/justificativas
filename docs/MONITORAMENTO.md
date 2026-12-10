# Monitoramento, alertas e suporte

Objetivo: **você fica sabendo do problema antes do cliente ligar.** Tudo roda sem serviço pago.

## O que o sistema faz sozinho

| Situação | O que acontece |
|---|---|
| Erro no servidor (rota ou tela que quebrou) | Registrado em `erros_sistema`, agrupado por tipo, com rota, empresa e pilha |
| Erro no navegador de alguém (tela branca, script) | O navegador envia para `/api/erros` e cai no mesmo lugar; a pessoa vê uma tela amigável com "Tentar de novo" |
| E-mail oficial ao RH falhou | Registrado com o motivo (além do aviso vermelho no cartão) |
| Rotina agendada falhou ou parou de rodar | Registrada em `rotinas_execucoes`; a checagem de saúde acusa |
| Scripts SQL faltando no banco | A checagem de saúde acusa ("banco na versão X, sistema espera 21") |
| Remetente da Resend ainda em modo teste | A checagem de saúde avisa |
| Fila de e-mails/perguntas parada há mais de 2 h | A checagem de saúde avisa |

**Alertas:** a 1ª ocorrência de cada erro gera um alerta imediato; repetições são somadas e geram no máximo **1 alerta por hora**. Problemas de saúde alertam no máximo 1 vez a cada 6 h e são **resolvidos automaticamente** quando somem. Um erro marcado como resolvido que volta a acontecer é reaberto.

## Configurar (10 minutos)

1. Rode `supabase/21_monitoramento_suporte.sql` no Supabase.
2. Na Vercel (*Settings › Environment Variables*):
   - `ALERTA_EMAILS` = seu e-mail (vazio = usa `SUPERADMIN_EMAILS`). Precisa do domínio verificado na Resend para chegar.
   - `ALERTA_WEBHOOK_URL` = webhook do Teams (recomendado: chega no celular mesmo se o e-mail falhar).
     No Teams: canal › **⋯ › Fluxos de trabalho › "Postar em um canal quando uma solicitação de webhook for recebida"** › copie a URL. (Slack: *Incoming Webhooks*; Discord: *Integrações › Webhooks*.)
   - `SAUDE_TOKEN` = um segredo qualquer (`openssl rand -hex 24`).
3. Ative a **fila de 15 min** do `supabase/04_agendamentos_opcional.sql`. Ela checa a saúde a cada 15 min. Sem ela, a checagem roda 1 vez por dia (rotina diária da Vercel).
4. **Monitor externo gratuito** (avisa se o site inteiro cair — algo que o próprio site não consegue avisar):
   - [UptimeRobot](https://uptimerobot.com) ou [Better Stack](https://betterstack.com) › novo monitor HTTP(s)
   - URL: `https://SEU-APP/api/saude` · intervalo 5 min · alerta por e-mail/app/Teams.
   - `/api/saude` responde **200** quando está tudo funcionando e **503** quando há problema que exige ação (banco fora, script faltando, e-mails ao RH falhando, rotina parada).
5. Faça um teste: abra `https://SEU-APP/api/saude?token=SEU_TOKEN` — lista todas as verificações.

## Onde ver

`/plataforma` › **Saúde do sistema**: verificações, rotinas (última execução, duração, falhas seguidas), erros (clique para ver a pilha; "Resolver") e **chamados de suporte**.

## Suporte

- **Aba "Suporte"** no painel da gestão e no app do colaborador (no celular; no quiosque compartilhado não, para ninguém ver o chamado do outro):
  - **Novo chamado:** assunto, descrição e até **3 prints ou fotos** — escolher do aparelho, arrastar ou **colar com Ctrl+V**. As imagens são reduzidas no próprio aparelho (envio rápido no 4G).
  - **Meus chamados:** situação de cada um e bolinha vermelha quando o suporte respondeu (o número aparece na aba).
  - **Conversa:** cliente e suporte trocam mensagens e imagens dentro do chamado. Responder um chamado resolvido **reabre** o chamado.
  - RH e administração veem os chamados da empresa toda.
- **Botão "Ajuda"** no topo do painel e página pública **`/ajuda`** (para quem não consegue entrar): perguntas frequentes, contatos e formulário, também com imagens.
- Cada chamado recebe protocolo `SUP-AAAAMMDD-XXXX` e leva junto empresa, quem abriu, tela e aparelho.
- **Você (plataforma):** é avisado por e-mail/Teams a cada chamado ou mensagem nova; em `/plataforma › Chamados de suporte` clique em **Abrir conversa** para ver os prints, responder (com imagens) e mudar a situação. Quem abriu recebe e-mail com link direto para a aba Suporte.
- **Privacidade:** as imagens ficam num armazenamento privado ("suporte"), abertas só por links temporários de 10 minutos, e são apagadas junto com os dados se a empresa for excluída.

> Ajuste `SUPORTE_PRAZO` para o que você consegue cumprir: ele aparece para o cliente e vira compromisso (vale pôr o mesmo no contrato).

## Rotinas retomáveis

A rotina diária processa **empresa por empresa** e marca cada uma (`empresas.rotina_diaria_em`). Se o tempo acabar (muitas empresas), a fila de 15 min continua de onde parou — nenhuma empresa fica sem rodar, nenhuma roda duas vezes no dia. As outras rotinas também têm orçamento de tempo e começam, na rodada seguinte, por quem ficou para trás.

## Marco Civil (Lei 12.965/2014, art. 15)

Registros de acesso (IP, data/hora, ação) precisam ser guardados por 6 meses. Quando uma empresa é excluída, os registros dos últimos 6 meses vão para `registros_acesso_retidos` (sem conteúdo das justificativas) e são apagados automaticamente no fim do prazo.

## Resumo diário

Gerência e diretoria recebem, de manhã, o resumo da sua área (pendentes, escaladas, aprovadas/recusadas ontem, avisos do dia, falhas de e-mail). Qualquer gestor liga ou desliga em **Minha conta**. Só é enviado se houver algo a informar.
