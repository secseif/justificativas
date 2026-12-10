# Integrações

Todas as integrações são por empresa. Nenhuma empresa enxerga dados de outra.

## 1. API REST (sistema de ponto, ERP, folha)

**Autenticação:** crie a chave em *Administração → Integrações → Chaves de API* e envie no cabeçalho:

```
Authorization: Bearer jst_xxxxxxxxxx_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

A chave aparece **uma única vez**. O sistema guarda só o hash. O limite é de 600 requisições por minuto por chave, e cada ação fica na auditoria.

| Permissão | Libera |
|---|---|
| `leitura` | `GET /api/v1/justificativas`, `GET /api/v1/colaboradores`, `GET /api/v1/setores` |
| `ponto` | `POST /api/v1/justificativas/{id}/sincronizado` |
| `cadastro` | `PUT /api/v1/colaboradores` |

### Sistema de ponto: lançar abonos automaticamente

```http
GET /api/v1/justificativas?status=aprovado&nao_sincronizadas=true&por=500&pagina=0
```
Resposta:
```json
{
  "ok": true, "total": 2, "pagina": 0, "por": 500,
  "itens": [{
    "id": "8c1…", "data": "2026-09-24", "tipo": "saida_antecipada",
    "colaborador": { "id": "…", "nome": "João Pereira", "cracha": "10482", "matricula": "000123" },
    "setor": { "id": "…", "nome": "Produção" }, "turno": { "id": "…", "nome": "1º Turno" },
    "hora_chegada": null, "hora_saida": "12:00:00", "hora_retorno": null,
    "minutos": 120, "categoria": "Transporte / trânsito", "motivo": "Ônibus quebrou",
    "modalidade": "retroativa", "status": "aprovado", "decidido_em": "…", "sincronizado_ponto_em": null
  }]
}
```
Depois de lançar no ponto, confirme para não trazer de novo:
```http
POST /api/v1/justificativas/8c1…/sincronizado
```

`tipo` pode ser: `saida_antecipada`, `chegada_atrasada`, `chegada_adiantada`, `intervalo`, `falta`.
Em motivos marcados como **dado de saúde**, o campo `motivo` (o texto livre) vem `null`. Só a categoria é enviada (LGPD, princípio da necessidade).

### ERP / folha: manter colaboradores sincronizados

```http
PUT /api/v1/colaboradores
Content-Type: application/json

{
  "colaboradores": [
    { "nome": "João Pereira", "cracha": "10482", "matricula": "000123", "setor": "Produção",
      "turno": "1º Turno", "email": "joao@…", "telefone": "5565999999999",
      "nascimento": "15/04/1990", "ativo": true }
  ],
  "criar_setores_turnos": true,
  "desativar_ausentes": false
}
```
- A chave é o **crachá**: quem já existe é atualizado; quem não existe é criado.
- `desativar_ausentes: true` desliga quem não veio na lista. Use só com a lista **completa** e sem erros.
- Até 20.000 por chamada. Resposta: `{ criados, atualizados, desativados, erros: [{ linha, cracha, erro }] }`.
- Sugestão: rodar toda madrugada a partir do ERP (TOTVS, SAP, Senior, etc.) ou por um script agendado.

## 2. Webhooks (tempo real)

Cadastre em *Administração → Integrações → Webhooks*.

**Eventos:** `justificativa.criada`, `justificativa.aprovada`, `justificativa.recusada`, `justificativa.cancelada`.

O webhook envia um `POST` com este corpo:
```json
{ "evento": "justificativa.aprovada", "enviado_em": "2026-09-24T18:00:00Z", "dados": { …mesmo formato da API… } }
```
Cabeçalhos:
```
X-Justificativas-Evento: justificativa.aprovada
X-Justificativas-Timestamp: 1790282121
X-Justificativas-Assinatura: sha256=<hex>
```
**Valide a assinatura:** HMAC-SHA256 com o *segredo* do webhook sobre `"{timestamp}.{corpo bruto}"`. Rejeite também timestamps com mais de 5 minutos.

```js
const esperado = 'sha256=' + crypto.createHmac('sha256', SEGREDO).update(`${ts}.${corpoBruto}`).digest('hex');
```

**Falhas** (resposta diferente de 2xx ou tempo esgotado de 8 s) são reenviadas depois de 5 min, 30 min, 2 h, 12 h e 24 h. O histórico fica em *Entregas*.

**Usos comuns:**
- **Power Automate / n8n / Zapier:** lançar no ponto, abrir chamado, gravar em planilha.
- **Teams (canal geral):** um fluxo do Power Automate que recebe o webhook e posta no canal.

## 3. Microsoft Teams por setor

1. No canal do Teams, abra **Workflows → "Post to a channel when a webhook request is received"** e copie a URL.
2. Cole em *Administração → Setores → Webhook do Teams*.

A cada pendência nova ou escalada, o canal recebe um cartão com o colaborador, a ocorrência, a data e um botão para o painel.

## 4. WhatsApp (Meta WhatsApp Cloud API)

Mensagens iniciadas pela empresa exigem **modelos aprovados pela Meta**.
1. Crie uma conta no **Meta Business**, adicione o produto WhatsApp e registre o número.
2. Crie e aprove 3 modelos (categoria *Utility*, idioma pt_BR):

| Variável | Parâmetros do corpo (na ordem) | Exemplo de texto |
|---|---|---|
| `WHATSAPP_MODELO_PENDENTE` | {{1}} nome, {{2}} ocorrência, {{3}} data, {{4}} link | "Justificativa de {{1}} ({{2}}, {{3}}) aguardando sua aprovação: {{4}}" |
| `WHATSAPP_MODELO_DECISAO` | {{1}} primeiro nome, {{2}} data, {{3}} APROVADA/RECUSADA, {{4}} motivo | "Olá {{1}}, sua justificativa de {{2}} foi {{3}}. Obs.: {{4}}" |
| `WHATSAPP_MODELO_RECORRENCIA` | {{1}} nome, {{2}} quantidade, {{3}} dias | "{{1}} teve {{2}} ocorrências nos últimos {{3}} dias." |

3. Cadastre `WHATSAPP_TOKEN` (token permanente de usuário do sistema), `WHATSAPP_PHONE_NUMBER_ID` e os nomes dos modelos.
4. **Quem recebe:**
   - **gestores:** marcam "WhatsApp" em *Minha conta* e informam o número;
   - **colaboradores:** recebem no telefone cadastrado.

## 5. Login com a conta da empresa (SSO)

- **Microsoft 365 (Entra ID):**
  1. Crie um *App registration* no Azure.
  2. Redirect: `https://SEU-PROJETO.supabase.co/auth/v1/callback`.
  3. Copie o Client ID e o Secret para *Supabase → Authentication → Providers → Azure*.
- **Google Workspace:** o mesmo processo, em *Providers → Google*.
- Na Vercel: `NEXT_PUBLIC_SSO=azure` (ou `azure,google`).
- O e-mail do login precisa estar cadastrado em *Gestão e acessos*. Quem é desligado no diretório da empresa perde o acesso automaticamente.

## 6. Notificações no celular (push)

- **Configuração:** `npx web-push generate-vapid-keys`; cadastre `NEXT_PUBLIC_VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`.
- **Ativação pelo gestor:** em *Minha conta → Notificações neste aparelho → ativar*.
- **iPhone:** primeiro adicione o site à Tela de Início (Compartilhar → Adicionar à Tela de Início) e abra por lá.
