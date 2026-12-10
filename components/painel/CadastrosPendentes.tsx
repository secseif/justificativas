'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../cliente';
import Modal from '../Modal';

type Cad = {
  id: string; nome: string; cracha: string; email: string | null; telefone: string | null; nascimento: string | null;
  setor: string; area: string | null; turno: string; criado_em: string; foto: string | null;
};

const fmt = (d: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
const iniciais = (n: string) => n.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

/** Novos colaboradores que se cadastraram sozinhos e aguardam validação */
export default function CadastrosPendentes({ versao }: { versao: number }) {
  const [lista, setLista] = useState<Cad[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [recusando, setRecusando] = useState<Cad | null>(null);
  const [motivo, setMotivo] = useState('');
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro' | 'info'; texto: string } | null>(null);

  const carregar = useCallback(async () => {
    const r = await api<{ cadastros: Cad[] }>('/api/cadastros');
    if (r.ok) setLista(r.j.cadastros);
  }, []);
  useEffect(() => { carregar(); }, [carregar, versao]);

  async function decidir(c: Cad, decisao: 'aprovado' | 'recusado', m = '') {
    setOcupado(c.id);
    setMsg(null);
    const r = await api('/api/cadastros', { method: 'POST', body: { id: c.id, decisao, motivo: m } });
    setOcupado(null);
    if (!r.ok) setMsg({ tipo: 'erro', texto: r.j.erro || 'Não foi possível concluir.' });
    else setMsg({ tipo: decisao === 'aprovado' ? 'ok' : 'info', texto: decisao === 'aprovado' ? `${c.nome} já pode entrar no sistema.` : `Cadastro de ${c.nome} recusado.` });
    carregar();
  }

  if (!lista.length && !msg) return null;
  return (
    <section className="coluna-gap" style={{ marginBottom: 18 }} aria-label="Cadastros para validar">
      <h2 style={{ margin: 0, fontSize: 17 }}>Cadastros para validar {lista.length > 0 && <span className="meta">({lista.length})</span>}</h2>
      {msg && <div className={`aviso ${msg.tipo}`} role="status">{msg.texto}</div>}
      <div className="grade-cartoes">
        {lista.map((c) => (
          <div key={c.id} className="cartao cadastro-pend">
            <div className="linha-foto">
              {c.foto ? <img className="avatar" src={c.foto} alt={`Foto de ${c.nome}`} /> : <div className="avatar" aria-hidden>{iniciais(c.nome)}</div>}
              <div>
                <div style={{ fontWeight: 600, fontSize: 16 }}>{c.nome}</div>
                <div className="meta">Crachá {c.cracha} · cadastrado em {fmt(c.criado_em)}</div>
              </div>
            </div>
            <dl className="dados-cadastro">
              <dt>Setor</dt><dd>{c.setor}{c.area ? ` › ${c.area}` : ''}</dd>
              <dt>Turno</dt><dd>{c.turno}</dd>
              {c.nascimento && <><dt>Nascimento</dt><dd>{fmt(c.nascimento)}</dd></>}
              {c.email && <><dt>E-mail</dt><dd>{c.email}</dd></>}
              {c.telefone && <><dt>WhatsApp</dt><dd>{c.telefone}</dd></>}
            </dl>
            <div className="meta">Confira se a pessoa é mesmo da sua equipe e se o crachá está certo.</div>
            <div className="grade2">
              <button className="btn pequeno perigo" disabled={ocupado === c.id} onClick={() => { setRecusando(c); setMotivo(''); }}>Recusar</button>
              <button className="btn pequeno" disabled={ocupado === c.id} onClick={() => decidir(c, 'aprovado')}>{ocupado === c.id ? 'Salvando…' : 'Validar cadastro'}</button>
            </div>
          </div>
        ))}
      </div>
      {recusando && (
        <Modal titulo={`Recusar cadastro · ${recusando.nome}`} aoFechar={() => setRecusando(null)}>
          <label className="campo">Motivo (a pessoa recebe por e-mail)
            <textarea rows={3} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: crachá não confere, não é da equipe…" />
          </label>
          <div className="acoes" style={{ justifyContent: 'flex-end' }}>
            <button className="btn pequeno neutro" onClick={() => setRecusando(null)}>Voltar</button>
            <button className="btn pequeno" disabled={motivo.trim().length < 3} onClick={() => { const c = recusando; setRecusando(null); decidir(c, 'recusado', motivo.trim()); }}>Confirmar recusa</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
