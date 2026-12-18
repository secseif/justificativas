'use client';

import { useEffect, useState, Fragment } from 'react';
import EnvioEmail from './EnvioEmail';
import LogoEmpresa from './LogoEmpresa';
import { CAMPOS_EMPRESA } from '@/lib/admin-campos';
import { api } from '../../cliente';

type Resp = { empresa: Record<string, unknown>; plano: { nome: string; limite: number | null; slug: string }; podeEditar: boolean };

/** Código de 6 caracteres fácil de ditar (sem 0/O, 1/I/L) */
function gerarCodigo() {
  const letras = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const n = new Uint32Array(6);
  crypto.getRandomValues(n);
  return Array.from(n, (x) => letras[x % letras.length]).join('');
}

export default function Configuracoes({ aoMudar }: { aoMudar: () => void }) {
  const [d, setD] = useState<Resp | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null);

  useEffect(() => {
    api<Resp>('/api/admin/acoes').then((r) => {
      if (r.ok) {
        setD(r.j);
        setForm(r.j.empresa);
      }
    });
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const mud = Object.fromEntries(Object.entries(form).filter(([k, v]) => JSON.stringify(d?.empresa[k]) !== JSON.stringify(v)));
    if (!Object.keys(mud).length) return setMsg({ t: 'ok', m: 'Nada para salvar.' });
    const r = await api('/api/admin/acoes', { method: 'POST', body: { acao: 'empresa', dados: mud } });
    setMsg(r.ok ? { t: 'ok', m: 'Configurações salvas.' } : { t: 'erro', m: r.j.erro || 'Erro.' });
    if (r.ok) {
      setD((x) => x && { ...x, empresa: { ...x.empresa, ...mud } });
      aoMudar();
    }
  }

  if (!d) return <div className="meta">Carregando…</div>;
  const origem = typeof window !== 'undefined' ? window.location.origin : '';
  const secoes: [string, string[]][] = [
    ['Identidade', ['nome', 'logo_url', 'cor_primaria', 'dominio', 'fuso']],
    ['E-mails e prazos', ['email_destino_padrao', 'email_copia', 'email_agrupar', 'email_horario_inicio', 'email_horario_fim', 'email_dias', 'recusa_ao_dp', 'prazo_retroativo_horas', 'escalonamento_horas', 'exportacao_mensal']],
    ['Avisos antecipados', ['janela_confirmacao_min', 'tolerancia_ajuste_min', 'email_previsto']],
    ['Presença na unidade', ['exigir_presenca']],
    ['Microsoft Teams', ['teams_webhook_url']],
    ['Autocadastro de colaboradores', ['autocadastro_ativo', 'codigo_cadastro']],
    ['Acompanhamento', ['recorrencia_qtd', 'recorrencia_dias', 'custo_hora']],
    ['Segurança e LGPD', ['exigir_mfa_gestao', 'lider_ve_anexos', 'retencao_anos', 'termo_colaborador_texto', 'termo_colaborador_versao', 'termo_gestor_texto', 'termo_gestor_versao']],
  ];

  return (
    <form onSubmit={salvar} className="coluna-gap">
      <section className="painel-sec">
        <h2>Links de acesso</h2>
        <div className="campo">Colaboradores (celular)<div className="codigo">{origem}/e/{d.plano.slug}</div></div>
        <div className="campo">Quiosque (tablet da portaria)<div className="codigo">{origem}/e/{d.plano.slug}/quiosque</div></div>
        <div className="campo">Gestão<div className="codigo">{origem}/painel</div></div>
        <p className="meta">Plano: {d.plano.nome}{d.plano.limite ? ` · até ${d.plano.limite} colaboradores ativos` : ' · sem limite de colaboradores'}</p>
      </section>
      {!d.podeEditar && <div className="aviso info">Somente o administrador pode alterar as configurações.</div>}
      {secoes.map(([titulo, nomes]) => (
        <Fragment key={titulo}>
        {titulo === 'E-mails e prazos' && <EnvioEmail />}
        <section className="painel-sec">
          <h2>{titulo}</h2>
          <fieldset disabled={!d.podeEditar} style={{ border: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {CAMPOS_EMPRESA.filter((c) => nomes.includes(c.nome)).map((c) =>
              c.nome === 'logo_url' ? (
                <LogoEmpresa key={c.nome} url={(form.logo_url as string) || null} podeEditar={d.podeEditar} aoMudar={(u) => { setForm((x) => ({ ...x, logo_url: u ?? '' })); aoMudar(); }} />
              ) : c.tipo === 'bool' ? (
                <label key={c.nome} className="check"><input type="checkbox" checked={!!form[c.nome]} onChange={(e) => setForm({ ...form, [c.nome]: e.target.checked })} /> {c.rotulo}</label>
              ) : (
                <label key={c.nome} className="campo">
                  {c.rotulo}
                  {c.tipo === 'enum' ? (
                    <select value={String(form[c.nome] ?? (c.opcoes?.[0]?.valor ?? ''))} onChange={(e) => setForm({ ...form, [c.nome]: e.target.value })}>
                      {(c.opcoes ?? []).map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                    </select>
                  ) : c.tipo === 'textoLongo' ? (
                    <textarea rows={5} value={String(form[c.nome] ?? '')} onChange={(e) => setForm({ ...form, [c.nome]: e.target.value })} />
                  ) : (
                    <input
                      type={c.tipo === 'cor' ? 'color' : c.tipo === 'inteiro' || c.tipo === 'numero' ? 'number' : c.tipo === 'url' ? 'url' : 'text'}
                      step={c.nome.startsWith('cerca_l') ? 'any' : c.tipo === 'numero' ? '0.01' : undefined}
                      min={c.min}
                      max={c.max}
                      value={String(form[c.nome] ?? '')}
                      onChange={(e) => setForm({ ...form, [c.nome]: e.target.value })}
                    />
                  )}
                  {c.nome === 'codigo_cadastro' && d.podeEditar && (
                    <button type="button" className="btn mini contorno" style={{ alignSelf: 'flex-start' }} onClick={(e) => { e.preventDefault(); setForm({ ...form, codigo_cadastro: gerarCodigo() }); }}>
                      Gerar novo código
                    </button>
                  )}
                  {c.dica && <span className="dica">{c.dica}</span>}
                  {c.nome === 'codigo_cadastro' && <span className="dica">Depois de gerar, toque em "Salvar configurações". O código vale só junto com o link da sua empresa, então não se confunde com o de outras empresas.</span>}
                  {c.nome === 'cor_primaria' && <span className="dica">Use uma cor escura o bastante para texto branco por cima.</span>}
                </label>
              )
            )}
            {titulo === 'Presença na unidade' && (
              <span className="dica">O centro, o raio e a internet de cada planta ou filial ficam em <strong>Administração › Unidades</strong>. Depois, ligue cada setor à sua unidade. O app guarda só a distância de cada confirmação até a unidade, nunca o endereço da pessoa.</span>
            )}
          </fieldset>
          {titulo === 'Presença na unidade' && <Quiosques podeEditar={d.podeEditar} />}
        </section>
        </Fragment>
      ))}
      {msg && <div className={`aviso ${msg.t === 'ok' ? 'ok' : 'erro'}`} role="status">{msg.m}</div>}
      {d.podeEditar && <button className="btn" style={{ alignSelf: 'flex-start' }}>Salvar configurações</button>}
    </form>
  );
}

type Quiosque = { id: string; nome: string; ativo: boolean; criado_em: string; ultimo_uso: string | null; unidades: { nome: string } | null };

/** Tablets/computadores da empresa que valem como "na unidade" */
function Quiosques({ podeEditar }: { podeEditar: boolean }) {
  const [lista, setLista] = useState<Quiosque[] | null>(null);
  const [nome, setNome] = useState('');
  const [unidade, setUnidade] = useState('');
  const [unidades, setUnidades] = useState<{ id: string; nome: string }[]>([]);
  const [link, setLink] = useState('');
  const [erro, setErro] = useState('');

  const carregar = () => api<{ quiosques: Quiosque[] }>('/api/admin/acoes?quiosques=1').then((r) => setLista(r.j.quiosques ?? []));
  useEffect(() => {
    carregar();
    api<{ linhas: { id: string; nome: string }[] }>('/api/admin/unidades?por=200&ativos=1').then((r) => setUnidades(r.j.linhas ?? []));
  }, []);

  async function criar() {
    setErro('');
    const r = await api<{ chave: string; slug: string }>('/api/admin/acoes', { method: 'POST', body: { acao: 'quiosque_criar', nome, unidade_id: unidade || null } });
    if (!r.ok) return setErro(r.j.erro || 'Erro.');
    setLink(`${window.location.origin}/e/${r.j.slug}/quiosque?ativar=${r.j.chave}`);
    setNome('');
    carregar();
  }

  async function desativar(id: string) {
    const r = await api('/api/admin/acoes', { method: 'POST', body: { acao: 'quiosque_desativar', id } });
    if (!r.ok) return setErro(r.j.erro || 'Erro.');
    carregar();
  }

  return (
    <div className="coluna-gap" style={{ marginTop: 16 }}>
      <h3 style={{ margin: 0, fontSize: 15 }}>Quiosques cadastrados</h3>
      <p className="meta" style={{ margin: 0 }}>Confirmação feita num quiosque cadastrado conta como presença na unidade. Cadastre, depois abra o link gerado no próprio tablet.</p>
      {lista?.length === 0 && <div className="meta">Nenhum quiosque cadastrado.</div>}
      {lista?.map((q) => (
        <div key={q.id} className="acoes" style={{ justifyContent: 'space-between' }}>
          <div>
            <strong>{q.nome}</strong>{q.unidades?.nome ? <span className="meta"> · {q.unidades.nome}</span> : <span className="meta"> · todas as unidades</span>} {!q.ativo && <span className="tag recusado">Desativado</span>}
            <div className="meta">{q.ultimo_uso ? `Último uso: ${new Date(q.ultimo_uso).toLocaleString('pt-BR')}` : 'Ainda não usado'}</div>
          </div>
          {podeEditar && q.ativo && <button type="button" className="btn mini perigo" onClick={() => desativar(q.id)}>Desativar</button>}
        </div>
      ))}
      {podeEditar && (
        <div className="acoes">
          <input placeholder="Ex.: Portaria Biodiesel" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
          {unidades.length > 0 && (
            <select value={unidade} onChange={(e) => setUnidade(e.target.value)} aria-label="Unidade do quiosque">
              <option value="">Todas as unidades</option>
              {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
          )}
          <button type="button" className="btn pequeno" disabled={nome.trim().length < 2} onClick={criar}>Cadastrar quiosque</button>
        </div>
      )}
      {link && (
        <div className="aviso alerta">
          Abra este link <strong>no tablet do quiosque</strong> (uma única vez). Por segurança, ele não será mostrado de novo:
          <div className="codigo" style={{ wordBreak: 'break-all', marginTop: 6 }}>{link}</div>
        </div>
      )}
      {erro && <div className="aviso erro">{erro}</div>}
    </div>
  );
}
