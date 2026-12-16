'use client';

import { definirExpediente } from '@/components/painel/expediente';
import { registrarVisita } from '@/components/painel/visto';
import { RelatarProblema } from '@/components/RelatarProblema';
import { AbaSuporte } from '@/components/suporte/AbaSuporte';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Session } from '@supabase/supabase-js';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { CARGOS, CARGOS_APROVAM, CARGOS_ADMIN } from '@/lib/tipos';
import { api, cacheSessao } from '@/components/cliente';
import { lembrarEntrada } from '@/lib/entrada';
import { memoria } from '@/components/painel/memoria';
import { Login, Termo } from '@/components/painel/Entrada';
import { CadastrarMfa, DesafioMfa } from '@/components/painel/Mfa';
import Pendentes from '@/components/painel/Pendentes';
import Historico from '@/components/painel/Historico';
import Relatorios from '@/components/painel/Relatorios';
import VisaoGeral from '@/components/painel/VisaoGeral';
import Alertas from '@/components/painel/Alertas';
import MinhaConta from '@/components/painel/MinhaConta';
import NovaJustificativa from '@/components/painel/NovaJustificativa';
import Admin from '@/components/painel/admin/Admin';
import { Avatar } from '@/components/painel/Avatar';
import { Sininho, type Notif as NotifSininho } from '@/components/Sininho';
import { AtivarAvisos } from '@/components/AtivarAvisos';
import type { Contexto, Opcao } from '@/components/painel/tipos';

type Aba = 'nova' | 'pendentes' | 'historico' | 'relatorios' | 'visao' | 'alertas' | 'admin' | 'suporte' | 'conta';

export default function Pagina() {
  return (
    <Suspense fallback={null}>
      <Painel />
    </Suspense>
  );
}

function Topo({ ctx, direita }: { ctx?: Contexto | null; direita?: React.ReactNode }) {
  return (
    <header className="topo">
      <div className="topo-in largo">
        <div className="topo-marca">
          {ctx?.empresa.logo_url && <img src={ctx.empresa.logo_url} alt="" />}
          <div style={{ minWidth: 0 }}>
            <h1>Gestão de justificativas</h1>
            <p>{ctx ? `${ctx.gestor.nome} · ${CARGOS[ctx.gestor.cargo]} · ${ctx.empresa.nome}` : 'Liderança, RH e administração'}</p>
          </div>
        </div>
        {direita}
      </div>
    </header>
  );
}

/** Primeiro acesso com senha temporária: a pessoa precisa criar a senha dela antes de usar o sistema */
function TrocaSenhaProvisoria({ aoConcluir }: { aoConcluir: () => void }) {
  const sb = supabaseBrowser();
  const [senha, setSenha] = useState('');
  const [senha2, setSenha2] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (senha.length < 10) return setErro('Use ao menos 10 caracteres.');
    if (senha !== senha2) return setErro('As senhas não conferem.');
    setOcupado(true);
    const { error } = await sb.auth.updateUser({ password: senha });
    if (error) { setOcupado(false); return setErro(error.message); }
    await api('/api/gestor', { method: 'POST', body: { acao: 'senha_trocada' } });
    setOcupado(false);
    aoConcluir();
  }
  return (
    <form onSubmit={salvar} className="coluna-gap" style={{ maxWidth: 420 }}>
      <label className="campo">Nova senha
        <input type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
      </label>
      <label className="campo">Repita a senha
        <input type="password" autoComplete="new-password" value={senha2} onChange={(e) => setSenha2(e.target.value)} required />
      </label>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      <button className="btn" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar e continuar'}</button>
    </form>
  );
}

