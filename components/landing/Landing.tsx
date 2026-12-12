import { SITE_URL, SISTEMA_URL, EMPRESA_PADRAO, CONTATO, PDF } from '@/lib/config';
import { Marca, Simbolo } from '@/components/landing/Marca';
import { Ic } from '@/components/landing/Icones';
import { TopoInterativo, Revelar } from '@/components/landing/Interacoes';
import { FormContato } from '@/components/landing/FormContato';
import { FAQ } from '@/components/landing/faq';

export const TITULO = 'Justificativas Digitais · Justificativa de ponto online para empresas com turnos';
export const DESCRICAO =
  'Atrasos, saídas antecipadas, intervalos e faltas: o colaborador registra pelo celular ou quiosque, a liderança certa aprova e o RH recebe tudo padronizado. Hierarquia, avisos antecipados confirmados no dia, presença na unidade, relatórios e LGPD. Piloto gratuito.';


const DORES = [
  { ic: 'papel', t: 'Papel que some', d: 'Formulário preenchido na portaria, assinado dias depois, perdido na gaveta ou ilegível na hora de lançar.' },
  { ic: 'whats', t: 'WhatsApp pessoal do líder', d: '"Amanhã vou chegar mais tarde" fica no celular de uma pessoa. Se ela sai de férias, ninguém sabe de nada.' },
  { ic: 'email', t: 'E-mail cada um de um jeito', d: 'Falta crachá, falta horário, falta quem aprovou. O RH devolve, pergunta de novo e digita tudo à mão.' },
  { ic: 'olho', t: 'Nenhum rastro', d: 'Quem autorizou? Quando? Ele veio mesmo? Na auditoria ou num processo trabalhista, não há como provar.' },
];

const PASSOS = [
  { t: 'O colaborador registra', d: 'Pelo celular, como um app, ou no tablet da portaria. Crachá + PIN, sem e-mail nem senha complicada.', ex: '“Saída antecipada · amanhã · 13:00 · consulta médica” — com foto do atestado.' },
  { t: 'A liderança certa aprova', d: 'Só quem responde por aquela área e turno vê. Aprova com um toque, ou várias de uma vez.', ex: 'Líder, analista, coordenação ou supervisão do setor. Parado? Sobe sozinho.' },
  { t: 'O RH recebe pronto', d: 'E-mail oficial padronizado, no horário administrativo, com quem aprovou e de onde confirmou.', ex: 'Data, nome, crachá, turno, horários, motivo e “aprovado por”.' },
  { t: 'A gestão decide com dados', d: 'Relatórios por turno, motivo e horário, custo das horas, recorrência e extratos em Excel/PDF.', ex: '“O turno A concentra 60% dos atrasos às 07h: é o ônibus.”' },
];

const PERFIS = [
  { tag: 'Colaborador', t: 'Registra em 1 minuto', l: ['Celular (instala como app) ou quiosque da portaria', 'Pede antes ou justifica depois, dentro do prazo', 'Anexa atestado por foto e acompanha o resultado', 'Vê quem aprovou; baixa os próprios dados (LGPD)', 'Autocadastro com validação da liderança'] },
  { tag: 'Liderança', t: 'Aprova sem perder tempo', l: ['Vê só a própria área e turno', 'Aprova ou recusa com um toque, ou em lote', 'Confirma no dia o que foi avisado antes', 'Indica substituto nas férias', 'Recebe no e-mail, Teams, WhatsApp ou celular'] },
  { tag: 'RH e DP', t: 'Recebe tudo padronizado', l: ['E-mail oficial igual, sempre completo', 'Só o que aconteceu de fato, conferido pela gestão', 'Cadastros, regras e importação por planilha', 'Auditoria completa e solicitações LGPD', 'API, webhooks e exportação para o ponto'] },
  { tag: 'Diretoria', t: 'Enxerga o todo', l: ['Visão de 12 meses e comparação entre setores', 'Custo estimado das horas fora da jornada', 'Alertas de recorrência antes que vire problema', 'Resumo diário por e-mail', 'Várias unidades na mesma empresa'] },
];

