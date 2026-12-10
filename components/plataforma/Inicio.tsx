'use client';

import type { DadosSaude } from '@/components/SaudeSistema';
import type { Emp } from './Empresas';
import type { Lead } from './Contatos';

export type AbaPlat = 'inicio' | 'chamados' | 'contatos' | 'empresas' | 'saude';
const dias = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);

/** Resumo do que precisa de atenção, com atalhos */
export function Inicio({ saude, leads, empresas, ir, abrirChamado }: { saude: DadosSaude | null; leads: Lead[]; empresas: Emp[]; ir: (a: AbaPlat) => void; abrirChamado: (id: string) => void }) {
  const chamados = saude?.chamados ?? [];
  const responder = chamados.filter((c) => c.novidade_suporte);
  const abertos = chamados.filter((c) => c.status !== 'resolvido');
  const novos = leads.filter((l) => l.status === 'novo');
  const terminando = empresas.filter((e) => e.ativo && e.situacao === 'piloto' && e.piloto_fim && dias(e.piloto_fim) <= 15);
  const errosAbertos = (saude?.erros ?? []).filter((e) => !e.resolvido).length;
  const st = saude?.saude.status ?? 'ok';
  const nada = !responder.length && !novos.length && !terminando.length && st === 'ok' && !errosAbertos;

  return (
    <section className="coluna-gap">
      <div className="cards-inicio">
        <button type="button" className={`card-inicio${responder.length ? ' alerta' : ''}`} onClick={() => ir('chamados')}>
          <span className="card-n">{responder.length}</span>
          <span className="card-t">Chamados esperando resposta</span>
          <span className="card-s">{abertos.length} em aberto no total</span>
        </button>
        <button type="button" className={`card-inicio${novos.length ? ' alerta' : ''}`} onClick={() => ir('contatos')}>
          <span className="card-n">{novos.length}</span>
          <span className="card-t">Contatos novos do site</span>
          <span className="card-s">{leads.filter((l) => l.status === 'em_contato').length} em contato · {leads.filter((l) => l.status === 'piloto').length} em piloto</span>
        </button>
        <button type="button" className={`card-inicio${terminando.length ? ' atencao' : ''}`} onClick={() => ir('empresas')}>
          <span className="card-n">{empresas.filter((e) => e.ativo && e.situacao !== 'somente_leitura').length}</span>
          <span className="card-t">Empresas ativas</span>
          <span className="card-s">{terminando.length ? `${terminando.length} piloto(s) terminam em até 15 dias` : `${empresas.filter((e) => e.situacao === 'piloto').length} em piloto`}</span>
        </button>
        <button type="button" className={`card-inicio${st === 'erro' ? ' alerta' : st === 'atencao' || errosAbertos ? ' atencao' : ' ok'}`} onClick={() => ir('saude')}>
          <span className="card-n">{st === 'ok' ? 'OK' : st === 'atencao' ? '!' : '✕'}</span>
          <span className="card-t">Saúde do sistema</span>
          <span className="card-s">{errosAbertos ? `${errosAbertos} erro(s) em aberto` : 'nenhum erro em aberto'}</span>
        </button>
      </div>

      {nada && <div className="aviso ok">Tudo em dia: nenhum chamado esperando, nenhum contato novo e o sistema está saudável.</div>}

      {responder.length > 0 && (
        <div className="painel-sec">
          <h2>Responder agora</h2>
          <ul className="lista-simples">
            {responder.slice(0, 5).map((c) => (
              <li key={c.id}><button type="button" className="botao-link" onClick={() => abrirChamado(c.id)}><strong>{c.assunto}</strong></button> <span className="meta">· {c.empresa_nome ?? 'sem empresa'} · {c.protocolo}</span></li>
            ))}
          </ul>
        </div>
      )}
      {novos.length > 0 && (
        <div className="painel-sec">
          <h2>Contatos novos</h2>
          <ul className="lista-simples">
            {novos.slice(0, 5).map((l) => (
              <li key={l.id}><button type="button" className="botao-link" onClick={() => ir('contatos')}><strong>{l.empresa}</strong></button> <span className="meta">· {l.nome} · {l.colaboradores ?? 'porte não informado'} · {new Date(l.criado_em).toLocaleDateString('pt-BR')}</span></li>
            ))}
          </ul>
        </div>
      )}
      {terminando.length > 0 && (
        <div className="painel-sec">
          <h2>Pilotos terminando</h2>
          <ul className="lista-simples">
            {terminando.map((e) => (
              <li key={e.id}><button type="button" className="botao-link" onClick={() => ir('empresas')}><strong>{e.nome}</strong></button> <span className="meta">· termina em {dias(e.piloto_fim!)} dia(s) · {e.colaboradores} colaboradores · {e.mes} justificativas no mês</span></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
