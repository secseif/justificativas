# Unidades e link de cada empresa

## Link de cada empresa (apelido)
- Cada empresa-cliente tem o seu link: `/e/<apelido>` para os colaboradores e
  `/e/<apelido>/quiosque` para o tablet. Exemplo: `/e/barralcool`.
- O apelido é trocado no painel da plataforma (`/plataforma` › **Trocar apelido**) ou pela função
  `trocar_apelido_empresa('atual', 'novo')` no Supabase.
- **O link antigo continua funcionando:** ele redireciona para o novo e mantém o `?ativar=` do
  quiosque. Nenhum apelido pode ser usado por outra empresa, nem os antigos.

## Várias unidades por empresa
- Em **Administração › Unidades**, cadastre cada planta, filial ou escritório com:
  - nome;
  - centro e raio (padrão 1.500 m);
  - internet da unidade (IPs), opcional.
- Para marcar o centro, abra o cadastro no celular estando no meio da unidade e toque em
  **Usar minha localização atual como centro**.
- Em **Setores**, escolha a unidade de cada setor. Se uma área fica em outro lugar, escolha a
  unidade na própria **Área**.
- Em **Configurações › Quiosques**, cada tablet pode ser de uma unidade ou de "todas as unidades".

**Como a presença é conferida:**

| Situação | Qual unidade vale |
|---|---|
| A área da justificativa tem unidade própria | a unidade da área |
| Senão, o setor tem unidade | a unidade do setor |
| Setor sem unidade | qualquer unidade da empresa |
| A empresa ainda não tem unidades | o centro antigo das Configurações, se existir |

- Quiosque de outra unidade não vale.
- O registro diz em qual unidade foi, por exemplo: "dentro da unidade Escritório Cuiabá (a 120 m)".
- Quem já tinha o centro configurado ganhou uma "Unidade principal" com os mesmos dados, e todos
  os setores e quiosques foram ligados a ela.