const RECURSOS: { ic: string; t: string; d: string; novo?: boolean }[] = [
  { ic: 'relogio', t: 'Opções prováveis por batida', d: 'Chegada, intervalo, saída ou falta: o app mostra as opções (atraso, hora extra, esqueci de bater) e sugere o horário do turno. Tempo fora e hora extra calculados sozinhos, inclusive na madrugada.', novo: true },
  { ic: 'camadas', t: 'Hierarquia de verdade', d: 'Líder < Analista < Coordenador < Supervisor < Gerente < Diretor. Ninguém aprova a própria justificativa; a da gestão só sobe.' },
  { ic: 'lote', t: 'Aprovação em lote e recusa formal', d: 'Aprove dezenas de pendências de uma vez. Recusar pede confirmação e motivo, e o DP recebe o e-mail formal “RECUSADA” com quem recusou.', novo: true },
  { ic: 'troca', t: 'Regras de 1 ou 2 etapas', d: 'Por setor, ocorrência e duração. Ex.: falta passa pelo líder e depois pela supervisão. Quem aprovou a 1ª não aprova a 2ª.' },
  { ic: 'subir', t: 'Nada fica parado', d: 'Pendência além do prazo sobe sozinha para coordenação e supervisão. Nas férias, o líder indica um substituto, registrado “em nome de”.' },
  { ic: 'relogio', t: 'Não sabe ou não lembra a hora', d: 'Vai se atrasar e não sabe quanto? Informa ao chegar. Esqueceu de bater e não lembra? Vai o horário do turno e a liderança confere antes de ir para o RH.', novo: true },
  { ic: 'sino', t: 'Aviso antecipado confirmado no dia', d: 'Avisou que faltaria? No dia, a gestão confirma o que aconteceu. O RH só recebe o real, com “previsto → real”.' },
  { ic: 'localizacao', t: 'Presença na unidade', d: 'Quiosque cadastrado, raio da unidade ou rede da empresa. Quem confirma de fora precisa justificar, e fica em vermelho.' },
  { ic: 'predio', t: 'Várias unidades', d: 'Cada planta com seu centro, raio e rede. Setor e área herdam a unidade certa.', novo: true },
  { ic: 'email', t: 'E-mail oficial ao RH', d: 'Formato único, em horário administrativo. Se algo falhar, o cartão mostra o motivo e o botão “Reenviar”.' },
  { ic: 'whats', t: 'Teams, WhatsApp e push', d: 'Cada pessoa escolhe como quer ser avisada. Canal do Teams por setor. Notificação no celular sem instalar nada.' },
  { ic: 'estrela', t: 'Resumo diário para gestores', d: 'Pendentes, escaladas, decididas ontem e avisos do dia, só para quem quer (gerência e diretoria por padrão).', novo: true },
  { ic: 'grafico', t: 'Relatórios que respondem', d: 'Turno × ocorrência, motivos, áreas, horário de pico, dia da semana, ranking e custo das horas.' },
  { ic: 'alerta', t: 'Alertas de recorrência', d: 'Quem passou de X ocorrências em Y dias aparece para a liderança, para uma conversa a tempo.' },
  { ic: 'planilha', t: 'Extratos Excel e PDF', d: 'Por empresa, setor, turno ou pessoa. Extrato mensal automático por e-mail no dia 1.' },
  { ic: 'tablet', t: 'Quiosque na portaria', d: 'Tablet com leitor de crachá, câmera ou teclado. Não guarda sessão: volta sozinho à tela inicial.' },
  { ic: 'foto', t: 'Autocadastro com foto', d: 'Colaborador novo se cadastra com o código da empresa; a liderança confere a foto e libera.' },
  { ic: 'suporte', t: 'Suporte dentro do sistema', d: 'Aba Suporte com prints (cole com Ctrl+V), protocolo, conversa e aviso quando respondemos.', novo: true },
  { ic: 'chave', t: 'Login com Microsoft 365', d: 'Gestão entra com a conta da empresa (ou Google). Verificação em duas etapas para RH e diretoria.' },
  { ic: 'mundo', t: 'Link com o nome da empresa', d: 'Cada cliente tem seu endereço (/e/sua-empresa) ou domínio próprio, com a sua marca e cor.' },
  { ic: 'camadas2', t: 'Configurável pela tela', d: 'Setores, áreas, turnos, motivos, prazos, horário administrativo, termos e retenção — sem depender de TI.' },
];

