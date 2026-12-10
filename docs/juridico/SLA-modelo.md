# Acordo de Nível de Serviço (SLA) — MODELO

> Modelo de referência para oferta comercial. Ajuste aos seus planos e revise com o jurídico.

## 1. Disponibilidade
- **Meta mensal:** [99,5]% de disponibilidade do Serviço, medida por monitor externo em `/api/saude`, em janelas de 1 minuto.
- **Não contam como indisponibilidade:**
  - manutenção programada comunicada com 48 h de antecedência, fora do horário comercial (até [4] h/mês);
  - falhas de provedores de internet do Cliente;
  - força maior;
  - uso em desacordo com os termos.

## 2. Créditos por descumprimento
| Disponibilidade no mês | Crédito sobre a mensalidade |
|---|---|
| < 99,5% e ≥ 99,0% | 10% |
| < 99,0% e ≥ 95,0% | 25% |
| < 95,0% | 50% |
O crédito deve ser solicitado em até 30 dias e é o único remédio para indisponibilidade.

## 3. Suporte
| Severidade | Exemplo | Primeira resposta | Horário |
|---|---|---|---|
| 1 — Crítica | Sistema fora do ar para todos | [1] h | 24×7 |
| 2 — Alta | Aprovações ou e-mails não funcionam | [4] h úteis | Seg–Sex, 8h–18h |
| 3 — Média | Relatório com erro, função secundária | [1] dia útil | Seg–Sex, 8h–18h |
| 4 — Dúvida | Como fazer, sugestão | [2] dias úteis | Seg–Sex, 8h–18h |
Canal: [e-mail/portal/WhatsApp de suporte].

## 4. Backup e recuperação
- **Backup:** diário, com retenção de [7] dias (ou recuperação a qualquer momento, nos planos com PITR).
- **RPO (perda máxima de dados):** [24 h] — ou [5 min] com PITR.
- **RTO (tempo para restabelecer):** [4 h].

## 5. Segurança e incidentes
Medidas conforme o DPA (Anexo I). Comunicação de incidentes com dados pessoais em até [48] horas.

## 6. Exportação e saída
O Cliente pode exportar os dados a qualquer momento (extratos, API e exportação completa sob solicitação). No encerramento, os dados são entregues em formato aberto e eliminados em até [30] dias.
