# Sistema de Justificativas

Plataforma para registrar e aprovar **saídas antecipadas, chegadas atrasadas/adiantadas, saídas para intervalo e faltas**, pronta para empresas grandes com muitos setores — ou para ser vendida como serviço (SaaS) para várias empresas.

**Stack:** Next.js 16 na Vercel · Supabase (Postgres, login, arquivos) · Resend (e-mail) · opcionais: push, WhatsApp, Teams.

---

## O que o sistema faz

**Colaborador** (`/e/sua-empresa`, pelo celular, instalável como app)
- Entra com **crachá + PIN pessoal**. No primeiro acesso, confirma a data de nascimento cadastrada, cria o PIN e aceita o termo LGPD. O PIN é bloqueado após 5 tentativas erradas.
- Registra a ocorrência, os horários, o motivo (lista configurável) e anexa foto do atestado ou comprovante.
- Pode **pedir com antecedência** (data futura) ou **justificar depois**, dentro do prazo configurado (padrão: 48 h).
- Acompanha o histórico, vê o motivo de uma recusa, cancela um pedido pendente e anexa o comprovante depois.
- Em "Meus dados", baixa todos os dados que a empresa tem sobre ele e abre pedidos LGPD (correção ou exclusão).

**Quiosque** (`/e/sua-empresa/quiosque`, tablet na portaria)
- Aceita crachá passado no leitor USB, lido pela câmera (código de barras/QR) ou digitado.
- Digitação do PIN em teclado grande.
- Não guarda sessão: volta sozinho à tela inicial após inatividade.

**Gestão** (`/painel`)
- **Pendentes:** aprovar ou recusar (a recusa exige motivo, e o colaborador recebe). Mostra a etapa atual, se o pedido foi escalado, se a pessoa é recorrente e se há comprovante.
- **Aprovação em 1 ou 2 etapas, por regra.** Exemplo: falta na Produção → líder e depois supervisor. Quem aprovou a 1ª etapa não pode aprovar a 2ª.
- **Escalonamento:** pendência parada além do prazo sobe para supervisão e coordenação.
- **Substituto nas férias:** o substituto vê e aprova a área do titular. Fica registrado "em nome de".
- **Histórico** com busca e filtros. **Linha do tempo** de cada justificativa. Comprovantes abrem por **link temporário** (e cada abertura fica registrada).
- **Relatórios:**
  - quantidade por tipo de ocorrência;
  - cruzamento turno × ocorrência;
  - motivos mais comuns;
  - horário de pico;
  - dia da semana;
  - ranking por pessoa;
  - horas fora da jornada e custo estimado.
- **Visão geral** (diretoria): evolução em 12 meses, comparação justa entre setores (por 100 colaboradores) e tendência.
- **Alertas de recorrência:** quem passou de N ocorrências em X dias. Aviso único por pessoa.
- **Extratos** por empresa, setor, turno ou colaborador, em **Excel (CSV) ou PDF**.
- **Extrato mensal automático** por e-mail no dia 1.
- **Minha conta:**
  - verificação em duas etapas;
  - como quer ser avisado (e-mail, notificação no celular, WhatsApp);
  - substituto para férias;
  - troca de senha.

**Administração** (admin e RH)
- Cadastros de setores, turnos (com horário, usado no cálculo de horas), motivos, colaboradores, gestão e acessos, regras de aprovação e substituições.
- **Importação por planilha:** cria e atualiza; opcionalmente desliga quem saiu.
- **Configurações:**
  - marca (logo e cor) e domínio próprio;
  - prazos;
  - limite de recorrência e custo da hora;
  - retenção de dados;
  - termos LGPD versionados (mudou a versão, todos aceitam de novo).
- **Solicitações LGPD** e **Auditoria** (imutável, exportável).
- **Integrações:** chaves de API, webhooks, Teams por setor.

**Plataforma** (`/plataforma`, se for vender como serviço)
- Cria empresas-clientes com o primeiro administrador, que recebe convite por e-mail.
- Plano e limite de colaboradores por empresa.
- Suspender ou reativar empresas.

## Perfis de acesso

| Cargo | Enxerga | Aprova | Extratos | Administração |
|---|---|---|---|---|
| Líder | setores/turnos atribuídos | conforme regra | — | — |
| Analista, Supervisor, Coordenador | setores atribuídos | conforme regra | ✓ | — |
| Diretoria | empresa inteira (ou setores atribuídos) | — | ✓ | — |
| RH | empresa inteira (ou setores atribuídos) | — | ✓ | cadastros |
| Administrador | empresa inteira | — | ✓ | tudo |

