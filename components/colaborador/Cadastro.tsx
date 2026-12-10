'use client';

import { useState } from 'react';
import type { EmpresaPublica } from '@/lib/empresa';
import { apiColab, fotoParaDataUrl } from '../cliente';

type Setor = { id: string; nome: string; areas: { id: string; nome: string }[] };
type Turno = { id: string; nome: string; inicio: string | null; fim: string | null };

type Props = {
  empresa: EmpresaPublica;
  crachaInicial: string;
  aoVoltar: () => void;
  aoIrPrimeiroAcesso: (cracha: string) => void;
};

function mascaraFone(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
}

const hora = (t: string | null) => (t ? t.slice(0, 5) : '');

/** Autocadastro do colaborador: fica aguardando validação da liderança */
export default function Cadastro({ empresa, crachaInicial, aoVoltar, aoIrPrimeiroAcesso }: Props) {
  const [etapa, setEtapa] = useState<'codigo' | 'dados' | 'enviado'>('codigo');
  const [codigo, setCodigo] = useState('');
  const [setores, setSetores] = useState<Setor[]>([]);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [f, setF] = useState({
    nome: '', setor_id: '', area_id: '', turno_id: '', nascimento: '', cracha: crachaInicial, pin: '', pin2: '', email: '', whatsapp: '',
  });
  const [foto, setFoto] = useState<string | null>(null);
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState('');
  const [irPrimeiro, setIrPrimeiro] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const setor = setores.find((s) => s.id === f.setor_id);
  const areas = setor?.areas ?? [];
  const mud = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function conferir(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (!codigo.trim()) return setErro('Informe o código da empresa.');
    setOcupado(true);
    const r = await apiColab<{ setores: Setor[]; turnos: Turno[] }>(
      `/api/colaborador/cadastro?slug=${encodeURIComponent(empresa.slug)}&codigo=${encodeURIComponent(codigo.trim())}`
    );
    setOcupado(false);
    if (!r.ok) return setErro(r.j.erro || 'Não foi possível conferir o código.');
    setSetores(r.j.setores);
    setTurnos(r.j.turnos);
    if (r.j.turnos.length === 1) setF((x) => ({ ...x, turno_id: r.j.turnos[0].id }));
    setEtapa('dados');
  }

  async function escolherFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0];
    e.target.value = '';
    if (!arq) return;
    setErro('');
    try {
      setFoto(await fotoParaDataUrl(arq));
    } catch (x) {
      setErro((x as Error).message);
    }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setIrPrimeiro(false);
    if (f.nome.trim().split(/\s+/).length < 2) return setErro('Informe seu nome completo.');
    if (!f.setor_id) return setErro('Escolha seu setor.');
    if (areas.length && !f.area_id) return setErro('Escolha sua área.');
    if (!f.turno_id) return setErro('Escolha seu turno.');
    if (f.pin !== f.pin2) return setErro('As senhas não conferem.');
    if (!aceite) return setErro('Leia e aceite o termo para continuar.');
    setOcupado(true);
    const r = await apiColab<{ avisados: number; primeiroAcesso?: boolean }>('/api/colaborador/cadastro', {
      method: 'POST',
      body: {
        slug: empresa.slug, codigo: codigo.trim(), nome: f.nome, setor_id: f.setor_id, area_id: f.area_id || null, turno_id: f.turno_id,
        nascimento: f.nascimento, cracha: f.cracha, pin: f.pin, email: f.email, whatsapp: f.whatsapp, foto, aceite,
      },
    });
    setOcupado(false);
    if (!r.ok) {
      if (r.j.primeiroAcesso) setIrPrimeiro(true);
      return setErro(r.j.erro || 'Não foi possível concluir o cadastro.');
    }
    setEtapa('enviado');
  }

  if (etapa === 'enviado') {
    return (
      <div className="coluna-gap" style={{ textAlign: 'center' }}>
        <h2 style={{ margin: 0, fontSize: 22 }}>Cadastro enviado</h2>
        <p style={{ margin: 0 }}>Sua liderança vai conferir seus dados. Assim que for validado, você entra com o <strong>crachá {f.cracha}</strong> e a senha que criou.</p>
        {f.email && <p className="meta" style={{ margin: 0 }}>Você receberá a resposta em {f.email}.</p>}
        <button className="btn" onClick={aoVoltar}>Voltar para a entrada</button>
      </div>
    );
  }

  if (etapa === 'codigo') {
    return (
      <form onSubmit={conferir} className="coluna-gap">
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>Criar meu cadastro</h2>
          <p className="meta" style={{ margin: 0 }}>Digite o código da empresa. Peça à sua liderança ou ao RH.</p>
        </div>
        <label className="campo">Código da empresa
          <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/\s/g, ''))} autoCapitalize="characters" autoComplete="off" maxLength={20} required autoFocus />
        </label>
        {erro && <div className="aviso erro" role="alert">{erro}</div>}
        <button className="btn" disabled={ocupado}>{ocupado ? 'Conferindo…' : 'Continuar'}</button>
        <button type="button" className="botao-link" onClick={aoVoltar}>Já tenho cadastro</button>
      </form>
    );
  }

  const preenchidos = [f.nome, f.setor_id, f.turno_id, f.nascimento, f.cracha, f.pin].filter(Boolean).length;

  return (
    <form onSubmit={enviar} className="coluna-gap">
      <div>
        <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>Seus dados</h2>
        <p className="meta" style={{ margin: 0 }}>{empresa.nome} · seu cadastro será validado pela sua liderança.</p>
      </div>
      <div className="passos" aria-hidden>{Array.from({ length: 6 }, (_, i) => <span key={i} className={i < preenchidos ? 'feito' : ''} />)}</div>

      <label className="campo">Nome completo
        <input value={f.nome} onChange={mud('nome')} autoComplete="name" maxLength={120} required />
      </label>

      <label className="campo">Setor
        <select value={f.setor_id} onChange={(e) => setF((x) => ({ ...x, setor_id: e.target.value, area_id: '' }))} required>
          <option value="">Escolha…</option>
          {setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
      </label>

      {areas.length > 0 && (
        <label className="campo">Área
          <select value={f.area_id} onChange={mud('area_id')} required>
            <option value="">Escolha…</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>
        </label>
      )}

      <label className="campo">Turno
        <select value={f.turno_id} onChange={mud('turno_id')} required>
          <option value="">Escolha…</option>
          {turnos.map((t) => <option key={t.id} value={t.id}>{t.nome}{t.inicio && t.fim ? ` (${hora(t.inicio)} às ${hora(t.fim)})` : ''}</option>)}
        </select>
      </label>

      <div className="grade2">
        <label className="campo">Data de nascimento
          <input type="date" value={f.nascimento} onChange={mud('nascimento')} required />
        </label>
        <label className="campo">Crachá
          <input inputMode="numeric" value={f.cracha} onChange={(e) => setF((x) => ({ ...x, cracha: e.target.value.replace(/\s/g, '') }))} maxLength={30} required />
        </label>
      </div>

      <div className="grade2">
        <label className="campo">Senha (PIN)
          <input type="password" inputMode="numeric" autoComplete="new-password" pattern="\d{4,6}" maxLength={6} value={f.pin} onChange={(e) => setF((x) => ({ ...x, pin: e.target.value.replace(/\D/g, '') }))} aria-describedby="pin-regra" required />
        </label>
        <label className="campo">Repita a senha
          <input type="password" inputMode="numeric" autoComplete="new-password" pattern="\d{4,6}" maxLength={6} value={f.pin2} onChange={(e) => setF((x) => ({ ...x, pin2: e.target.value.replace(/\D/g, '') }))} required />
        </label>
      </div>
      <span className="dica" id="pin-regra">De 4 a 6 números. Não use sequências (1234) nem repetidos (1111).</span>

      <label className="campo">E-mail <span className="meta">(opcional, para receber as respostas)</span>
        <input type="email" value={f.email} onChange={mud('email')} autoComplete="email" maxLength={160} />
      </label>
      <label className="campo">WhatsApp <span className="meta">(opcional)</span>
        <input type="tel" inputMode="tel" value={f.whatsapp} onChange={(e) => setF((x) => ({ ...x, whatsapp: mascaraFone(e.target.value) }))} placeholder="(65) 99999-9999" autoComplete="tel-national" />
      </label>

      <div className="campo">
        <span>Foto de perfil <span className="meta">(opcional)</span></span>
        <div className="linha-foto">
          {foto ? <img className="avatar grande" src={foto} alt="Sua foto" /> : <div className="avatar grande" aria-hidden>?</div>}
          <div className="coluna-gap" style={{ gap: 6 }}>
            <label className="btn pequeno contorno" style={{ cursor: 'pointer' }}>
              {foto ? 'Trocar foto' : 'Escolher foto'}
              <input type="file" accept="image/*" onChange={escolherFoto} style={{ display: 'none' }} />
            </label>
            {foto && <button type="button" className="botao-link" onClick={() => setFoto(null)}>Remover</button>}
          </div>
        </div>
      </div>

      <div className="cartao" style={{ maxHeight: 200, overflowY: 'auto' }}>
        <div className="rotulo">Termo de ciência (LGPD) · versão {empresa.termo_colaborador_versao}</div>
        <div className="motivo">{empresa.termo_colaborador_texto}</div>
      </div>
      <label className="check"><input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} /> Li e concordo com o termo</label>

      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {irPrimeiro && <button type="button" className="btn contorno" onClick={() => aoIrPrimeiroAcesso(f.cracha)}>Ir para o primeiro acesso</button>}
      <button className="btn" disabled={ocupado}>{ocupado ? 'Enviando…' : 'Enviar cadastro'}</button>
      <button type="button" className="botao-link" onClick={aoVoltar}>Cancelar</button>
    </form>
  );
}
