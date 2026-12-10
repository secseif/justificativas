# Envio de e-mails

Cada empresa escolhe em **Administração › Configurações › Envio de e-mails**:

| Forma | Precisa de | Observações |
|---|---|---|
| **Microsoft 365 via Graph** (recomendado para Outlook) | TI registra um aplicativo no Azure com a permissão **Mail.Send** (de aplicativo) e consentimento do administrador | Sem senha da caixa; aparece em "Itens enviados"; o segredo do aplicativo vence (6/12/24 meses) |
| **Caixa da empresa por SMTP** | TI liga o "SMTP autenticado" na caixa; senha (ou senha de aplicativo) | A Microsoft desliga por padrão o SMTP com senha no fim de 2026 (a TI ainda pode religar); limite ~30/min |
| **Serviço da plataforma (Resend)** | Domínio verificado no Resend (registros SPF/DKIM no DNS) | Remetente do domínio da empresa; o mais confiável contra spam |

Senhas e segredos ficam **cifrados** no banco com a variável `CHAVE_CRIPTO` (Vercel). Não troque essa variável depois de salvar senhas: elas precisariam ser digitadas de novo.

## Passo a passo do Graph (TI, uma vez)
1. portal.azure.com › Microsoft Entra ID › Registros de aplicativo › Novo registro ("Justificativas de Ponto", somente este diretório).
2. Copie o **ID do aplicativo (cliente)** e o **ID do diretório (locatário)**.
3. Certificados e segredos › Novo segredo do cliente › copie o **Valor**.
4. Permissões de API › Microsoft Graph › Permissões de aplicativo › **Mail.Send** › Conceder consentimento do administrador.
5. Recomendado: limitar à caixa que envia — `New-ApplicationAccessPolicy -AppId <ID> -PolicyScopeGroupId <caixa ou grupo> -AccessRight RestrictAccess -Description "Justificativas"`.
6. No sistema: preencher os dois IDs, o Valor e a caixa; "Enviar e-mail de teste".

E-mails da plataforma (alertas, contatos do site, suporte para o dono) continuam pelo Resend (`RESEND_API_KEY`, `EMAIL_REMETENTE`).
E-mails de login da gestão (convite, "Enviar link de acesso" e "esqueci minha senha") **saem pelo próprio sistema**, pela forma de envio da empresa (Graph, SMTP ou Resend). Não é preciso configurar o SMTP do Supabase.
O link aponta para `/painel/senha?k=…` e o token só é usado quando a pessoa toca em **Continuar** — assim os Links Seguros do Microsoft 365 (que abrem os links antes) não gastam o link. A validade segue **Authentication › Email › Email OTP Expiration** no Supabase (padrão 1 hora).
Donos da plataforma (SUPERADMIN_EMAILS) sem empresa recebem pelo Resend da plataforma.
