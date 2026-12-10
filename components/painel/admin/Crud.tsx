'use client';

import { useCallback, useEffect, useState } from 'react';
import { RECURSOS, type Campo } from '@/lib/admin-campos';
import { fmtData, fmtDataHora } from '@/lib/tipos';
import { api, obterLocal } from '../../cliente';
import Modal from '../../Modal';
import type { Opcao } from '../tipos';

export type Opcoes = { setores: Opcao[]; turnos: Opcao[]; gestores: Opcao[]; areas: (Opcao & { setor_id: string })[]; unidades: Opcao[] };
type Linha = Record<string, unknown> & { id: string };
type Escopo = { setor_id: string; area_id: string | null; turno_id: string | null };

function nomeRef(l: Linha, c: Campo) {
  const m: Record<string, string> = { setor_id: 'setores', area_id: 'areas', turno_id: 'turnos', gestor_id: 'titular', substituto_id: 'substituto', unidade_id: 'unidades' };
  const emb = l[m[c.nome]] as { nome?: string } | null | undefined;
  return emb?.nome ?? '';
}

function exibir(l: Linha, c: Campo): string {
  const v = l[c.nome];
  if (c.tipo === 'ref') return nomeRef(l, c) || (v ? '—' : c.ref === 'areas' ? '' : 'Todos');
  if (v === null || v === undefined || v === '') return c.tipo === 'enum' ? 'Todas' : '';
  if (c.tipo === 'bool') return v ? 'Sim' : 'Não';
  if (c.tipo === 'enum') return c.opcoes?.find((o) => o.valor === v)?.rotulo ?? String(v);
  if (c.tipo === 'lista') return (v as string[]).map((x) => c.opcoes?.find((o) => o.valor === x)?.rotulo ?? x).join(', ');
  if (c.tipo === 'hora') return String(v).slice(0, 5);
  if (c.tipo === 'data') return fmtData(String(v));
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return fmtDataHora(v);
  return String(v);
}

