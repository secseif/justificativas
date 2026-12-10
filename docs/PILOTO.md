# Piloto, modo somente leitura e exclusão (venda por assinatura)

Cada empresa-cliente fica em uma de três situações, controladas no painel da plataforma
(`/plataforma`, só para os e-mails em `SUPERADMIN_EMAILS`, com verificação em duas etapas).

| Situação | O que o cliente pode fazer |
|---|---|
| **Piloto** (até uma data) | Tudo. Ao criar a empresa, o padrão é 90 dias. |
| **Somente leitura** | Consultar histórico, relatórios, extratos, exportação e os próprios dados (LGPD). Não entram justificativas, aprovações, confirmações nem cadastros novos. |
| **Assinatura** | Tudo, sem prazo. |

## Linha do tempo automática (rotina diária)
1. **15 dias antes do fim do piloto:** e-mail para a administração e o RH do cliente. O painel
   mostra "Seu piloto termina em N dias".
2. **Dia seguinte ao fim do piloto, sem assinatura:** o sistema entra em **somente leitura**.
   O cliente recebe um e-mail, e o painel e o app mostram o aviso.
3. **7 dias antes da exclusão:** e-mail "os dados serão excluídos em dd/mm, exporte o que quiser
   guardar".
4. **30 dias depois do início do somente leitura:** exclusão de todos os dados da empresa
   (banco, comprovantes, fotos e logins da gestão). O cliente e o operador recebem o
   **comprovante de exclusão**, com protocolo (`EXC-AAAAMMDD-XXXXXX`), contagens e código de
   verificação SHA-256. O comprovante fica guardado em `plataforma_exclusoes`.

## Ações no painel da plataforma
- **Assinatura contratada:** libera tudo e cancela o somente leitura e a exclusão.
- **Estender piloto +30 dias,** ou **Iniciar piloto** numa empresa que estava como assinatura.
- **Somente leitura:** manual, com exclusão agendada para 30 dias depois.
- **Excluir dados:** imediato, por exemplo a pedido do cliente. Exige digitar o apelido da
  empresa e gera o mesmo comprovante.

Os prazos seguem o **termo de piloto** assinado com o cliente (veja os documentos jurídicos).
Os backups automáticos do provedor expiram no prazo de retenção dele, e isso está dito no
comprovante.
