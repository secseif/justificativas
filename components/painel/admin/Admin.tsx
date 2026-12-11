'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../../cliente';
import Crud, { type Opcoes } from './Crud';
import PromoverGestor from './PromoverGestor';
import Configuracoes from './Configuracoes';
import Importar from './Importar';
import Integracoes from './Integracoes';
import Auditoria from './Auditoria';
import type { Contexto } from '../tipos';

const MENU: { grupo: string; itens: { id: string; rotulo: string; soAdmin?: boolean }[] }[] = [
  { grupo: 'Empresa', itens: [{ id: 'config', rotulo: 'Configurações' }, { id: 'unidades', rotulo: 'Unidades' }, { id: 'setores', rotulo: 'Setores' }, { id: 'areas', rotulo: 'Áreas' }, { id: 'turnos', rotulo: 'Turnos' }, { id: 'motivos', rotulo: 'Motivos' }] },
  { grupo: 'Pessoas', itens: [{ id: 'colaboradores', rotulo: 'Colaboradores' }, { id: 'importar', rotulo: 'Importar planilha' }, { id: 'gestores', rotulo: 'Gestão e acessos' }, { id: 'promover', rotulo: 'Promover para gestão' }, { id: 'delegacoes', rotulo: 'Substituições' }] },
  { grupo: 'Fluxo', itens: [{ id: 'regras', rotulo: 'Regras de aprovação' }] },
  { grupo: 'Conformidade', itens: [{ id: 'solicitacoes', rotulo: 'Solicitações LGPD' }, { id: 'auditoria', rotulo: 'Auditoria' }] },
  { grupo: 'Integrações', itens: [{ id: 'integracoes', rotulo: 'Ponto, ERP, webhooks', soAdmin: true }] },
];

export default function Admin({ ctx, aoMudarEmpresa }: { ctx: Contexto; aoMudarEmpresa: () => void }) {
  const [sec, setSec] = useState('config');
  const [opcoes, setOpcoes] = useState<Opcoes>({ setores: [], turnos: [], gestores: [], areas: [], unidades: [] });

  const carregarOpcoes = useCallback(async () => {
    const [s, t, g, a, u] = await Promise.all([
      api<{ linhas: { id: string; nome: string }[] }>('/api/admin/setores?por=200&ativos=1'),
      api<{ linhas: { id: string; nome: string }[] }>('/api/admin/turnos?por=200&ativos=1'),
      api<{ linhas: { id: string; nome: string }[] }>('/api/admin/gestores?por=200&ativos=1'),
      api<{ linhas: { id: string; nome: string; setor_id: string }[] }>('/api/admin/areas?por=200&ativos=1'),
      api<{ linhas: { id: string; nome: string }[] }>('/api/admin/unidades?por=200&ativos=1'),
    ]);
    setOpcoes({
      setores: s.j.linhas?.map((x) => ({ id: x.id, nome: x.nome })) ?? [],
      turnos: t.j.linhas?.map((x) => ({ id: x.id, nome: x.nome })) ?? [],
      gestores: g.j.linhas?.map((x) => ({ id: x.id, nome: x.nome })) ?? [],
      areas: a.j.linhas?.map((x) => ({ id: x.id, nome: x.nome, setor_id: x.setor_id })) ?? [],
      unidades: u.j.linhas?.map((x) => ({ id: x.id, nome: x.nome })) ?? [],
    });
  }, []);

  useEffect(() => {
    carregarOpcoes();
  }, [carregarOpcoes]);

  const ehAdmin = ctx.gestor.cargo === 'admin';

  return (
    <div className="admin">
      <nav className="admin-menu" aria-label="Administração">
        {MENU.map((g) => (
          <div key={g.grupo} style={{ display: 'contents' }}>
            <div className="grupo">{g.grupo}</div>
            {g.itens.filter((i) => !i.soAdmin || ehAdmin).map((i) => (
              <button key={i.id} aria-current={sec === i.id ? 'page' : undefined} onClick={() => setSec(i.id)}>{i.rotulo}</button>
            ))}
          </div>
        ))}
      </nav>
      <div style={{ minWidth: 0 }}>
        {sec === 'config' && <Configuracoes aoMudar={aoMudarEmpresa} />}
        {sec === 'promover' && <PromoverGestor />}
        {sec === 'importar' && <Importar aoMudar={carregarOpcoes} />}
        {sec === 'integracoes' && <Integracoes opcoes={opcoes} />}
        {sec === 'auditoria' && <Auditoria />}
        {['unidades', 'setores', 'areas', 'turnos', 'motivos', 'colaboradores', 'gestores', 'delegacoes', 'regras', 'solicitacoes'].includes(sec) && (
          <Crud key={sec} recurso={sec} opcoes={opcoes} aoMudar={carregarOpcoes} />
        )}
      </div>
    </div>
  );
}
