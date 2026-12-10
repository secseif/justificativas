import { contatoSuporte } from '@/lib/suporte';
import { RelatarProblema } from '@/components/RelatarProblema';

export const metadata = { title: 'Ajuda e suporte · Justificativas' };
export const dynamic = 'force-dynamic';

type Faq = [string, string];

const COLABORADOR: Faq[] = [
  ['Como envio uma justificativa?', 'Abra o link da sua empresa (ou o quiosque da portaria), entre com crachá e PIN, escolha o tipo (atraso, saída antecipada, intervalo, falta), a data, o horário e o motivo. Se o motivo pedir comprovante, anexe a foto do documento.'],
  ['Esqueci meu PIN.', 'Peça para sua liderança ou o RH liberar um novo PIN. No próximo acesso, você confirma sua data de nascimento e cria o PIN novo.'],
  ['Posso avisar antes que vou faltar ou chegar atrasado?', 'Sim. Envie o aviso antecipado. No dia, sua liderança confirma se aconteceu como avisado; se o horário real for diferente, você ou a liderança informam o horário registrado no ponto.'],
  ['Vou chegar atrasado e não sei a que horas. E agora?', 'Em “Chegada atrasada”, marque “Ainda não sei que horas vou chegar”. Sua liderança aprova o motivo. Quando chegar, abra o Histórico e toque em “Cheguei · informar horário”: pelo quiosque ou dentro da unidade, vale na hora.'],
  ['Apareceu “Esse horário não combina com o seu turno”. O que faço?', 'O sistema confere o horário com o seu turno. Se você veio antes do turno (hora extra, convocação), toque em “Mudar para chegada adiantada”: o motivo já fica como hora extra. Se o horário estiver certo mesmo, toque em “Está certo, manter assim”; sua liderança vai conferir.'],
  ['Esqueci de bater o ponto. Como justifico?', 'Escolha onde foi (Chegada, Intervalo, Saída ou Falta) e toque em “Esqueci de bater…”. Informe a hora em que bateu, ou deveria ter batido. Se não lembrar, marque “Não lembro o horário”: vai o horário do seu turno e sua liderança confere antes de ir para o RH.'],
  ['Qual a diferença entre “Intervalo” e “Saí no meio do expediente”?', 'Intervalo é o almoço ou a janta: só conta o que passou do normal do seu turno. “Saí no meio do expediente” é sair para consulta, banco ou documentos: conta todo o tempo fora.'],
  ['Como sei se foi aprovada?', 'Na aba Histórico aparece a situação de cada justificativa, quem aprovou e quando. Se você cadastrou e-mail ou WhatsApp, também recebe o aviso.'],
  ['Pedem minha localização. Por quê?', 'Só ao confirmar comparecimento, para comprovar que você estava na unidade. A localização é lida uma única vez; guardamos só a distância até a unidade, nunca as coordenadas.'],
];

const GESTAO: Faq[] = [
  ['Onde vejo o que preciso aprovar?', 'No painel de gestão, aba Pendentes. O número ao lado mostra quantas estão aguardando você. Você pode selecionar várias e aprovar ou recusar de uma vez.'],
  ['Como recuso uma justificativa?', 'Toque em Recusar, confirme e escolha o motivo (ou escreva). O colaborador recebe o motivo e o DP recebe um e-mail formal “RECUSADA”, com quem recusou. Se quiser, escreva uma observação interna: só o DP e a gestão veem.'],
  ['Aprovei e o e-mail ainda não chegou ao RH. É erro?', 'Não necessariamente: o e-mail oficial só sai em horário administrativo e, no aviso antecipado, só depois da confirmação do dia. O cartão mostra "agendado" e o horário previsto. Se houver falha, o cartão mostra o motivo em vermelho e o botão "Reenviar e-mail".'],
  ['Vou sair de férias. Quem aprova por mim?', 'Em Minha conta › Férias e ausências, escolha o substituto e o período. Ele passa a ver e aprovar a sua área nesse período, e tudo fica registrado com o nome dele.'],
  ['Uma pendência ficou parada. O que acontece?', 'Depois do prazo definido pela empresa, ela sobe para o nível seguinte (coordenação/supervisão), que passa a poder aprovar.'],
  ['Como exporto os dados para o ponto/folha?', 'Em Relatórios, escolha o período e gere o extrato do setor, turno ou colaborador. Ele abre em outra aba para baixar em Excel ou salvar em PDF. No dia 1 de cada mês o extrato do mês anterior também vai por e-mail.'],
];

const RH: Faq[] = [
  ['Como cadastro colaboradores em massa?', 'Administração › Importar planilha. Baixe o modelo, preencha e envie. Linhas com erro aparecem apontadas para você corrigir.'],
  ['Como configuro unidades e quiosques?', 'Administração › Unidades (centro e raio de cada planta) e Configurações › Presença na unidade › Quiosques (gera o link de ativação do tablet da portaria).'],
  ['Quem recebe os avisos de cada justificativa?', 'Justificativas de colaboradores avisam liderança, analista, coordenação e supervisão do setor. Gerência e diretoria recebem as da gestão e o resumo diário.'],
  ['Onde vejo quem aprovou e de onde confirmou?', 'Cada cartão mostra quem enviou, quem aprovou e como a presença foi comprovada. A trilha completa fica em Administração › Auditoria.'],
];

function Lista({ itens }: { itens: Faq[] }) {
  return (
    <div className="coluna-gap" style={{ gap: 8 }}>
      {itens.map(([p, r]) => (
        <details key={p} className="cartao" style={{ gap: 6 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{p}</summary>
          <p style={{ margin: 0 }}>{r}</p>
        </details>
      ))}
    </div>
  );
}

export default function Ajuda() {
  const c = contatoSuporte();
  return (
    <main className="documento">
      <h1>Ajuda e suporte</h1>
      <p>Encontre respostas rápidas abaixo. Se não resolver, abra um chamado com prints do problema: você recebe um protocolo e a resposta por e-mail. Quem já usa o sistema acompanha e conversa com o suporte na aba <strong>Suporte</strong>.</p>

      <div className="cartao" style={{ margin: '16px 0' }}>
        <strong>Fale com o suporte</strong>
        <div>
          {c.email && <>E-mail: <a href={`mailto:${c.email}`}>{c.email}</a><br /></>}
          {c.whatsappLink && <>WhatsApp: <a href={c.whatsappLink} target="_blank" rel="noreferrer">+{c.whatsapp}</a><br /></>}
          Atendimento: {c.horario}<br />
          Prazo: {c.prazo}
        </div>
        <RelatarProblema como="publico" botao="Abrir um chamado" />
      </div>

      <h2>Colaboradores</h2>
      <Lista itens={COLABORADOR} />
      <h2>Liderança e gestão</h2>
      <Lista itens={GESTAO} />
      <h2>RH e administração</h2>
      <Lista itens={RH} />

      <p className="meta" style={{ marginTop: 24 }}>
        <a href="/privacidade">Política de privacidade</a> · <a href="/termos">Termos de uso</a> · <a href="/painel">Painel de gestão</a>
      </p>
    </main>
  );
}
