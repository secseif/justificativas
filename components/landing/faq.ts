// Perguntas frequentes da página de apresentação (também vão para o Google como FAQPage)
export const FAQ: { grupo: string; itens: [string, string][] }[] = [
  {
    grupo: 'Sobre o sistema',
    itens: [
      ['Isso substitui o relógio de ponto?', 'Não. O ponto continua no seu sistema atual. O Justificativas Digitais organiza a justificativa das ocorrências (atrasos, saídas, intervalos e faltas) e a aprovação, e entrega ao RH/DP pronta para lançar — por e-mail padronizado, extrato ou integração.'],
      ['O colaborador precisa usar o celular pessoal ou ter e-mail?', 'Não. Ele entra com crachá e PIN, pelo celular ou pelo quiosque (tablet) da portaria. E-mail e WhatsApp são opcionais, só para receber avisos.'],
      ['Precisa instalar alguma coisa?', 'Não. É um sistema web: funciona no navegador do computador e, no celular, pode ser “instalado” na tela inicial como um aplicativo, sem passar pela loja. Não precisa de servidor na empresa.'],
      ['Quem pode aprovar a justificativa de um colaborador?', 'Qualquer faixa acima dele no setor: líder do turno, analista, coordenador, supervisor, gerente ou diretor, conforme as regras que você definir. Quem decidir primeiro vale, e fica registrado com nome, cargo, área e turno.'],
      ['O líder pode aprovar a própria falta?', 'Não. Ninguém decide a própria justificativa. A de alguém da gestão só é vista e aprovada por quem está acima dele na hierarquia.'],
      ['Dá para aprovar várias de uma vez?', 'Sim. Na tela de pendências a liderança seleciona as justificativas e aprova todas de uma vez, ou recusa com um mesmo motivo. Cada uma passa pelas mesmas regras e registra quem aprovou.'],
      ['E se o colaborador vai se atrasar mas não sabe a que horas chega?', 'Ele marca “Ainda não sei que horas vou chegar”. A liderança aprova o motivo normalmente e o e-mail ao RH espera o horário real. Ao chegar, ele informa a hora: pelo quiosque ou dentro da unidade, vale na hora; de fora, a gestão confere. Se ele esquecer, recebe lembrete e a gestão é perguntada no fim do turno.'],
      ['Os e-mails podem sair do e-mail da nossa empresa?', 'Sim. A empresa escolhe: pela própria caixa do Microsoft 365 (pelo Microsoft Graph, sem senha, ou por SMTP), e os e-mails aparecem em Itens enviados; ou pelo serviço de envio da plataforma com o domínio da empresa verificado. Há um botão de teste que confere na hora se está funcionando.'],
      ['A gestão também recebe o acesso e o “esqueci minha senha” pelo e-mail da empresa?', 'Sim. O convite para criar a senha e o link de “esqueci minha senha” saem pela mesma forma de envio configurada pela empresa (Microsoft 365 ou domínio próprio). O link só é usado quando a pessoa toca em Continuar, então os filtros de segurança do e-mail, que abrem os links antes, não o invalidam. Vale uma vez e por pouco tempo.'],
      ['Como o gestor sabe o que precisa fazer quando abre o sistema?', 'A aba Pendentes é uma caixa de entrada organizada pela urgência: primeiro o que ele precisa confirmar para o e-mail ir ao RH, depois o que precisa aprovar e, por fim, os próximos dias. Cada cartão mostra no topo o próximo passo (precisa de você, aguardando o dia, e-mail agendado com dia e hora, concluído) e o selo Novo no que mudou desde a última visita.'],
      ['O que acontece quando a liderança recusa uma justificativa?', 'O sistema pergunta se tem certeza e pede o motivo (com os mais comuns a um toque). O colaborador recebe o motivo e o DP recebe um e-mail formal “RECUSADA”, com quem recusou. A liderança pode deixar uma observação interna que o colaborador não vê.'],
      ['O colaborador consegue consultar justificativas antigas?', 'Sim. O histórico abre sempre no mês atual (vira sozinho no dia 1º) e mostra também o que ainda está em andamento de meses anteriores. Para ver outro período, ele filtra por mês e por dia. Trocar de aba não recarrega nada, e o app abre na hora com o que já foi carregado.'],
      ['E quando o colaborador esquece de bater o ponto?', 'Ele toca em onde foi (chegada, intervalo, saída ou falta) e escolhe “Esqueci de bater…”. O app pede só a batida que faltou, já sugerindo o horário do turno. Se não lembrar a hora, vai o horário do turno e a liderança confere antes de ir para o RH. O e-mail diz exatamente a marcação a incluir no ponto.'],
      ['E se o colaborador marcar um horário que não combina com o turno dele?', 'O sistema confere na hora. Exemplo: turno B (15:00 às 23:20) marcando “chegada atrasada” às 07:50. O app avisa que isso é chegar antes do turno e sugere, com um toque, “chegada adiantada” com o motivo “Hora extra / convocação”. Se estiver mesmo certo, ele confirma e a liderança vê o selo “Fora do horário do turno” antes de aprovar.'],
      ['E se o colaborador avisar antes que vai faltar, mas vier?', 'O aviso antecipado é uma previsão. No dia, a gestão recebe a pergunta “ele veio trabalhar?”. Se veio, cancela e nada vai para o RH. Se faltou ou chegou em outro horário, o RH recebe o oficial com o que de fato aconteceu.'],
      ['Como vocês evitam que alguém confirme presença de casa?', 'Cada confirmação registra de onde foi feita: pelo quiosque cadastrado da portaria, dentro do raio da unidade ou pela rede da empresa. Quem está fora só confirma escrevendo o motivo, e isso aparece em vermelho para supervisão e RH.'],
      ['O sistema rastreia a localização do colaborador?', 'Não. A localização é lida uma única vez, no momento em que a pessoa toca em confirmar, e só a distância até a unidade fica guardada — nunca as coordenadas.'],
      ['Funciona com várias unidades ou filiais?', 'Sim. Cada unidade tem seu centro, raio e rede. Setores e áreas ficam ligados à unidade certa, e a empresa inteira fica num só painel, com o endereço próprio da empresa.'],
    ],
  },
  {
    grupo: 'Segurança e LGPD',
    itens: [
      ['Quem vê os atestados?', 'Só a liderança autorizada da área e o RH. Os arquivos ficam num armazenamento privado e abrem por links que expiram em minutos; cada abertura fica registrada na auditoria.'],
      ['Como a LGPD é atendida?', 'Termo de ciência para o colaborador e de confidencialidade para a gestão, com aceite registrado; acesso por área; mínimo de dados; o colaborador baixa os próprios dados e faz solicitações pelo app; apagamento automático após o prazo de retenção (padrão 5 anos, ajustável).'],
      ['E se alguém tentar usar o crachá de outra pessoa?', 'É preciso também o PIN pessoal, que é bloqueado após tentativas erradas. No autocadastro, a liderança confere a foto antes de liberar. Tudo fica na auditoria, com data, hora e IP.'],
      ['O que acontece com os dados se não continuarmos?', 'Ao fim do piloto sem assinatura, o sistema fica 30 dias em modo somente leitura para você exportar o que quiser. Depois, os dados são excluídos e você recebe um comprovante com protocolo.'],
    ],
  },
  {
    grupo: 'Contratação e suporte',
    itens: [
      ['Como funciona o piloto gratuito?', 'São 90 dias com a plataforma completa, a sua equipe e as suas regras, sem cartão de crédito. Começamos por uma área e expandimos se fizer sentido. Ao final, você decide se assina.'],
      ['Quanto custa depois do piloto?', 'A assinatura é por faixa de colaboradores ativos, com gestores ilimitados e suporte incluso. Enviamos a proposta depois de entender o tamanho da sua operação.'],
      ['Quanto tempo leva para implantar?', 'A primeira área fica pronta em poucos dias: cadastramos setores, turnos e lideranças e importamos os colaboradores por planilha. A expansão segue setor a setor.'],
      ['Integra com o nosso sistema de ponto?', 'Sim. Há API e webhooks prontos, e a exportação no layout do seu sistema de ponto (por exemplo, Senior) é configurada na implantação com os códigos do seu DP.'],
      ['Como é o suporte?', 'Pelo próprio sistema: a aba Suporte permite descrever o problema e colar prints, com protocolo, acompanhamento e resposta por e-mail. Além disso, o sistema se monitora 24 horas e nos alerta automaticamente se algo falhar.'],
      ['E se cair a internet?', 'A justificativa pode ser registrada depois, dentro do prazo definido pela empresa. Os dados ficam em nuvem, fora da sua infraestrutura.'],
    ],
  },
];