const SEGURANCA = [
  { ic: 'cadeado', t: 'Cada um vê só a sua área', d: 'Regras de acesso direto no banco de dados, por setor, área, turno e cargo — não só na tela.' },
  { ic: 'escudo', t: 'Duas etapas para perfis amplos', d: 'RH, diretoria e administração confirmam o login com código no celular.' },
  { ic: 'olho', t: 'Auditoria que não se apaga', d: 'Quem registrou, aprovou, abriu atestado ou exportou — com data, hora e IP. Nem o administrador altera.' },
  { ic: 'papel', t: 'Atestados protegidos', d: 'Arquivos privados, abertos por links que expiram em minutos. Cada abertura fica registrada.' },
  { ic: 'pessoas', t: 'LGPD na prática', d: 'Termo de ciência versionado, mínimo necessário, direitos do titular pelo app e fila de solicitações para o RH.' },
  { ic: 'lixeira', t: 'Retenção e exclusão', d: 'Apagamento automático após o prazo (padrão 5 anos). Encerrou o contrato? Exclusão com comprovante e protocolo.' },
];

const ICONE_WHATS = (
  <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M16 3.2A12.7 12.7 0 0 0 5.1 22.6L3.3 28.8l6.4-1.7A12.8 12.8 0 1 0 16 3.2zm0 23.2c-2 0-3.9-.5-5.5-1.5l-.4-.2-3.8 1 1-3.7-.3-.4A10.5 10.5 0 1 1 16 26.4zm5.8-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2l-1 1.2c-.2.2-.4.2-.7.1a8.6 8.6 0 0 1-4.3-3.7c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.1 1.1-1.1 2.7s1.2 3.1 1.3 3.3c.2.2 2.3 3.5 5.5 4.9 2 .9 2.8.9 3.8.8.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5l-.7-.4z" /></svg>
);

