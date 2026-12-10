'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, apiColab } from '@/components/cliente';
import { ASSUNTOS_SUPORTE, SITUACAO_CHAMADO, type ChamadoDetalhe, type ChamadoResumo } from '@/lib/suporte-comum';
import { SeletorImagens } from './SeletorImagens';
import { Conversa } from './Conversa';
import type { ImagemSel } from './imagens';

type Contato = { email: string; whatsapp: string; whatsappLink: string; horario: string; prazo: string };
type Item = ChamadoResumo & { meu?: boolean };
const TAG: Record<string, string> = { aberto: 'pendente', em_andamento: 'marca', resolvido: 'aprovado' };
const quando = (d: string) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Aba "Suporte": abrir chamado com prints, acompanhar e conversar com o suporte */
export function AbaSuporte({ como, token, aoMudarNovidades }: { como: 'gestao' | 'colaborador'; token?: string | null; aoMudarNovidades?: (n: number) => void }) {
  const chamar = useCallback(
    <T,>(rota: string, init?: { method?: string; body?: unknown }) => (como === 'gestao' ? api<T>(rota, init) : apiColab<T>(rota, { ...init, token })),
    [como, token]
  );
  const [lista, setLista] = useState<Item[] | null>(null);
  const [veEmpresa, setVeEmpresa] = useState(false);
  const [contato, setContato] = useState<Contato | null>(null);
  const [tela, setTela] = useState<'lista' | 'novo' | string>('lista');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const carregar = useCallback(async () => {
    const r = await chamar<{ chamados: Item[]; veEmpresa: boolean; contato: Contato }>('/api/suporte');
    if (!r.ok) return setMsg({ ok: false, t: r.j.erro || 'Não foi possível carregar.' });
    setLista(r.j.chamados);
    setVeEmpresa(r.j.veEmpresa);
    setContato(r.j.contato);
    aoMudarNovidades?.(r.j.chamados.filter((c) => c.novidade_cliente).length);
  }, [chamar, aoMudarNovidades]);
  useEffect(() => {
    carregar();
  }, [carregar]);

  if (tela === 'novo')
    return (
      <NovoChamado
        chamar={chamar}
        aoVoltar={() => setTela('lista')}
        aoCriar={(id, t) => { setMsg({ ok: true, t }); carregar(); setTela(id); }}
      />
    );
  if (tela !== 'lista') return <Detalhe id={tela} chamar={chamar} aoVoltar={() => { setTela('lista'); carregar(); }} />;

  return (
    <section className="coluna-gap" style={{ maxWidth: 760 }}>
      <div className="acoes" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0 }}>Suporte</h2>
        <button className="btn pequeno" onClick={() => { setMsg(null); setTela('novo'); }}>+ Novo chamado</button>
      </div>
      <p className="meta" style={{ margin: 0, fontSize: 13 }}>
        Descreva o problema e anexe prints: você recebe um protocolo e acompanha a resposta aqui e por e-mail.
        {contato && <> Atendimento: {contato.horario}. Prazo: {contato.prazo}.</>}
        {contato?.whatsappLink && <> Urgente? <a href={contato.whatsappLink} target="_blank" rel="noreferrer">WhatsApp do suporte</a>.</>}
      </p>
      {msg && <div className={`aviso ${msg.ok ? 'ok' : 'erro'}`}>{msg.t}</div>}
      {lista === null ? (
        <div className="meta">Carregando…</div>
      ) : lista.length === 0 ? (
        <div className="cartao vazio">Nenhum chamado ainda. Se algo não estiver funcionando, clique em <strong>Novo chamado</strong>.</div>
      ) : (
        <div className="lista-chamados">
          {veEmpresa && <div className="meta">Como administração, você vê os chamados de toda a empresa.</div>}
          {lista.map((c) => (
            <button key={c.id} className="cartao item-chamado" onClick={() => setTela(c.id)}>
              <div className="acoes" style={{ justifyContent: 'space-between' }}>
                <strong>{c.novidade_cliente && <span className="ponto-novo" aria-label="nova resposta" />}{c.assunto}</strong>
                <span className={`tag ${TAG[c.status]}`}>{SITUACAO_CHAMADO[c.status]}</span>
              </div>
              <span className="meta">
                {c.protocolo} · aberto em {quando(c.criado_em)} · última atividade {quando(c.ultima_atividade_em)}
                {veEmpresa && c.nome ? ` · ${c.nome}` : ''}
                {c.novidade_cliente ? ' · nova resposta do suporte' : ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

type Chamar = <T>(rota: string, init?: { method?: string; body?: unknown }) => Promise<{ ok: boolean; status: number; j: T & { erro?: string } }>;

function NovoChamado({ chamar, aoVoltar, aoCriar }: { chamar: Chamar; aoVoltar: () => void; aoCriar: (id: string, msg: string) => void }) {
  const [assunto, setAssunto] = useState(ASSUNTOS_SUPORTE[0]);
  const [mensagem, setMensagem] = useState('');
  const [imagens, setImagens] = useState<ImagemSel[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    const r = await chamar<{ id: string; mensagem: string }>('/api/suporte', { method: 'POST', body: { assunto, mensagem, imagens, pagina: location.pathname } });
    setEnviando(false);
    if (!r.ok) return setErro(r.j.erro || 'Não foi possível enviar.');
    aoCriar(r.j.id, r.j.mensagem);
  }

  return (
    <form onSubmit={enviar} className="coluna-gap" style={{ maxWidth: 760 }}>
      <div className="acoes"><button type="button" className="botao-link" onClick={aoVoltar}>← Meus chamados</button></div>
      <h2 style={{ margin: 0 }}>Novo chamado</h2>
      <label className="campo">Assunto
        <select value={assunto} onChange={(e) => setAssunto(e.target.value)}>{ASSUNTOS_SUPORTE.map((a) => <option key={a}>{a}</option>)}</select>
      </label>
      <label className="campo">O que aconteceu?
        <textarea rows={6} value={mensagem} onChange={(e) => setMensagem(e.target.value)} required minLength={10} maxLength={4000}
          placeholder="Conte o que você estava fazendo, o que esperava e o que apareceu. Ex.: ao aprovar a justificativa do João aparece “erro inesperado”." />
      </label>
      <SeletorImagens imagens={imagens} mudar={setImagens} />
      <p className="meta" style={{ margin: 0 }}>Enviamos junto a tela em que você está e o tipo de aparelho. Não inclua senhas nem dados de saúde nos prints.</p>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      <button className="btn" disabled={enviando}>{enviando ? 'Enviando…' : 'Abrir chamado'}</button>
    </form>
  );
}

function Detalhe({ id, chamar, aoVoltar }: { id: string; chamar: Chamar; aoVoltar: () => void }) {
  const [c, setC] = useState<ChamadoDetalhe | null>(null);
  const [pode, setPode] = useState(false);
  const [texto, setTexto] = useState('');
  const [imagens, setImagens] = useState<ImagemSel[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const r = await chamar<{ chamado: ChamadoDetalhe; podeResponder: boolean }>(`/api/suporte/${id}`);
    if (!r.ok) return setErro(r.j.erro || 'Chamado não encontrado.');
    setC(r.j.chamado);
    setPode(r.j.podeResponder);
  }, [chamar, id]);
  useEffect(() => {
    carregar();
  }, [carregar]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    const r = await chamar<{ chamado: ChamadoDetalhe; reaberto: boolean }>(`/api/suporte/${id}`, { method: 'POST', body: { mensagem: texto, imagens } });
    setEnviando(false);
    if (!r.ok) return setErro(r.j.erro || 'Não foi possível enviar.');
    setC(r.j.chamado);
    setTexto('');
    setImagens([]);
  }

  return (
    <section className="coluna-gap" style={{ maxWidth: 760 }}>
      <div className="acoes"><button type="button" className="botao-link" onClick={aoVoltar}>← Meus chamados</button></div>
      {!c ? (
        erro ? <div className="aviso erro">{erro}</div> : <div className="meta">Carregando…</div>
      ) : (
        <>
          <div className="acoes" style={{ justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ margin: 0 }}>{c.assunto}</h2>
              <span className="meta">{c.protocolo} · aberto em {quando(c.criado_em)}{c.nome ? ` por ${c.nome}` : ''}</span>
            </div>
            <span className={`tag ${TAG[c.status]}`}>{SITUACAO_CHAMADO[c.status]}</span>
          </div>
          <Conversa mensagens={c.mensagens} />
          {pode && (
            <form onSubmit={enviar} className="coluna-gap cartao">
              <label className="campo">{c.status === 'resolvido' ? 'Não resolveu? Escreva aqui e o chamado é reaberto.' : 'Responder ao suporte'}
                <textarea rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} />
              </label>
              <SeletorImagens imagens={imagens} mudar={setImagens} />
              {erro && <div className="aviso erro" role="alert">{erro}</div>}
              <button className="btn pequeno" style={{ alignSelf: 'flex-start' }} disabled={enviando || (!texto.trim() && !imagens.length)}>{enviando ? 'Enviando…' : 'Enviar'}</button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