function Painel() {
  const sb = supabaseBrowser();
  const params = useSearchParams();
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  const [ctx, setCtx] = useState<Contexto | null>(null);
  const [erro, setErro] = useState('');
  const [mfa, setMfa] = useState<'ok' | 'desafio' | 'cadastrar' | null>(null);
  const registrado = useRef(false);

  useEffect(() => {
    // pinta a cor da marca na hora, com o que ficou guardado da última vez (abre sem flash branco)
    const m = cacheSessao.ler<{ cor: string }>('marca');
    if (m?.cor) document.documentElement.style.setProperty('--marca', m.cor);
    sb.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((ev, s) => {
      setSessao(s);
      if (ev === 'SIGNED_IN') registrado.current = false;
    });
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  const carregar = useCallback(async () => {
    setErro('');
    const r = await api<Contexto>('/api/gestor');
    if (!r.ok) {
      setCtx(null);
      return setErro(r.j.erro || 'Acesso não autorizado.');
    }
    const c = r.j;
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') setMfa('desafio');
    else if (c.precisaMfa) setMfa('cadastrar');
    else setMfa('ok');
    definirExpediente(c.empresa.expediente);
    registrarVisita(c.gestor.id);
    setCtx(c);
    document.documentElement.style.setProperty('--marca', c.empresa.cor_primaria);
    // app instalado deste gestor passa a abrir direto no login da gestão
    lembrarEntrada('gestao');
    // guarda a marca para a próxima abertura já pintar com a cor certa (sem flash)
    cacheSessao.gravar('marca', { cor: c.empresa.cor_primaria, nome: c.empresa.nome });
    if (!registrado.current) {
      registrado.current = true;
      api('/api/gestor', { method: 'POST', body: { acao: 'acesso', metodo: sessao?.user.app_metadata?.provider ?? 'email' } });
    }
  }, [sb, sessao]);

  useEffect(() => {
    if (sessao) carregar();
    else if (sessao === null) setCtx(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessao?.access_token]);

  const sair = <button className="botao-link" onClick={() => { memoria.limpar(); cacheSessao.limpar(); sb.auth.signOut(); }}>Sair</button>;

  if (sessao === undefined) return null;
  if (!sessao)
    return (
      <>
        <Topo direita={<a className="link-topo" href="/">Formulário</a>} />
        <main className="conteudo"><Login /></main>
      </>
    );
  if (erro)
    return (
      <>
        <Topo direita={sair} />
        <main className="conteudo"><div className="aviso erro">{erro}</div></main>
      </>
    );
  if (!ctx || !mfa) return <><Topo direita={sair} /><main className="conteudo"><div className="meta">Carregando…</div></main></>;

  if (mfa === 'desafio')
    return (
      <>
        <Topo ctx={ctx} direita={sair} />
        <main className="conteudo"><h2 style={{ margin: 0 }}>Verificação em duas etapas</h2><DesafioMfa aoConcluir={carregar} /></main>
      </>
    );
  if (mfa === 'cadastrar')
    return (
      <>
        <Topo ctx={ctx} direita={sair} />
        <main className="conteudo">
          <h2 style={{ margin: 0 }}>Proteja seu acesso</h2>
          <div className="aviso info">Seu cargo acessa dados de toda a empresa. Por segurança, é obrigatório ativar a verificação em duas etapas.</div>
          <CadastrarMfa aoConcluir={carregar} />
        </main>
      </>
    );
  if (ctx.senhaProvisoria)
    return (
      <>
        <Topo ctx={ctx} direita={sair} />
        <main className="conteudo">
          <h2 style={{ margin: 0 }}>Crie a sua senha</h2>
          <div className="aviso info">Você entrou com uma senha temporária. Defina uma senha sua para continuar — ela passa a ser a única válida.</div>
          <TrocaSenhaProvisoria aoConcluir={carregar} />
        </main>
      </>
    );
  if (ctx.termoPendente)
    return (
      <>
        <Topo ctx={ctx} direita={sair} />
        <main className="conteudo">
          <Termo texto={ctx.termo.texto} versao={ctx.termo.versao} aoAceitar={async () => { await api('/api/gestor', { method: 'POST', body: { acao: 'termo' } }); carregar(); }} />
        </main>
      </>
    );

  return <Principal ctx={ctx} recarregar={carregar} sair={sair} abaInicial={(params.get('aba') as Aba) ?? null} como={params.get('como')} />;
}

function Principal({ ctx, recarregar, sair, abaInicial, como }: { ctx: Contexto; recarregar: () => void; sair: React.ReactNode; abaInicial: Aba | null; como: string | null }) {
  const sb = supabaseBrowser();
  const cargos = ctx.atuacao.map((a) => a.cargo);
  // Diretor aprova as do gerente; RH e administração são o último recurso e validam cadastros
  const aprova = cargos.some((c) => [...CARGOS_APROVAM, ...CARGOS_ADMIN, 'diretoria'].includes(c));
  const amplo = ctx.atuacao.some((a) => a.amplo);
  const executivo = amplo || cargos.some((c) => ['coordenador', 'supervisor', 'gerente', 'diretoria'].includes(c));
  const admin = CARGOS_ADMIN.includes(ctx.gestor.cargo) && ctx.atuacao.find((a) => !a.delegado)?.amplo;

  const abas: { id: Aba; rotulo: string }[] = [
    ...(ctx.gestor.cracha ? [{ id: 'nova' as Aba, rotulo: 'Nova justificativa' }] : []),
    ...(aprova ? [{ id: 'pendentes' as Aba, rotulo: 'Pendentes' }] : []),
    { id: 'historico', rotulo: 'Histórico' },
    { id: 'relatorios', rotulo: 'Relatórios' },
    ...(executivo ? [{ id: 'visao' as Aba, rotulo: 'Visão geral' }] : []),
    { id: 'alertas', rotulo: 'Alertas' },
    ...(admin ? [{ id: 'admin' as Aba, rotulo: 'Administração' }] : []),
    { id: 'suporte', rotulo: 'Suporte' },
    { id: 'conta', rotulo: 'Minha conta' },
  ];
  const [aba, setAba] = useState<Aba>(abaInicial && abas.some((a) => a.id === abaInicial) ? abaInicial : abas[0].id);
  const [setores, setSetores] = useState<Opcao[]>(() => cacheSessao.ler<Opcao[]>('setores') ?? []);
  const [turnos, setTurnos] = useState<Opcao[]>(() => cacheSessao.ler<Opcao[]>('turnos') ?? []);
  const [pendentes, setPendentes] = useState(0);
  const [versao, setVersao] = useState(0);
  const [colabRel, setColabRel] = useState<{ id: string; nome: string } | null>(null);
  const [novSuporte, setNovSuporte] = useState(0);
  const [destacar, setDestacar] = useState<string | null>(null);
  const [assinando, setAssinando] = useState(false);
  const podeAssinar = ['admin', 'rh'].includes(ctx.gestor.cargo);
  async function assinar() {
    setAssinando(true);
    const r = await api<{ initPoint?: string }>('/api/assinatura/criar', { method: 'POST', body: {} });
    setAssinando(false);
    if (r.ok && r.j.initPoint) window.location.href = r.j.initPoint;
    else alert(r.j.erro || 'Não foi possível iniciar a assinatura agora.');
  }
  const botaoAssinar = podeAssinar ? (
    <div style={{ marginTop: 10 }}>
      <button className="btn pequeno" onClick={assinar} disabled={assinando}>{assinando ? 'Abrindo…' : 'Assinar agora'}</button>
    </div>
  ) : null;
  useEffect(() => {
    api<{ chamados: { novidade_cliente: boolean }[] }>('/api/suporte').then((r) => r.ok && setNovSuporte(r.j.chamados.filter((c) => c.novidade_cliente).length));
  }, []);

  useEffect(() => {
    sb.from('setores').select('id, nome').eq('ativo', true).order('nome').then(({ data }) => { const o = (data ?? []) as Opcao[]; setSetores(o); cacheSessao.gravar('setores', o); });
    sb.from('turnos').select('id, nome').eq('ativo', true).order('nome').then(({ data }) => { const o = (data ?? []) as Opcao[]; setTurnos(o); cacheSessao.gravar('turnos', o); });
  }, [sb]);

  // Contador de pendências em tempo real
  const contar = useCallback(async () => {
    const [{ count }, { count: c2 }] = await Promise.all([
      sb.from('justificativas').select('id', { count: 'exact', head: true }).eq('status', 'pendente'),
      sb.from('justificativas').select('id', { count: 'exact', head: true }).eq('status', 'aprovado').eq('modalidade', 'antecipada')
        .is('confirmacao', null).lte('pergunta_em', new Date().toISOString()),
    ]);
    setPendentes((count ?? 0) + (c2 ?? 0));
    setVersao((v) => v + 1);
  }, [sb]);

  useEffect(() => {
    if (!aprova) return;
    contar();
    const canal = sb.channel('pendencias').on('postgres_changes', { event: '*', schema: 'public', table: 'justificativas' }, () => contar()).subscribe();
    const t = setInterval(contar, 60000);
    return () => {
      sb.removeChannel(canal);
      clearInterval(t);
    };
  }, [sb, aprova, contar]);

  // Filtros mostram só os setores da área da pessoa (os dados já vêm filtrados pelo banco)
  const nomesArea = new Set(ctx.atuacao.flatMap((a) => a.escopos.map((e) => e.setor)));
  const visiveis = amplo ? setores : setores.filter((s) => nomesArea.has(s.nome));

  return (
    <>
      <Topo ctx={ctx} direita={
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, flexShrink: 0 }}>
          <div style={{ paddingTop: 2 }}>
            <Sininho
              carregar={async () => (await api<{ itens: NotifSininho[]; naoLidas: number }>('/api/gestor/notificacoes')).j}
              marcar={async (id) => { await api('/api/gestor/notificacoes', { method: 'POST', body: id ? { id } : {} }); }}
              aoAbrirItem={(n) => { if ((n.url || '').includes('/painel')) setAba('pendentes'); }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <button onClick={() => setAba('conta')} title="Minha conta" aria-label="Minha conta" style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', lineHeight: 0, borderRadius: '50%', boxShadow: '0 0 0 2px rgba(255,255,255,.3)' }}>
              <Avatar foto={ctx.gestor.foto_url} nome={ctx.gestor.nome} tamanho={42} />
            </button>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}><RelatarProblema como="gestao" />{sair}</span>
          </div>
        </div>
      } />
      <main className="conteudo largo">
        <AtivarAvisos chave={ctx.pushChave ?? undefined} inscrever={async (sub) => (await api('/api/gestor/push', { method: 'POST', body: sub })).ok} />
        {ctx.ciclo?.somenteLeitura && (
          <div className="aviso erro">
            <strong>Piloto encerrado: modo somente leitura.</strong> Histórico, relatórios e exportação continuam disponíveis, mas não entram justificativas, aprovações nem cadastros novos.
            {ctx.ciclo.exclusaoEm ? ` Sem assinatura, os dados serão excluídos em ${new Date(ctx.ciclo.exclusaoEm).toLocaleDateString('pt-BR')}; exporte o que quiser guardar.` : ''}
            {botaoAssinar}
          </div>
        )}
        {!ctx.ciclo?.somenteLeitura && ctx.ciclo?.situacao === 'piloto' && ctx.ciclo.diasRestantes !== null && ctx.ciclo.diasRestantes <= 15 && (
          <div className="aviso alerta">
            <strong>Seu piloto termina em {ctx.ciclo.diasRestantes} dia(s)</strong> ({ctx.ciclo.pilotoFim?.split('-').reverse().join('/')}). Depois disso, sem assinatura, o sistema fica somente para consulta por 30 dias e então os dados são excluídos.
            {botaoAssinar}
          </div>
        )}
        {como && ctx.gestor.cracha !== como && (
          <div className="aviso alerta">
            <strong>Atenção: você está no painel como {ctx.gestor.nome}.</strong> Você veio do app do colaborador com o crachá {como}, que não é o deste login (o navegador já estava conectado com ele).{' '}
            <button className="botao-link" onClick={async () => { memoria.limpar(); cacheSessao.limpar(); await sb.auth.signOut(); window.location.href = '/painel'; }}>Trocar de usuário</button>
          </div>
        )}
        {ctx.atuacao.some((a) => a.delegado) && (
          <div className="aviso info">Você está substituindo {ctx.atuacao.filter((a) => a.delegado).map((a) => a.nome).join(', ')} e vê também a área dele(a).</div>
        )}
        <div className="abas" role="tablist">
          {abas.map((a) => (
            <button key={a.id} className="aba" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}>
              {a.rotulo}
              {a.id === 'pendentes' && pendentes > 0 && <span className="contador">{pendentes}</span>}
              {a.id === 'suporte' && novSuporte > 0 && <span className="contador">{novSuporte}</span>}
            </button>
          ))}
        </div>
        {aba === 'nova' && <NovaJustificativa aoEnviar={recarregar} />}
        {aba === 'pendentes' && <Pendentes ctx={ctx} setores={visiveis} versao={versao} aoVerHistorico={(id) => { setDestacar(id); setAba('historico'); }} />}
        {aba === 'historico' && <Historico setores={visiveis} ctx={ctx} destacar={destacar} />}
        {aba === 'relatorios' && <Relatorios ctx={ctx} setores={visiveis} turnos={turnos} colabInicial={colabRel} />}
        {aba === 'visao' && <VisaoGeral ctx={ctx} />}
        {aba === 'alertas' && <Alertas ctx={ctx} verNoRelatorio={(c) => { setColabRel(c); setAba('relatorios'); }} />}
        {aba === 'admin' && <Admin ctx={ctx} aoMudarEmpresa={recarregar} />}
        {aba === 'suporte' && <AbaSuporte como="gestao" aoMudarNovidades={setNovSuporte} />}
        {aba === 'conta' && <MinhaConta ctx={ctx} aoMudar={recarregar} />}
      </main>
    </>
  );
}
