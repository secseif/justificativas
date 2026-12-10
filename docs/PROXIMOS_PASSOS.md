# Próximos passos

## Depende do DP / RH da Barralcool (anotado, não implementado)

| Item | Por que depende do DP | O que preciso receber | Caminho |
|---|---|---|---|
| **3. Escala e folguista** | Cada turno/escala (6x2, 12x36, folguistas que cobrem vários setores) tem regra própria que só o DP conhece. Sem isso, o sistema não sabe se o dia era de trabalho. | Lista das escalas usadas, como o folguista é definido (fixo por setor? por semana?), e um exemplo de escala de um mês. | Tabela `escalas` (padrão + exceções), vínculo colaborador↔escala e cobertura temporária do folguista (mesmo mecanismo da delegação). Validação: "você não estava escalado neste dia". |
| **4. Integração com o Senior (exportação/importação)** | O layout de importação de ocorrências do Senior e os códigos de situação são configurados pelo DP/TI da empresa. | Layout do arquivo (ou acesso à API do Senior HCM/Ronda), tabela de códigos de situação e um arquivo de exemplo. | Os campos `codigo_senior` (setores/turnos) e o controle `sincronizado_ponto_em` já existem. Falta: gerar o arquivo no layout (ou chamar a API) e marcar como sincronizado. |
| **12. Sincronização com a folha** | Mesma dependência do item 4, mais o calendário de fechamento da folha. | Data de corte da folha e quem aprova o fechamento. | Após o item 4: bloquear alteração de justificativas de um período já fechado e gerar o arquivo no corte. |

## Ações suas (fora do código)

1. **Rodar os scripts `21`, `22`, `23` e `24`** no Supabase e publicar o zip do sistema. Na Vercel do sistema: `NEXT_PUBLIC_EMPRESA_PADRAO` = `barralcool` (ou apague), `SITE_URL` = endereço do site.
1. **Publicar o site** (`justificativas-site`) num repositório e projeto Vercel próprios — passo a passo no README dele.
1. **Definir preços** (a página mostra "por colaborador ativo" sem valores) e confirmar as promessas comerciais da página: piloto de 90 dias sem cartão/fidelidade e o prazo de suporte (`SUPORTE_PRAZO`).
2. **Configurar o monitoramento** (10 min): `ALERTA_EMAILS`, `ALERTA_WEBHOOK_URL` (Teams), `SAUDE_TOKEN`, UptimeRobot em `/api/saude` — passo a passo em `docs/MONITORAMENTO.md`.
3. **Suporte:** definir `SUPORTE_EMAIL`, `SUPORTE_WHATSAPP`, `SUPORTE_HORARIO` e um `SUPORTE_PRAZO` que você consiga cumprir.
4. **Domínio + Resend em produção:** sem isso, e-mails só chegam ao dono da conta Resend (o painel de saúde avisa).
5. **Trocar as chaves** do Supabase e da Resend que foram compartilhadas em conversa (Supabase › Settings › API › "Roll"; Resend › API Keys). Depois atualize na Vercel.
6. **Planos pagos:** Supabase Pro (backup diário, sem pausa) e, se passar do limite, Vercel Pro (rotinas de 15 min pela própria Vercel, mais tempo de execução) e Resend pago (acima de 3.000 e-mails/mês).
7. **Ligar a verificação no GitHub:** nada a fazer — `.github/workflows/ci.yml` roda sozinho a cada envio. Se aparecer X vermelho no commit, não publique; me mande o log.
8. **Pentest externo** antes de vender para empresas grandes (orçamento típico de R$ 8–25 mil para um app deste porte) e **revisão jurídica** do termo de piloto, contrato e política de privacidade.
9. **SSO Microsoft (opcional, já pronto no código):** criar o *App registration* no Entra ID da empresa (TI da Barralcool), colar no Supabase › Authentication › Providers › Azure e definir `NEXT_PUBLIC_SSO=azure` — veja `docs/INTEGRACOES.md`, seção 5.

## Evoluções técnicas sugeridas (quando crescer)

- Ambiente de homologação (segundo projeto Supabase + branch de preview na Vercel) para testar antes de publicar.
- Migrations versionadas via Supabase CLI (hoje: scripts numerados + checagem de versão no painel de saúde).
- Fila dedicada (ex.: Supabase Queues) se passar de ~50 empresas grandes.
