# Avisos por WhatsApp e Microsoft Teams

| Momento | WhatsApp | Teams |
|---|---|---|
| Colaborador envia justificativa | Gestores que aprovam aquela área (com WhatsApp ligado em *Minha conta*) | Card "Justificativa aguardando aprovação" no canal |
| Justificativa aprovada | O colaborador (se informou WhatsApp) | Card "✅ Justificativa aprovada", com quem aprovou |
| Justificativa recusada | O colaborador, com o motivo | Card "❌ Justificativa recusada", com o motivo |
| Pendência parada (escalonada) | Supervisor/coordenador | Card "Atrasada" |

O e-mail oficial para o RH/DP ("Bom dia, segue abaixo a justificativa…") só sai no **horário administrativo**
(*Administração › Configurações › E-mails e prazos*). Aprovações fora do horário ficam agendadas e saem no início do próximo expediente.

---

## Microsoft Teams (5 minutos, grátis)

1. No Teams, abra o canal que vai receber os avisos (ex.: "Justificativas Biodiesel").
2. Clique nos **•••** do canal → **Workflows**.
3. Escolha o modelo **"Postar em um canal quando uma solicitação de webhook for recebida"** (*Post to a channel when a webhook request is received*).
4. Dê um nome, confirme a equipe e o canal → **Adicionar fluxo de trabalho**.
5. Copie a **URL** que aparece (começa com `https://…logic.azure.com…` ou `https://…powerplatform.com…`).
6. No sistema, cole a URL em:
   - **Administração › Configurações › Microsoft Teams › Canal geral**: recebe tudo da empresa; ou
   - **Administração › Setores › (setor) › Webhook do Teams**: só daquele setor (tem prioridade sobre o geral).

Pronto. A próxima justificativa já aparece no canal.

---

## WhatsApp (API oficial da Meta)

O envio automático usa a **WhatsApp Cloud API** da Meta. Mensagens iniciadas pela empresa precisam de **modelos aprovados**
e são cobradas por mensagem pela Meta (categoria *Utilidade*; confira a tabela de preços da Meta para o Brasil).

### 1. Conta e número
1. Acesse **business.facebook.com** e crie (ou use) o **Gerenciador de Negócios** da empresa.
2. Acesse **developers.facebook.com** → **Meus apps** → **Criar app** → tipo **Empresa** → adicione o produto **WhatsApp**.
3. Em **WhatsApp › Configuração da API**, adicione um **número de telefone** da empresa.
   Esse número **não pode** estar em uso no WhatsApp comum (use um chip novo ou migre o número).
4. Anote o **ID do número de telefone** (*Phone number ID*).

### 2. Token permanente
1. Em **business.facebook.com › Configurações do negócio › Usuários do sistema**, crie um usuário do sistema (Admin).
2. **Gerar token** → escolha o app → permissões `whatsapp_business_messaging` e `whatsapp_business_management` → validade **Nunca**.
3. Copie o token (ele só aparece uma vez).

### 3. Modelos de mensagem (WhatsApp Manager › Modelos de mensagem › Criar)
Categoria **Utilidade**, idioma **Português (BR)**. Crie exatamente com estes nomes e variáveis:

**`justificativa_pendente`** (para a gestão)
```
Nova justificativa aguardando sua aprovação:
Colaborador: {{1}}
Ocorrência: {{2}}
Data: {{3}}
Abra o painel para aprovar: {{4}}
```

**`justificativa_decisao`** (para o colaborador)
```
Olá, {{1}}. Sua justificativa do dia {{2}} foi {{3}}.
Observação: {{4}}
```

**`justificativa_recorrencia`** (alerta para a gestão; opcional)
```
Atenção: {{1}} registrou {{2}} ocorrências nos últimos {{3}} dias. Vale uma conversa de acompanhamento.
```

A aprovação da Meta costuma levar de minutos a algumas horas.

### 4. Variáveis na Vercel
**Vercel › seu projeto › Settings › Environment Variables**:

| Nome | Valor |
|---|---|
| `WHATSAPP_TOKEN` | o token permanente |
| `WHATSAPP_PHONE_NUMBER_ID` | o ID do número |
| `WHATSAPP_IDIOMA` | `pt_BR` |
| `WHATSAPP_MODELO_PENDENTE` | `justificativa_pendente` |
| `WHATSAPP_MODELO_DECISAO` | `justificativa_decisao` |
| `WHATSAPP_MODELO_RECORRENCIA` | `justificativa_recorrencia` |
| `WHATSAPP_MODELO_CONFIRMAR` | `justificativa_confirmar` (opcional: *{{1}} Aviso: {{2}} em {{3}}. Responda no painel: {{4}}*) |
| `WHATSAPP_MODELO_LEMBRETE` | `justificativa_lembrete` (opcional: *Olá, {{1}}. Confirme como foi o seu dia {{2}} no app: {{3}}*) |

Depois: **Deployments › ••• › Redeploy**.

### 5. Quem recebe
- **Gestores:** cada um entra no painel → **Minha conta** → informa o WhatsApp (55 + DDD + número) e marca **WhatsApp**.
- **Colaboradores:** o WhatsApp informado no cadastro (ou pelo RH em *Administração › Colaboradores*).

---

## E-mail em horário administrativo
- Padrão: **segunda a sexta, 07:00 às 17:00** (fuso da empresa). Ajuste em *Administração › Configurações › E-mails e prazos*.
- Fora do horário, o gestor aprova normalmente e vê: "o e-mail para o RH sai amanhã às 07:00".
- Os agendados saem: às 07:05 pela rotina diária da Vercel, e sempre que um gestor abre o painel dentro do expediente.
- Para saírem no minuto exato em que o expediente começa, ative o agendador do Supabase (`supabase/04_agendamentos_opcional.sql`, bloco "E-mails agendados").
- "Reenviar e-mail" no Histórico continua enviando na hora (é uma ação manual).