export function Landing() {
  const sup = CONTATO;
  const base = SITE_URL;
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Justificativas Digitais',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, Android, iOS',
      description: DESCRICAO,
      url: base || undefined,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL', description: 'Piloto gratuito de 90 dias' },
      inLanguage: 'pt-BR',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.flatMap((g) => g.itens).map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ];

  return (
    <div className="lp">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Revelar />

      {/* ---------- TOPO ---------- */}
      <header className="lp-topo">
        <div className="lp-cont">
          <Marca />
          <nav className="lp-menu" aria-label="Seções">
            <a href="#como-funciona">Como funciona</a>
            <a href="#recursos">Recursos</a>
            <a href="#seguranca">Segurança</a>
            <a href="#implantacao">Implantação</a>
            <a href="#perguntas">Perguntas</a>
          </nav>
          <div className="acoes">
            <TopoInterativo empresaPadrao={EMPRESA_PADRAO} sistema={SISTEMA_URL} />
            <a className="lp-btn prim peq" href="#contato">Piloto grátis</a>
          </div>
        </div>
      </header>

      <main>
        {/* ---------- HERÓI ---------- */}
        <section className="lp-heroi">
          <div className="lp-cont">
            <div className="grade">
              <div>
                <div className="lp-olho">Para indústrias e empresas com turnos</div>
                <h1>Justificativa de ponto <em>sem papel</em>, sem WhatsApp e sem retrabalho.</h1>
                <p className="lp-sub">O colaborador registra em 1 minuto pelo celular ou pelo quiosque da portaria, a liderança certa aprova com um toque e o RH recebe tudo padronizado — com rastreabilidade de ponta a ponta e LGPD desde o projeto.</p>
                <div className="ctas">
                  <a className="lp-btn prim" href="#contato">Começar piloto gratuito <Ic n="seta" /></a>
                  <a className="lp-btn cont" href={PDF} download><Ic n="download" /> Baixar apresentação (PDF)</a>
                </div>
                <div className="lp-selos">
                  <span><Ic n="check" /> 90 dias grátis, sem cartão</span>
                  <span><Ic n="check" /> Sem instalar nada</span>
                  <span><Ic n="check" /> Funciona em qualquer celular</span>
                </div>
              </div>
              <div className="lp-palco" aria-hidden="true">
                <div className="lp-note">
                  <div className="barra"><i /><i /><i /></div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/landing/painel-pendentes.jpg" alt="" width={1400} height={1223} fetchPriority="high" />
                </div>
                <div className="lp-fone">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/landing/cel-nova.jpg" alt="" width={520} height={1254} />
                </div>
                <div className="lp-bolha b1"><span className="ic" style={{ background: '#e3efec', color: '#0f5f55' }}><Ic n="check" /></span><span><b>Aprovado por Rafael</b>Líder · Produção · Turno A · 07:42</span></div>
                <div className="lp-bolha b2"><span className="ic" style={{ background: '#fdf1d8', color: '#b86a12' }}><Ic n="email" /></span><span><b>E-mail oficial ao RH</b>no horário administrativo</span></div>
              </div>
            </div>
            <div className="lp-numeros rv">
              <div><b>≈ 1 min</b><span>para o colaborador registrar, com foto do atestado</span></div>
              <div><b>1 toque</b><span>para a liderança aprovar — ou dezenas de uma vez</span></div>
              <div><b>100%</b><span>das justificativas com quem aprovou, quando e de onde</span></div>
              <div><b>600 mil</b><span>justificativas no teste de carga, com telas em milissegundos</span></div>
            </div>
          </div>
        </section>

        {/* ---------- DORES ---------- */}
        <section className="lp-sec cinza">
          <div className="lp-cont">
            <div className="lp-cab rv">
              <div className="lp-olho">O problema</div>
              <h2>Hoje, justificar um atraso depende de sorte.</h2>
              <p className="lp-sub">E o RH só descobre o que aconteceu quando a informação chega — se chegar.</p>
            </div>
            <div className="lp-dores">
              {DORES.map((d) => (
                <div key={d.t} className="lp-dor rv"><div className="ic"><Ic n={d.ic} /></div><h3>{d.t}</h3><p>{d.d}</p></div>
              ))}
            </div>
            <div className="lp-virada rv">
              <Simbolo tamanho={44} />
              <p><b>Com o Justificativas Digitais</b>, cada ocorrência segue um caminho único: quem registrou, quem aprovou (nome, cargo, área e turno), quando, de onde, e o e-mail que o RH recebeu. Nada se perde, nada precisa ser digitado de novo.</p>
            </div>
          </div>
        </section>

        {/* ---------- COMO FUNCIONA ---------- */}
        <section className="lp-sec" id="como-funciona">
          <div className="lp-cont">
            <div className="lp-cab centro rv">
              <div className="lp-olho">Como funciona</div>
              <h2>Do celular do colaborador ao e-mail do RH, em quatro passos.</h2>
            </div>
            <div className="lp-passos">
              {PASSOS.map((p) => (
                <div key={p.t} className="lp-passo rv"><div className="n" /><h3>{p.t}</h3><p>{p.d}</p><div className="ex">{p.ex}</div></div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- PERFIS ---------- */}
        <section className="lp-sec" style={{ paddingTop: 0 }}>
          <div className="lp-cont">
            <div className="lp-cab rv">
              <div className="lp-olho">Para cada pessoa</div>
              <h2>Simples para quem registra. Completo para quem decide.</h2>
            </div>
            <div className="lp-perfis">
              {PERFIS.map((p) => (
                <div key={p.tag} className="lp-perfil rv"><span className="tag">{p.tag}</span><h3>{p.t}</h3><ul className="lp-lista">{p.l.map((x) => <li key={x}>{x}</li>)}</ul></div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- DESTAQUES ---------- */}
        <section className="lp-sec cinza">
          <div className="lp-cont">
            <div className="lp-dest rv">
              <div className="txt">
                <div className="lp-olho">Aprovação</div>
                <h2>A liderança certa, na hora certa — e em lote.</h2>
                <p className="lp-sub">A justificativa do colaborador pode ser validada por qualquer faixa acima dele no setor. A de alguém da gestão só sobe na escada. O que fica parado escala sozinho.</p>
                <ul className="lp-lista">
                  <li>Aprovar dezenas de uma vez; recusa em lote com um motivo só</li>
                  <li>Regras de 1 ou 2 etapas por setor, ocorrência e duração</li>
                  <li>“Aprovado por Rafael Tavares · Líder · Produção · Turno A”, em todo lugar</li>
                  <li>Substituto nas férias e contador de pendências em tempo real</li>
                </ul>
              </div>
              <div className="lp-quadro">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/landing/lote.jpg" alt="Tela de pendências com várias justificativas selecionadas e o botão Aprovar selecionadas" width={1300} height={693} loading="lazy" />
              </div>
            </div>

            <div className="lp-dest inv rv">
              <div className="txt">
                <div className="lp-olho">Aviso antecipado + presença</div>
                <h2>“Amanhã vou faltar.” E no dia, ele faltou mesmo?</h2>
                <p className="lp-sub">O aviso vira uma previsão para o setor se organizar. No dia, a gestão confirma o que aconteceu, e só então o RH recebe o oficial, com “previsto → real”.</p>
                <ul className="lp-lista">
                  <li>Pergunta automática para a gestão 30 min após o horário previsto</li>
                  <li>O que o colaborador declara a favor dele precisa de conferência</li>
                  <li>Presença comprovada por quiosque, raio da unidade ou rede da empresa</li>
                  <li>Confirmou de casa? Só com motivo, e aparece em vermelho</li>
                </ul>
              </div>
              <div className="lp-quadro">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/landing/previsto-real.jpg" alt="Cartão com horário previsto e horário real confirmado pela gestão dentro da unidade" width={784} height={696} loading="lazy" style={{ width: '78%' }} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="sobre" src="/landing/fora-unidade.jpg" alt="Cartão marcado como confirmado fora da unidade, com o motivo" width={784} height={764} loading="lazy" />
              </div>
            </div>

            <div className="lp-dest rv">
              <div className="txt">
                <div className="lp-olho">Gestão</div>
                <h2>Números que viram decisão.</h2>
                <p className="lp-sub">Qual turno mais atrasa, por quê, em que horário e quanto isso custa. Tudo respeitando a área de cada gestor.</p>
                <ul className="lp-lista">
                  <li>Mapa de calor turno × ocorrência, motivos, áreas e horário de pico</li>
                  <li>Custo estimado das horas fora da jornada</li>
                  <li>Visão de 12 meses e comparação justa entre setores</li>
                  <li>Extratos em Excel e PDF; resumo diário por e-mail</li>
                </ul>
              </div>
              <div className="lp-quadro">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/landing/relatorios.jpg" alt="Relatórios com totais, custo estimado, mapa de calor por turno e motivos mais apresentados" width={1400} height={1500} loading="lazy" />
              </div>
            </div>

            <div className="lp-dest inv rv">
              <div className="txt">
                <div className="lp-olho">No chão de fábrica</div>
                <h2>Para quem tem celular e para quem não tem.</h2>
                <p className="lp-sub">No celular, funciona como um aplicativo — sem loja, sem instalação. Na portaria, um tablet vira quiosque com leitor de crachá.</p>
                <ul className="lp-lista">
                  <li>Crachá + PIN pessoal; bloqueio após tentativas erradas</li>
                  <li>Foto do atestado reduzida no aparelho, para economizar internet</li>
                  <li>Autocadastro com código da empresa e validação pela liderança</li>
                  <li>Histórico com quem aprovou, anexar depois ou cancelar</li>
                </ul>
              </div>
              <div className="lp-quadro cel">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/landing/cel-historico.jpg" alt="Histórico do colaborador no celular" width={520} height={1125} loading="lazy" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/landing/cel-confirmar.jpg" alt="Colaborador confirmando o horário real no dia do aviso" width={520} height={1118} loading="lazy" />
              </div>
            </div>
          </div>
        </section>

        {/* ---------- RECURSOS ---------- */}
        <section className="lp-sec" id="recursos">
          <div className="lp-cont">
            <div className="lp-cab centro rv">
              <div className="lp-olho">Tudo o que vem incluso</div>
              <h2>Uma plataforma completa, sem módulos à parte.</h2>
              <p className="lp-sub">Todos os recursos estão disponíveis desde o piloto.</p>
            </div>
            <div className="lp-recursos rv">
              {RECURSOS.map((r) => (
                <div key={r.t} className="lp-rec"><div className="ic"><Ic n={r.ic} /></div><h3>{r.t}{r.novo && <span className="novo">novo</span>}</h3><p>{r.d}</p></div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- SEGURANÇA ---------- */}
        <section className="lp-sec lp-escura" id="seguranca">
          <div className="lp-cont">
            <div className="lp-cab rv">
              <div className="lp-olho">Segurança e LGPD</div>
              <h2 style={{ color: '#fff' }}>Atestado é dado de saúde. Tratamos como tal.</h2>
              <p className="lp-sub">Justificativas envolvem dados sensíveis. A proteção está no projeto, não num anexo do contrato.</p>
            </div>
            <div className="lp-seg">
              {SEGURANCA.map((s) => (
                <div key={s.t} className="rv"><Ic n={s.ic} /><h3>{s.t}</h3><p>{s.d}</p></div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- CONFIABILIDADE E SUPORTE ---------- */}
        <section className="lp-sec cinza">
          <div className="lp-cont lp-conf">
            <div className="rv">
              <div className="lp-olho">Confiabilidade e suporte</div>
              <h2>A gente fica sabendo do problema antes de você.</h2>
              <p className="lp-sub">O sistema se monitora o tempo todo. Se algo falha — um e-mail que não saiu, uma rotina que parou — nossa equipe é alertada na hora.</p>
              <div className="lp-medidas">
                <div><b>24 h</b><span>verificação de saúde a cada 15 minutos, com alerta automático</span></div>
                <div><b>454</b><span>testes automáticos a cada nova versão</span></div>
                <div><b>600 mil</b><span>justificativas no teste de carga (10 empresas de 1.000 pessoas)</span></div>
                <div><b>&lt; 0,3 s</b><span>com 50 gestores abrindo o painel ao mesmo tempo</span></div>
              </div>
            </div>
            <div className="lp-card-conf rv">
              <h3>Suporte dentro do sistema</h3>
              <ul className="lp-lista">
                <li>Aba <b>Suporte</b> para gestão e colaboradores: descreva e cole o print (Ctrl+V)</li>
                <li>Protocolo, acompanhamento e conversa no próprio chamado</li>
                <li>Aviso por e-mail quando respondemos; responder reabre o chamado</li>
                <li>Página de ajuda com perguntas frequentes por perfil</li>
                <li>{sup.prazo.charAt(0).toUpperCase() + sup.prazo.slice(1)}</li>
              </ul>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/landing/suporte.jpg" alt="Chamado de suporte com o print enviado pelo gestor e a resposta da equipe" width={1300} height={914} loading="lazy" style={{ marginTop: 22, borderRadius: 12, border: '1px solid var(--linha)' }} />
            </div>
          </div>
        </section>

        {/* ---------- INTEGRAÇÕES ---------- */}
        <section className="lp-sec" style={{ paddingBottom: 40 }}>
          <div className="lp-cont">
            <div className="lp-cab centro rv">
              <div className="lp-olho">Integrações</div>
              <h2>Conversa com as ferramentas que você já usa.</h2>
            </div>
            <div className="lp-integ rv">
              {['Microsoft Teams', 'WhatsApp Business', 'Microsoft 365 (login)', 'Google Workspace (login)', 'E-mail do RH/DP', 'Notificações no celular', 'Planilha (importação)', 'API REST com chaves', 'Webhooks', 'Sistema de ponto (ex.: Senior) *'].map((x) => (
                <span key={x}><i />{x}</span>
              ))}
            </div>
            <p className="rv" style={{ textAlign: 'center', fontSize: 14, color: 'var(--tinta-3)', marginTop: 18 }}>* A exportação no layout do seu sistema de ponto é configurada na implantação, com os códigos do seu DP.</p>
          </div>
        </section>

        {/* ---------- IMPLANTAÇÃO ---------- */}
        <section className="lp-sec" id="implantacao">
          <div className="lp-cont">
            <div className="lp-cab rv">
              <div className="lp-olho">Implantação</div>
              <h2>No ar em dias, não em meses.</h2>
              <p className="lp-sub">Não precisa de servidor, instalação nem equipe de TI dedicada. A gente configura junto com você.</p>
            </div>
            <div className="lp-linha-tempo">
              <div className="lp-etapa rv"><small>Semana 1</small><h3>Configuração</h3><p>Setores, turnos, motivos, lideranças e unidades. Importação da lista de colaboradores por planilha.</p></div>
              <div className="lp-etapa rv"><small>Semanas 2 a 4</small><h3>Piloto em uma área</h3><p>Um setor e seus turnos usando de verdade. Ajustamos prazos, regras e textos com a liderança e o DP.</p></div>
              <div className="lp-etapa rv"><small>Mês 2</small><h3>Expansão</h3><p>Setor a setor, com quiosques na portaria e canais do Teams. Treinamento curto para a liderança.</p></div>
              <div className="lp-etapa rv"><small>Mês 3</small><h3>Integração</h3><p>Exportação para o sistema de ponto e, se quiser, login com Microsoft 365 e WhatsApp oficial.</p></div>
            </div>
          </div>
        </section>

        {/* ---------- PLANOS ---------- */}
        <section className="lp-sec cinza" id="planos">
          <div className="lp-cont">
            <div className="lp-cab centro rv">
              <div className="lp-olho">Planos</div>
              <h2>Comece grátis. Continue se fizer sentido.</h2>
              <p className="lp-sub">Sem cobrança por gestor. Suporte, atualizações e monitoramento inclusos em todos os planos.</p>
            </div>
            <div className="lp-planos">
              <div className="lp-plano destaque rv">
                <span className="selo">Recomendado para começar</span>
                <h3 style={{ color: '#fff' }}>Piloto gratuito</h3>
                <div className="preco">R$ 0 <small>por 90 dias</small></div>
                <p>A plataforma completa, com a sua equipe, os seus turnos e as suas regras.</p>
                <ul className="lp-lista"><li>Todos os recursos, sem limitação de telas</li><li>Configuração assistida</li><li>Sem cartão e sem fidelidade</li><li>Ao final, você decide: assina ou encerramos com comprovante</li></ul>
                <a className="lp-btn amb" href="#contato">Quero o piloto</a>
              </div>
              <div className="lp-plano rv">
                <h3>Assinatura</h3>
                <div className="preco" style={{ fontSize: 24 }}>Por colaborador ativo</div>
                <p>Preço por faixa de colaboradores, com gestores ilimitados.</p>
                <ul className="lp-lista"><li>Tudo do piloto</li><li>Suporte com protocolo e prazo</li><li>Backups e monitoramento 24 h</li><li>Novas funções sem custo extra</li></ul>
                <a className="lp-btn cont" href="#contato">Pedir proposta</a>
              </div>
              <div className="lp-plano rv">
                <h3>Grandes operações</h3>
                <div className="preco" style={{ fontSize: 24 }}>Sob medida</div>
                <p>Várias unidades, integrações e exigências de segurança da sua TI.</p>
                <ul className="lp-lista"><li>Várias plantas e domínio próprio</li><li>Login com Microsoft 365 / Google</li><li>Integração com o sistema de ponto</li><li>Contrato e termos de tratamento de dados (LGPD)</li></ul>
                <a className="lp-btn cont" href="#contato">Falar com a equipe</a>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- PERGUNTAS ---------- */}
        <section className="lp-sec" id="perguntas">
          <div className="lp-cont">
            <div className="lp-cab centro rv">
              <div className="lp-olho">Perguntas frequentes</div>
              <h2>O que as empresas perguntam antes de começar.</h2>
            </div>
            <div className="lp-faq">
              {FAQ.map((g) => (
                <div key={g.grupo} style={{ display: 'contents' }}>
                  <div className="lp-faq-grupo">{g.grupo}</div>
                  {g.itens.map(([q, a]) => (
                    <details key={q} className="rv"><summary>{q}</summary><div className="resp">{a}</div></details>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- PDF ---------- */}
        <section className="lp-sec" style={{ paddingTop: 0 }}>
          <div className="lp-cont">
            <div className="lp-pdf rv">
              <div className="lp-capa-pdf" aria-hidden="true"><Simbolo tamanho={26} />Justificativas de ponto, digitais.<small>Apresentação completa</small></div>
              <div>
                <h3 style={{ fontSize: 22 }}>Apresentação completa em PDF</h3>
                <p style={{ color: 'var(--tinta-2)', marginTop: 6 }}>Cada tela do sistema, perfil por perfil: colaborador, liderança, RH e diretoria, avisos, presença na unidade, relatórios, segurança, suporte, implantação e perguntas frequentes. Ótimo para levar à diretoria ou ao jurídico.</p>
              </div>
              <a className="lp-btn prim" href={PDF} download><Ic n="download" /> Baixar PDF</a>
            </div>
          </div>
        </section>

        {/* ---------- CONTATO ---------- */}
        <section className="lp-sec" id="contato" style={{ paddingTop: 0 }}>
          <div className="lp-cont">
            <div className="lp-final">
              <div>
                <div className="lp-olho" style={{ color: 'var(--marca-viva)' }}>Piloto gratuito de 90 dias</div>
                <h2>Vamos colocar a sua primeira área no ar?</h2>
                <p className="lp-sub">Conte um pouco sobre a sua operação. Respondemos em até 1 dia útil com uma demonstração e o plano de piloto.</p>
                <div className="contatos">
                  {sup.whatsappLink && <a href={sup.whatsappLink} target="_blank" rel="noreferrer"><Ic n="whats" /> WhatsApp: +{sup.whatsapp}</a>}
                  {sup.email && <a href={`mailto:${sup.email}`}><Ic n="email" /> {sup.email}</a>}
                  <a href={PDF} download><Ic n="download" /> Baixar a apresentação (PDF)</a>
                </div>
              </div>
              <FormContato pdf={PDF} sistema={SISTEMA_URL} whatsappLink={sup.whatsappLink} />
            </div>
          </div>
        </section>
      </main>

      {/* ---------- RODAPÉ ---------- */}
      <footer className="lp-rodape">
        <div className="lp-cont">
          <div className="grade">
            <div>
              <Marca branca />
              <p style={{ marginTop: 16, maxWidth: 320 }}>Justificativas de ponto online para empresas com turnos: registro, aprovação, avisos, relatórios e LGPD.</p>
            </div>
            <div><h4>Produto</h4><a href="#como-funciona">Como funciona</a><a href="#recursos">Recursos</a><a href="#seguranca">Segurança</a><a href="#planos">Planos</a><a href={PDF} download>Apresentação (PDF)</a></div>
            <div><h4>Acesso</h4><a href={`${SISTEMA_URL}/painel`}>Painel da gestão</a><a href={`${SISTEMA_URL}/ajuda`}>Ajuda e suporte</a><a href="#contato">Falar com a equipe</a></div>
            <div><h4>Legal</h4><a href={`${SISTEMA_URL}/privacidade`}>Privacidade</a><a href={`${SISTEMA_URL}/termos`}>Termos de uso</a></div>
          </div>
          <div className="fim"><span>© {new Date().getFullYear()} Justificativas Digitais. Todos os direitos reservados.</span><span>Telas com dados fictícios de demonstração.</span></div>
        </div>
      </footer>
      {sup.whatsappLink && <a className="lp-whats" href={sup.whatsappLink} target="_blank" rel="noreferrer" aria-label="Falar pelo WhatsApp">{ICONE_WHATS}</a>}
    </div>
  );
}
