# Acordo de Tratamento de Dados Pessoais (DPA) — MODELO

> Modelo de referência. **Não é aconselhamento jurídico.** Revise com advogado(a) antes de assinar.
> Use quando você (fornecedor do sistema) presta o serviço para outra empresa.

**CONTROLADOR:** [RAZÃO SOCIAL DO CLIENTE], CNPJ [●], com sede em [●] ("Cliente").
**OPERADOR:** [SUA RAZÃO SOCIAL], CNPJ [●], com sede em [●] ("Fornecedor").

## 1. Objeto
Regular o tratamento de dados pessoais pelo Fornecedor, em nome do Cliente, na prestação do serviço "Sistema de Justificativas" (o "Serviço"), nos termos da Lei 13.709/2018 (LGPD).

## 2. Dados e titulares
- **Titulares:** colaboradores e gestores do Cliente.
- **Dados:**
  - identificação: nome, crachá, matrícula, e-mail, telefone, data de nascimento;
  - vínculo: setor, turno;
  - jornada: datas, horários, ocorrências, motivos;
  - **dados sensíveis de saúde:** motivos e atestados;
  - registros de acesso: IP, data e hora.
- **Finalidade:** registro, aprovação, relatórios e arquivo de justificativas de jornada, exclusivamente conforme instruções do Cliente.

## 3. Obrigações do Operador
1. Tratar os dados apenas conforme as instruções documentadas do Cliente e para a finalidade do Serviço.
2. Garantir confidencialidade das pessoas autorizadas a tratar os dados.
3. Manter as medidas técnicas e administrativas descritas no Anexo I.
4. Não contratar suboperadores sem informar o Cliente. Os suboperadores atuais estão no Anexo II.
5. Auxiliar o Cliente a atender os direitos dos titulares e as solicitações da ANPD.
6. **Comunicar incidentes de segurança** ao Cliente em até **[48] horas** da ciência, com a natureza, os dados e titulares afetados, as medidas adotadas e os riscos.
7. Ao término do contrato, a critério do Cliente, devolver os dados (exportação em formato aberto) e/ou eliminá-los em até [30] dias, salvo guarda exigida por lei.
8. Disponibilizar informações necessárias para demonstrar conformidade e permitir auditoria razoável, com aviso prévio de [30] dias.

## 4. Obrigações do Controlador
Garantir base legal para o tratamento, informar os titulares (política de privacidade e termo de ciência), configurar o Serviço (perfis de acesso, retenção, termos) e manter atualizadas as instruções.

## 5. Transferência internacional
Os dados são armazenados em [Brasil — região São Paulo]. Eventual transferência internacional por suboperador observará o art. 33 da LGPD.

## 6. Responsabilidade
Cada parte responde pelos danos que causar por violação à LGPD, nos termos dos arts. 42 a 45, limitada conforme o contrato principal, exceto em caso de dolo ou culpa grave.

## 7. Vigência
Acompanha a vigência do contrato de prestação de serviço.

---
### Anexo I — Medidas de segurança
- Controle de acesso por perfil e por área, aplicado no banco de dados (RLS).
- Isolamento lógico entre clientes.
- Verificação em duas etapas para perfis com acesso amplo.
- PIN com hash e bloqueio por tentativas.
- Criptografia em trânsito (TLS) e em repouso.
- Trilha de auditoria imutável.
- Links temporários para documentos.
- Retenção e eliminação automáticas.
- Backups diários.
- Monitoramento de disponibilidade e de erros.

### Anexo II — Suboperadores
| Fornecedor | Função | Local |
|---|---|---|
| Supabase Inc. | Banco de dados, autenticação, armazenamento de arquivos | [sa-east-1, São Paulo] |
| Vercel Inc. | Hospedagem da aplicação | [região] |
| Resend | Envio de e-mails transacionais | EUA |
| Meta Platforms (opcional) | WhatsApp | [●] |
