# Avisos antecipados, comparecimento e presença na unidade

## O que muda

Um **aviso antecipado** é uma previsão ("amanhã vou faltar", "amanhã chego às 08:00"). Quem
precisa se organizar é o **setor**, não o RH. O RH só recebe o que **de fato aconteceu**, e
quem confirma é a **gestão**, que está lá no dia.

| Momento | O que acontece |
|---|---|
| Colaborador avisa | Aparece normalmente para a gestão validar (painel, Teams, e-mail). |
| Liderança aprova | **Nada vai para o RH ainda.** |
| Dia da ocorrência, 30 min depois do horário previsto (na falta, do início do turno) | Todos que podem validar aquela área e turno recebem no **Teams**, por **e-mail** e no painel a pergunta, por exemplo **"Iris veio trabalhar?"**. No painel, entra em **Pendentes › Confirmar com o RH**. |
| Alguém da gestão responde | **Aconteceu como avisado:** o oficial vai para o RH. **Horário diferente:** informa o horário real e o oficial sai com "previsto → real". **Não aconteceu:** cancela, e nada vai para o RH. O primeiro que responder resolve. |
| Ninguém respondeu no prazo de escalonamento | A pergunta **sobe** para coordenação, supervisão e gerência, com "[Sem resposta]". O oficial **nunca** sai sem confirmação. |

- Todos os e-mails para o RH respeitam o horário administrativo.
- A pergunta para a gestão sai a qualquer hora, porque a liderança trabalha em turno.
- O colaborador também é lembrado no dia, e pode informar como foi:
  - **"Vim trabalhar"** ou **horário real**: fica registrado como **declaração**, com de
    onde foi feita (precisa estar na unidade). Só vale depois que alguém da gestão conferir,
    para evitar que alguém declare algo que não aconteceu. O cartão da gestão mostra "O
    colaborador declarou…" e o botão "Confere".
  - **"Não fui trabalhar · confirmar falta"**: vale sozinho, porque é contra o interesse dele.
    O oficial vai para o RH. Pode ser feito de casa.
- A gestão sozinha sempre resolve, com ou sem declaração do colaborador.
- O e-mail "PREVISTO" para o RH vem desligado. Ele existe como opção em *Configurações ›
  Avisos antecipados*, para quem quiser.

## Presença na unidade (de onde foi confirmado)

Cada confirmação registra quem confirmou e de onde. Exemplo:

> Comparecimento de João Silva (crachá 139555) em 26/09 confirmado por Mariolan Rodrigues ·
> Líder · Biodiesel › Produção · Turno A, pelo celular/computador, dentro da unidade (a 120 m,
> precisão 15 m), rede da empresa, às 07:42

Conta como "na unidade" qualquer uma destas opções:

- **Quiosque cadastrado.** Em *Configurações › Presença na unidade › Quiosques cadastrados*,
  cadastre o tablet e abra **no próprio tablet** o link gerado (uma única vez). O modo
  quiosque comum, sem cadastro, **não** vale como presença.
- **GPS dentro da cerca.** Estando no meio da usina, clique em *Usar minha localização atual
  como centro* e defina o raio (padrão de 1.500 m).
- **Internet da empresa.** Informe os IPs ou faixas, por exemplo `177.10.20.30` ou
  `200.150.0.0/24`.

**Regras**

- **Colaborador:** só confirma se estiver na unidade (uma das três opções acima).
- **Liderança fora da unidade:** pode confirmar escrevendo um motivo. A confirmação fica
  marcada **em vermelho** ("Confirmado fora da unidade") no cartão e na auditoria.
- **Unidade não configurada:** sem cerca, sem IPs e sem quiosque, a confirmação é aceita, mas
  aparece como "presença não verificada".

**LGPD**

- A localização é lida uma única vez, no clique.
- Ficam guardados só a distância, a precisão, se estava dentro ou fora e o IP. As coordenadas
  nunca são gravadas.
- O termo do colaborador ganhou uma frase sobre isso, com versão nova. Todos aceitam de novo
  no próximo acesso.

## Agendamento recomendado

Para a pergunta à gestão, os lembretes e o oficial saírem na hora certa, rode a segunda parte de
`supabase/04_agendamentos_opcional.sql`. Ela chama a fila a cada 15 minutos pelo agendador do
Supabase.

Sem ela, a fila anda quando alguém abre o app ou o painel, ou às 07:05 pela rotina diária da
Vercel.
