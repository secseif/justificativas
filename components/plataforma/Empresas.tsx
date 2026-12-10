'use client';

import { useEffect, useState } from 'react';
import { api } from '@/components/cliente';

export type Emp = { id: string; nome: string; slug: string; plano: string; limite_colaboradores: number | null; ativo: boolean; criado_em: string; colaboradores: number; mes: number; situacao: string; piloto_fim: string | null; exclusao_em: string | null };
export type Exc = { protocolo: string; empresa_nome: string; empresa_slug: string; motivo: string; executado_em: string; arquivos: number };
export type Prefill = { nome: string; admin_nome: string; admin_email: string } | null;
const br = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
const VAZIO = { nome: '', slug: '', admin_nome: '', admin_email: '', plano: 'padrao', limite: '', piloto_dias: '90' };
const apelido = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function Situacao({ e }: { e: Emp }) {
  if (!e.ativo) return <span className="tag recusado">Suspensa</span>;
  if (e.situacao === 'piloto') return <span className="tag pendente">Piloto até {br(e.piloto_fim)}</span>;
  if (e.situacao === 'somente_leitura') return <span className="tag recusado">Somente leitura · exclusão {br(e.exclusao_em)}</span>;
  return <span className="tag aprovado">Assinatura</span>;
}

/** Empresas-clientes: ciclo do piloto, assinatura, limites e criação */
export function Empresas({ lista, exclusoes, recarregar, prefill, limparPrefill }: { lista: Emp[]; exclusoes: Exc[]; recarregar: () => void; prefill: Prefill; limparPrefill: () => void }) {
  const [form, setForm] = useState(VAZIO);
  const [novaAberta, setNovaAberta] = useState(false);
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null);
  const [busca, setBusca] = useState('');

  useEffect(() => {
    if (!prefill) return;
    setForm({ ...VAZIO, nome: prefill.nome, slug: apelido(prefill.nome), admin_nome: prefill.admin_nome, admin_email: prefill.admin_email });
    setNovaAberta(true);
    limparPrefill();
    setTimeout(() => document.getElementById('nova-empresa')?.scrollIntoView({ behavior: 'smooth' }), 100);
  }, [prefill, limparPrefill]);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    const r = await api<{ link: string; aviso?: string | null }>('/api/plataforma', { method: 'POST', body: form });
    setMsg(r.ok ? (r.j.aviso ? { t: 'erro', m: `Empresa criada (link: ${r.j.link}). ${r.j.aviso}` } : { t: 'ok', m: `Empresa criada. Link dos colaboradores: ${r.j.link}. O administrador recebeu o convite por e-mail.` }) : { t: 'erro', m: r.j.erro || 'Erro.' });
    if (r.ok) {
      setForm(VAZIO);
      setNovaAberta(false);
      recarregar();
    }
  }
  async function alterar(id: string, mud: Record<string, unknown>) {
    const r = await api<{ protocolo?: string; mensagem?: string }>('/api/plataforma', { method: 'PATCH', body: { id, ...mud } });
    setMsg(r.ok ? { t: 'ok', m: r.j.protocolo ? `Dados excluídos. Protocolo ${r.j.protocolo} (comprovante enviado por e-mail).` : r.j.mensagem || 'Feito.' } : { t: 'erro', m: r.j.erro || 'Erro.' });
    recarregar();
  }
  function excluir(e: Emp) {
    const digitado = window.prompt(`Excluir DEFINITIVAMENTE todos os dados de ${e.nome}? Digite o apelido "${e.slug}" para confirmar.`);
    if (digitado === null) return;
    const motivo = window.prompt('Motivo (vai no comprovante):', 'Pedido do cliente') ?? 'Pedido do cliente';
    alterar(e.id, { excluir: digitado, motivo });
  }

  const b = busca.trim().toLowerCase();
  const visiveis = lista.filter((e) => !b || e.nome.toLowerCase().includes(b) || e.slug.includes(b));
  const n = { assinatura: lista.filter((e) => e.ativo && e.situacao === 'ativa').length, piloto: lista.filter((e) => e.ativo && e.situacao === 'piloto').length, leitura: lista.filter((e) => e.situacao === 'somente_leitura').length };

  return (
    <section className="coluna-gap">
      <div className="kpis">
        <div className="kpi"><div className="kpi-n">{lista.length}</div><div className="kpi-l">Empresas</div></div>
        <div className="kpi"><div className="kpi-n">{n.assinatura}</div><div className="kpi-l">Com assinatura</div></div>
        <div className="kpi"><div className="kpi-n">{n.piloto}</div><div className="kpi-l">Em piloto</div></div>
        <div className="kpi"><div className="kpi-n">{n.leitura}</div><div className="kpi-l">Somente leitura</div></div>
        <div className="kpi"><div className="kpi-n">{lista.reduce((a, e) => a + e.colaboradores, 0)}</div><div className="kpi-l">Colaboradores ativos</div></div>
      </div>
      <div className="barra-filtros">
        <input className="busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar empresa…" aria-label="Buscar empresa" />
        <button type="button" className="btn pequeno" onClick={() => setNovaAberta((x) => !x)}>{novaAberta ? 'Fechar' : '+ Nova empresa'}</button>
      </div>
      {msg && <div className={`aviso ${msg.t === 'ok' ? 'ok' : 'erro'}`} role="status">{msg.m}</div>}
      {novaAberta && (
        <form onSubmit={criar} className="painel-sec" id="nova-empresa">
          <h2>Nova empresa</h2>
          <div className="grade3">
            <label className="campo">Nome<input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value, slug: form.slug || apelido(e.target.value) })} required /></label>
            <label className="campo">Apelido (no link)<input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} required /><span className="dica">/e/{form.slug || 'apelido'}</span></label>
            <label className="campo">Plano<input value={form.plano} onChange={(e) => setForm({ ...form, plano: e.target.value })} /></label>
            <label className="campo">Administrador<input value={form.admin_nome} onChange={(e) => setForm({ ...form, admin_nome: e.target.value })} required /></label>
            <label className="campo">E-mail do administrador<input type="email" value={form.admin_email} onChange={(e) => setForm({ ...form, admin_email: e.target.value })} required /></label>
            <label className="campo">Limite de colaboradores<input type="number" min={1} value={form.limite} onChange={(e) => setForm({ ...form, limite: e.target.value })} placeholder="sem limite" /></label>
            <label className="campo">Dias de piloto (0 = já é assinatura)<input type="number" min={0} max={365} value={form.piloto_dias} onChange={(e) => setForm({ ...form, piloto_dias: e.target.value })} /></label>
          </div>
          <button className="btn pequeno" style={{ alignSelf: 'flex-start' }}>Criar empresa</button>
        </form>
      )}
      <div className="lista-empresas">
        {visiveis.map((e) => (
          <div key={e.id} className="cartao linha-empresa">
            <div style={{ minWidth: 0 }}>
              <div className="nome">{e.nome} <Situacao e={e} /></div>
              <div className="sub"><a href={`/e/${e.slug}`} target="_blank" rel="noreferrer">/e/{e.slug}</a> · plano {e.plano} · desde {br(e.criado_em)}</div>
            </div>
            <div className="numeros">
              <div><strong>{e.colaboradores}</strong><span>ativos{e.limite_colaboradores ? ` / ${e.limite_colaboradores}` : ''}</span></div>
              <div><strong>{e.mes}</strong><span>justificativas no mês</span></div>
            </div>
            <div className="acoes" style={{ flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
              {e.situacao !== 'ativa' && <button className="btn mini" onClick={() => alterar(e.id, { acao: 'converter' })}>Assinatura contratada</button>}
              <button className="btn mini contorno" onClick={() => alterar(e.id, { acao: 'estender', dias: 30 })}>{e.situacao === 'piloto' ? 'Piloto +30 dias' : 'Iniciar piloto (30 dias)'}</button>
              <details className="mais-acoes">
                <summary className="btn mini neutro">Mais</summary>
                <div className="menu-acoes">
                  {e.situacao !== 'somente_leitura' && <button className="botao-link" onClick={() => alterar(e.id, { acao: 'somente_leitura' })}>Passar para somente leitura</button>}
                  <button className="botao-link" onClick={() => { const nv = window.prompt(`Novo apelido do link para ${e.nome} (hoje: /e/${e.slug}). Letras minúsculas, números e hífen:`, e.slug); if (nv && nv !== e.slug) alterar(e.id, { acao: 'apelido', apelido: nv.trim().toLowerCase() }); }}>Trocar apelido do link</button>
                  <button className="botao-link" onClick={() => alterar(e.id, { ativo: !e.ativo })}>{e.ativo ? 'Suspender acesso' : 'Reativar acesso'}</button>
                  <button className="botao-link perigo-texto" onClick={() => excluir(e)}>Excluir todos os dados</button>
                </div>
              </details>
            </div>
          </div>
        ))}
        {visiveis.length === 0 && <div className="vazio">Nenhuma empresa encontrada.</div>}
      </div>
      <details className="guia-ti">
        <summary>Como funciona o ciclo do piloto</summary>
        <p style={{ margin: '8px 0 0' }}>Aviso ao cliente 15 dias antes do fim → modo somente leitura (consulta e exportação) → aviso 7 dias antes → exclusão dos dados 30 dias depois, com comprovante e protocolo. &quot;Assinatura contratada&quot; libera tudo e cancela a exclusão.</p>
      </details>
      {exclusoes.length > 0 && (
        <details className="guia-ti">
          <summary>Comprovantes de exclusão ({exclusoes.length})</summary>
          <div className="rolagem"><table className="tabela">
            <thead><tr><th>Protocolo</th><th>Empresa</th><th>Motivo</th><th>Quando</th><th className="num">Arquivos</th></tr></thead>
            <tbody>{exclusoes.map((x) => <tr key={x.protocolo}><td>{x.protocolo}</td><td>{x.empresa_nome} ({x.empresa_slug})</td><td>{x.motivo}</td><td>{new Date(x.executado_em).toLocaleString('pt-BR')}</td><td className="num">{x.arquivos}</td></tr>)}</tbody>
          </table></div>
        </details>
      )}
    </section>
  );
}