A restrição é aplicada **no banco de dados (RLS)**: mesmo acessando a API diretamente, cada pessoa só recebe os dados da própria área. RH, diretoria e administração só acessam **depois da verificação em duas etapas** (configurável).

---

## Setor › Área › Turno e autocadastro

- **Áreas** são subdivisões opcionais de um setor (ex.: Biodiesel › Produção, Laboratório, Carregamento). Cadastre em *Administração › Áreas*.
- O escopo de cada gestor pode ser **setor inteiro**, **uma área** e/ou **um turno**. O banco (RLS) garante que cada um só veja o que é seu.
- **Autocadastro:** o colaborador sem cadastro toca em *Não tenho cadastro*, digita o **código da empresa** (em *Administração › Configurações*) e preenche nome, setor, área, turno, nascimento, crachá, senha (PIN), e-mail, WhatsApp e foto (opcionais).
  - O cadastro fica **aguardando validação**.
  - A liderança daquela área recebe aviso e valida ou recusa em *Pendentes › Cadastros para validar*.
  - Só depois de validado a pessoa consegue entrar. Na recusa, ela recebe o motivo e pode se cadastrar de novo.
- A planilha de importação aceita a coluna `area`.
- **Hierarquia:** Líder < Analista < Coordenador < Supervisor < Gerente < Diretor. Informe o crachá do gestor em *Gestão e acessos*: a justificativa de quem é da gestão só é vista e aprovada por cargo acima (sem ninguém acima na área, RH/administração decidem). Ninguém decide a própria justificativa.

**Banco já instalado?** Rode `supabase/05_setores_areas_autocadastro.sql`. Para a Barralcool, rode também `supabase/06_barralcool_setores_gestores.sql` (31 setores, áreas do Biodiesel e cargos da gestão), depois `08_hierarquia_aprovacao.sql`, `09_barralcool_hierarquia.sql` e `10_correcao_visibilidade.sql`. Para investigar "a gestão não vê um pedido", rode `diagnostico_pendentes.sql` (não altera nada). Na sequência, rode `12` a `31` na ordem (o `31` permite enviar pelo Microsoft 365 via Graph, sem senha da caixa; o `30` permite enviar a logo como imagem; o `29` permite enviar os e-mails pela caixa da empresa (Outlook/Microsoft 365) ou pelo Resend; o `28` ordena o Histórico pela última movimentação; o `27` formaliza a recusa com e-mail ao DP; o `26` traz "o que aconteceu com a batida": esquecimento de marcação, hora extra na saída, intervalo e "não lembro o horário"; o `25` avisa quando o horário não combina com o turno e cria o motivo "Hora extra / convocação"; o `24` traz o atraso com "ainda não sei o horário"; o `23` guarda os contatos do site de apresentação, veja `docs/LANDING.md`; o `22` traz a aba Suporte com prints e conversa; o `21` traz monitoramento, suporte, rotinas retomáveis e retenção do Marco Civil, veja `docs/MONITORAMENTO.md`; o `16` e o `17` trazem avisos antecipados confirmados pela gestão, comparecimento e presença na unidade; o `18`, o ciclo de piloto e assinatura, veja `docs/PILOTO.md`; o `20`, unidades e apelido do link, veja `docs/UNIDADES.md`; veja `docs/AVISOS_ANTECIPADOS.md`).

## Implantação passo a passo

### 1. Supabase
1. Crie o projeto em https://supabase.com, **de preferência na região São Paulo (sa-east-1)**, por causa da LGPD.
2. **SQL Editor:** cole `supabase/instalar_tudo.sql` (troque antes os dados da empresa e do administrador no bloco "EDITE AQUI", no final) e clique em **Run**. Ele cria tudo e pode ser rodado de novo sem problema.
   (Os arquivos `01`, `02` e `03` são o mesmo conteúdo separado em partes, para quem preferir.)
3. **Authentication → Users → Add user:** crie o login do administrador com o mesmo e-mail do passo anterior e marque "Auto Confirm".
4. **Authentication → Sign In / Providers → Email:** desligue "Allow new users to sign up". Só entra quem for cadastrado.
5. **Authentication → Multi-Factor:** confirme que "TOTP" está habilitado.
6. **Authentication → URL Configuration:**
   - Site URL = endereço da Vercel;
   - Redirect URLs = `https://SEU-APP/painel/**`.