function CampoForm({ c, valor, mudar, opcoes, form }: { c: Campo; valor: unknown; mudar: (v: unknown) => void; opcoes: Opcoes; form: Record<string, unknown> }) {
  const rot = `${c.rotulo}${c.obrigatorio ? ' *' : ''}`;
  if (c.tipo === 'bool')
    return <label className="check"><input type="checkbox" checked={!!valor} onChange={(e) => mudar(e.target.checked)} /> {c.rotulo}</label>;
  if (c.tipo === 'lista')
    return (
      <fieldset className="campo" style={{ border: 'none', padding: 0, margin: 0 }}>
        <legend className="rotulo" style={{ marginBottom: 6 }}>{rot}</legend>
        <div className="acoes">
          {c.opcoes?.map((o) => {
            const arr = (valor as string[] | null) ?? [];
            return (
              <label key={o.valor} className="check" style={{ minHeight: 36 }}>
                <input type="checkbox" checked={arr.includes(o.valor)} onChange={(e) => mudar(e.target.checked ? [...arr, o.valor] : arr.filter((x) => x !== o.valor))} /> {o.rotulo}
              </label>
            );
          })}
        </div>
        {c.dica && <span className="dica">{c.dica}</span>}
      </fieldset>
    );
  let lista: Opcao[] | null = c.tipo === 'ref' ? opcoes[c.ref!] : null;
  if (c.ref === 'areas' && c.dependeDe) {
    lista = opcoes.areas.filter((a) => a.setor_id === form[c.dependeDe!]);
    if (!lista.length) return null; // setor sem áreas: não mostra o campo
  }
  return (
    <label className="campo">
      {rot}
      {c.tipo === 'textoLongo' ? (
        <textarea rows={5} value={String(valor ?? '')} onChange={(e) => mudar(e.target.value)} />
      ) : c.tipo === 'enum' || lista ? (
        <select value={String(valor ?? '')} onChange={(e) => mudar(e.target.value || null)}>
          <option value="">{c.obrigatorio || c.ref === 'areas' ? 'Escolha' : c.tipo === 'ref' ? 'Todos' : 'Todas'}</option>
          {(lista ?? c.opcoes?.map((o) => ({ id: o.valor, nome: o.rotulo })) ?? []).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
        </select>
      ) : (
        <input
          type={{ hora: 'time', data: 'date', inteiro: 'number', numero: 'number', email: 'email', url: 'url', cor: 'color', telefone: 'tel' }[c.tipo as string] ?? 'text'}
          step={c.nome.startsWith('cerca_l') ? 'any' : c.tipo === 'numero' ? '0.01' : undefined}
          min={c.min}
          max={c.max}
          value={c.tipo === 'hora' ? String(valor ?? '').slice(0, 5) : String(valor ?? '')}
          onChange={(e) => mudar(e.target.value)}
        />
      )}
      {c.dica && <span className="dica">{c.dica}</span>}
    </label>
  );
}

function EscoposEditor({ valor, mudar, opcoes }: { valor: Escopo[]; mudar: (v: Escopo[]) => void; opcoes: Opcoes }) {
  return (
    <div className="coluna-gap" style={{ gap: 8 }}>
      <div className="rotulo">Área de atuação</div>
      <div className="dica">Setor, área (se o setor tiver) e turno. Deixe área/turno em "Todos" para cobrir o setor inteiro. RH, diretoria e administrador sem nenhuma linha = empresa inteira.</div>
      {valor.map((e, i) => {
        const areas = opcoes.areas.filter((a) => a.setor_id === e.setor_id);
        return (
        <div className="escopo-linha" key={i}>
          <label className="campo compacto">Setor
            <select value={e.setor_id} onChange={(x) => mudar(valor.map((v, j) => (j === i ? { ...v, setor_id: x.target.value, area_id: null } : v)))}>
              <option value="">Escolha</option>
              {opcoes.setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </label>
          {areas.length > 0 && (
            <label className="campo compacto">Área
              <select value={e.area_id ?? ''} onChange={(x) => mudar(valor.map((v, j) => (j === i ? { ...v, area_id: x.target.value || null } : v)))}>
                <option value="">Todas as áreas</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
              </select>
            </label>
          )}
          <label className="campo compacto">Turno
            <select value={e.turno_id ?? ''} onChange={(x) => mudar(valor.map((v, j) => (j === i ? { ...v, turno_id: x.target.value || null } : v)))}>
              <option value="">Todos os turnos</option>
              {opcoes.turnos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </label>
          <button type="button" className="btn mini perigo" onClick={() => mudar(valor.filter((_, j) => j !== i))}>Remover</button>
        </div>
        );
      })}
      <button type="button" className="btn mini contorno" style={{ alignSelf: 'flex-start' }} onClick={() => mudar([...valor, { setor_id: '', area_id: null, turno_id: null }])}>+ Adicionar área de atuação</button>
    </div>
  );
}

export default function Crud({ recurso, opcoes, aoMudar }: { recurso: string; opcoes: Opcoes; aoMudar?: () => void }) {
  const rec = RECURSOS[recurso];
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(0);
  const [busca, setBusca] = useState('');
  const [aplicada, setAplicada] = useState('');
  const [editando, setEditando] = useState<Linha | 'novo' | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [escopos, setEscopos] = useState<Escopo[]>([]);
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);
  const POR = 50;

  const carregar = useCallback(async () => {
    const p = new URLSearchParams({ pagina: String(pagina), por: String(POR) });
    if (aplicada) p.set('busca', aplicada);
    const r = await api<{ linhas: Linha[]; total: number }>(`/api/admin/${recurso}?${p}`);
    if (r.ok) {
      setLinhas(r.j.linhas);
      setTotal(r.j.total);
    } else setErro(r.j.erro || 'Erro ao carregar.');
  }, [recurso, pagina, aplicada]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  function abrir(l: Linha | 'novo') {
    setErro('');
    setEditando(l);
    if (l === 'novo') {
      const base: Record<string, unknown> = {};
      rec.campos.forEach((c) => {
        if (c.tipo === 'bool') base[c.nome] = ['ativo', 'notif_email', 'notif_push'].includes(c.nome);
      });
      if (recurso === 'regras') base.cargos_nivel1 = ['lider', 'analista', 'coordenador', 'supervisor', 'gerente'];
      if (recurso === 'webhooks') base.eventos = ['justificativa.aprovada'];
      if (recurso === 'colaboradores') base.cadastro_status = 'aprovado';
      setForm(base);
      setEscopos([]);
    } else {
      setForm({ ...l });
      setEscopos(((l.gestor_escopos as Escopo[]) ?? []).map((e) => ({ setor_id: e.setor_id, area_id: e.area_id ?? null, turno_id: e.turno_id })));
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setErro('');
    const corpo: Record<string, unknown> = {};
    rec.campos.forEach((c) => {
      if (c.nome in form) corpo[c.nome] = form[c.nome];
    });
    if (recurso === 'gestores') {
      if (escopos.some((x) => !x.setor_id)) {
        setSalvando(false);
        return setErro('Escolha o setor em todas as áreas (ou remova a linha).');
      }
      corpo.escopos = escopos;
    }
    const novo = editando === 'novo';
    const url = novo ? `/api/admin/${recurso}` : `/api/admin/${recurso}?id=${(editando as Linha).id}`;
    let r = await api<{ aviso?: string | null; confirmar_cracha?: boolean }>(url, { method: novo ? 'POST' : 'PATCH', body: corpo });
    // crachá de um colaborador com outro nome: pede confirmação explícita
    if (!r.ok && r.j.confirmar_cracha) {
      if (!window.confirm(r.j.erro)) {
        setSalvando(false);
        return setErro('Confira o crachá antes de salvar.');
      }
      r = await api<{ aviso?: string | null; confirmar_cracha?: boolean }>(url, { method: novo ? 'POST' : 'PATCH', body: { ...corpo, confirmar_cracha: true } });
    }
    setSalvando(false);
    if (!r.ok) return setErro(r.j.erro || 'Não foi possível salvar.');
    setMsg(r.j.aviso || (novo ? `${rec.singular[0].toUpperCase()}${rec.singular.slice(1)} criado(a).` : 'Alterações salvas.'));
    setEditando(null);
    carregar();
    aoMudar?.();
  }

  async function apagar() {
    if (editando === 'novo' || !editando) return;
    const r = await api(`/api/admin/${recurso}?id=${editando.id}`, { method: 'DELETE' });
    if (!r.ok) return setErro(r.j.erro || 'Erro.');
    setMsg(rec.apagar === 'desativar' ? 'Desativado.' : 'Excluído.');
    setEditando(null);
    carregar();
    aoMudar?.();
  }

  async function linkAcesso() {
    if (editando === 'novo' || !editando) return;
    setErro('');
    const r = await api<{ mensagem: string }>('/api/admin/acoes', { method: 'POST', body: { acao: 'link_acesso', id: editando.id } });
    if (!r.ok) return setErro(r.j.erro || 'Erro.');
    setMsg(r.j.mensagem);
    setEditando(null);
  }

  async function redefinirPin() {
    if (editando === 'novo' || !editando) return;
    const r = await api<{ mensagem: string }>('/api/admin/acoes', { method: 'POST', body: { acao: 'redefinir_pin', id: editando.id } });
    if (!r.ok) return setErro(r.j.erro || 'Erro.');
    setMsg(r.j.mensagem);
    setEditando(null);
    carregar();
  }

  const colunas = rec.campos.filter((c) => c.naTabela);
  const somenteLeitura = rec.somenteLeitura;

  return (
    <section className="painel-sec">
      <div className="acoes" style={{ justifyContent: 'space-between' }}>
        <h2>{rec.titulo} <span className="meta">({total})</span></h2>
        <div className="acoes">
          {rec.busca && (
            <form onSubmit={(e) => { e.preventDefault(); setPagina(0); setAplicada(busca); }} className="acoes">
              <input className="campo" aria-label="Buscar" placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ height: 40, border: '1px solid var(--borda)', borderRadius: 10, padding: '0 10px' }} />
            </form>
          )}
          {!somenteLeitura && !rec.semCriar && <button className="btn pequeno" onClick={() => abrir('novo')}>{/^(unidade|área|regra|substituição|entrega|chave|solicitação)$/.test(rec.singular) ? 'Nova' : 'Novo'} {rec.singular}</button>}
        </div>
      </div>
      {rec.ajuda && <p className="meta">{rec.ajuda}</p>}
      {msg && <div className="aviso ok" role="status">{msg}</div>}
      {erro && !editando && <div className="aviso erro">{erro}</div>}
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              {colunas.map((c) => <th key={c.nome}>{c.rotulo.replace(/ \(.*\)$/, '')}</th>)}
              {recurso === 'gestores' && <th>Área</th>}
              {recurso === 'colaboradores' && <th>PIN</th>}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className={somenteLeitura ? undefined : 'clicavel'} onClick={() => !somenteLeitura && abrir(l)}>
                {colunas.map((c, i) => (
                  <td key={c.nome} className={c.tipo === 'textoLongo' ? undefined : 'nw'} style={c.tipo === 'textoLongo' ? { maxWidth: 380 } : undefined}>
                    {i === 0 && !somenteLeitura ? <button className="botao-link forte" onClick={(e) => { e.stopPropagation(); abrir(l); }}>{exibir(l, c) || '—'}</button> : exibir(l, c)}
                  </td>
                ))}
                {recurso === 'gestores' && (
                  <td className="meta">
                    {((l.gestor_escopos as Escopo[]) ?? []).map((e) => `${opcoes.setores.find((s) => s.id === e.setor_id)?.nome ?? '?'}${e.area_id ? ` › ${opcoes.areas.find((a) => a.id === e.area_id)?.nome ?? '?'}` : ''}${e.turno_id ? ` (${opcoes.turnos.find((t) => t.id === e.turno_id)?.nome ?? '?'})` : ''}`).join(', ') ||
                      (['rh', 'diretoria', 'admin'].includes(String(l.cargo)) ? 'Empresa inteira' : 'Sem área')}
                  </td>
                )}
                {recurso === 'colaboradores' && (
                  <td className="nw">
                    {l.pin_bloqueado_ate && new Date(String(l.pin_bloqueado_ate)) > new Date() ? <span className="tag recusado">Bloqueado</span> : l.pin_definido ? <span className="tag aprovado">Criado</span> : <span className="tag neutra">Primeiro acesso</span>}
                  </td>
                )}
              </tr>
            ))}
            {linhas.length === 0 && <tr><td colSpan={colunas.length + 1} className="vazio">Nada cadastrado.</td></tr>}
          </tbody>
        </table>
      </div>
      {total > POR && (
        <div className="acoes">
          <button className="btn mini neutro" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>Anterior</button>
          <span className="meta">Página {pagina + 1} de {Math.ceil(total / POR)}</span>
          <button className="btn mini neutro" disabled={(pagina + 1) * POR >= total} onClick={() => setPagina(pagina + 1)}>Próxima</button>
        </div>
      )}

      {editando && (
        <Modal titulo={editando === 'novo' ? `${/^(unidade|área|regra|substituição|entrega|chave|solicitação)$/.test(rec.singular) ? 'Nova' : 'Novo'} ${rec.singular}` : `Editar ${rec.singular}`} aoFechar={() => setEditando(null)} largo={recurso === 'gestores'}>
          <form onSubmit={salvar} className="coluna-gap">
            {rec.campos
              .filter((c) => !(recurso === 'solicitacoes' && ['colaborador_nome', 'tipo', 'descricao'].includes(c.nome)))
              .map((c) => <CampoForm key={c.nome} c={c} valor={form[c.nome]} mudar={(v) => setForm({ ...form, [c.nome]: v, ...(c.nome === 'setor_id' && recurso === 'colaboradores' ? { area_id: null } : {}) })} opcoes={opcoes} form={form} />)}
            {recurso === 'solicitacoes' && editando !== 'novo' && (
              <div className="cartao"><div className="rotulo">{String(editando.colaborador_nome)} · {String(editando.tipo)}</div><div className="motivo">{String(editando.descricao)}</div></div>
            )}
            {recurso === 'gestores' && <EscoposEditor valor={escopos} mudar={setEscopos} opcoes={opcoes} />}
            {recurso === 'unidades' && (
              <button type="button" className="btn pequeno contorno" style={{ alignSelf: 'flex-start' }} onClick={async () => {
                setErro('');
                const l = await obterLocal(15000);
                if (l.lat === undefined) return setErro('Não foi possível obter a localização. Autorize o navegador e tente de novo.');
                setForm((f) => ({ ...f, cerca_lat: Number(l.lat!.toFixed(6)), cerca_lng: Number(l.lng!.toFixed(6)), cerca_raio_m: f.cerca_raio_m ?? 1500 }));
              }}>Usar minha localização atual como centro</button>
            )}
            {recurso === 'webhooks' && editando !== 'novo' && (
              <div className="campo">Segredo para validar a assinatura
                <div className="codigo">{String(editando.segredo)}</div>
              </div>
            )}
            {erro && <div className="aviso erro" role="alert">{erro}</div>}
            <div className="acoes" style={{ justifyContent: 'space-between' }}>
              <div className="acoes">
                {editando !== 'novo' && rec.apagar && (
                  <button type="button" className="btn pequeno perigo" onClick={apagar}>{rec.apagar === 'desativar' ? 'Desativar' : 'Excluir'}</button>
                )}
                {recurso === 'colaboradores' && editando !== 'novo' && (
                  <button type="button" className="btn pequeno neutro" onClick={redefinirPin}>Redefinir PIN</button>
                )}
                {recurso === 'gestores' && editando !== 'novo' && (
                  <button type="button" className="btn pequeno neutro" onClick={linkAcesso} title="Envia um e-mail para a pessoa criar ou redefinir a senha">Enviar link de acesso</button>
                )}
              </div>
              <button className="btn pequeno" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