7. **Opcional, login com a conta da empresa:**
   - em **Authentication → Providers**, ative "Azure" (Microsoft 365) e/ou "Google" e siga as instruções;
   - depois, defina `NEXT_PUBLIC_SSO=azure` (ou `azure,google`) na Vercel.

### 2. Resend
1. Pegue a chave em https://resend.com/api-keys.
2. **Verifique o domínio da empresa** (Domains → Add domain → registros DNS). Sem isso, a Resend só entrega e-mail para o dono da conta.

### 3. Vercel
1. Suba esta pasta para um repositório **privado** no GitHub.
2. Na Vercel: **Add New → Project** → importe o repositório.
3. Cadastre as variáveis do `.env.example`. Gere os segredos com `openssl rand -base64 48`.
4. **Deploy.** Ajuste `NEXT_PUBLIC_APP_URL` para o endereço final e faça **Redeploy**.
5. As tarefas agendadas (`vercel.json`) já vêm configuradas:
   - **diária:** retenção LGPD, novas tentativas de webhook e extrato mensal;
   - **escalonamento.**

   No plano gratuito da Vercel elas rodam 1 vez por dia. **Recomendado:** ative a fila de 15 min do `04_agendamentos_opcional.sql` — ela também continua a rotina diária de empresas que ficaram para trás e checa a saúde do sistema a cada 15 min (alertas em `docs/MONITORAMENTO.md`). Para escalonar **de hora em hora**, rode `supabase/04_agendamentos_opcional.sql` (usa o agendador do próprio Supabase).
6. **Opcional, notificações push:** `npx web-push generate-vapid-keys` e cadastre as duas chaves.

### 4. Primeiro acesso
1. Entre em `/painel` com o administrador → cadastre a verificação em duas etapas → aceite o termo.
2. **Administração:**
   - **Configurações:** logo, cor, e-mail do RH, prazos, custo da hora;
   - **Setores** e **Turnos** (com horário);
   - **Gestão e acessos:** cada pessoa recebe convite por e-mail para criar a senha. Defina a área de cada uma;
   - **Importar planilha** de colaboradores (com data de nascimento, para o primeiro acesso);
   - **Regras de aprovação**, se algum caso precisar de 2 etapas.
3. Divulgue o link `/e/sua-empresa` (ou um QR code na portaria) e instale o quiosque.

---

## Documentação

- `docs/WHATSAPP_TEAMS.md`: passo a passo do WhatsApp, do Teams e do e-mail em horário administrativo.

| Documento | Conteúdo |
|---|---|
| `docs/INTEGRACOES.md` | API para ponto e ERP, webhooks assinados, Teams, WhatsApp, SSO |
| `docs/SEGURANCA.md` | Como a segurança funciona, LGPD, backups, monitoramento, checklist de produção |
| `docs/juridico/` | Modelos: acordo de tratamento de dados (DPA) e nível de serviço (SLA). Revisar com o jurídico. |
| `/privacidade`, `/termos` | Páginas-modelo — preencha os campos entre colchetes |
| `testes/` | Testes de ponta a ponta (85 cenários) |

## Rodar no computador
```bash
npm install
cp .env.example .env.local   # preencha
npm run dev                  # http://localhost:3000
```


## Operação profissional (monitoramento, suporte, testes)

- **Site de apresentação (projeto separado), marca e PDF:** `docs/LANDING.md` — o site vende e capta contatos; os contatos chegam em `/plataforma`.

- **Monitoramento e alertas:** `docs/MONITORAMENTO.md` — erros agrupados, alerta por e-mail/Teams, `/api/saude` para UptimeRobot, painel "Saúde do sistema" em `/plataforma`.
- **Suporte:** aba "Suporte" no painel e no app (chamado com prints, acompanhamento e conversa), página `/ajuda` e atendimento em `/plataforma`.
- **Verificação automática (CI):** `.github/workflows/ci.yml` confere tipos, build e scripts SQL a cada envio ao GitHub.
- **Teste de carga:** `docs/CARGA.md` (600 mil justificativas, 10 empresas de 1.000 pessoas).
- **Próximos passos e pendências:** `docs/PROXIMOS_PASSOS.md`.
