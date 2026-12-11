'use client';

import { useEffect, useRef, useState } from 'react';
import type { EmpresaPublica } from '@/lib/empresa';
import { apiColab } from '../cliente';
import Cadastro from './Cadastro';

type Props = {
  empresa: EmpresaPublica;
  quiosque: boolean;
  aoEntrar: (token: string | null) => void;
};

/** Teclado numérico grande (quiosque) */
function Teclado({ valor, setValor, max, aoConfirmar }: { valor: string; setValor: (v: string) => void; max: number; aoConfirmar: () => void }) {
  return (
    <div className="teclado">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <button key={d} type="button" className="tecla" onClick={() => valor.length < max && setValor(valor + d)}>{d}</button>
      ))}
      <button type="button" className="tecla acao" onClick={() => setValor(valor.slice(0, -1))} aria-label="Apagar">Apagar</button>
      <button type="button" className="tecla" onClick={() => valor.length < max && setValor(valor + '0')}>0</button>
      <button type="button" className="tecla acao" onClick={aoConfirmar}>OK</button>
    </div>
  );
}

/** Leitura do crachá pela câmera (código de barras/QR), quando o navegador suporta */
function LeitorCamera({ aoLer, aoFechar }: { aoLer: (v: string) => void; aoFechar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let parar = false;
    let stream: MediaStream | null = null;
    (async () => {
      const BD = (window as unknown as { BarcodeDetector?: new (o?: unknown) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      if (!BD) return setErro('Este aparelho não lê códigos pela câmera. Use o leitor ou digite o crachá.');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const det = new BD();
        while (!parar) {
          const r = await det.detect(video.current).catch(() => []);
          if (r[0]?.rawValue) {
            aoLer(r[0].rawValue.trim());
            return;
          }
          await new Promise((s) => setTimeout(s, 250));
        }
      } catch {
        setErro('Não foi possível abrir a câmera.');
      }
    })();
    return () => {
      parar = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [aoLer]);
  return (
    <div className="coluna-gap">
      {erro ? <div className="aviso erro">{erro}</div> : <video ref={video} className="video-leitor" muted playsInline />}
      <button type="button" className="btn contorno" onClick={aoFechar}>Voltar</button>
    </div>
  );
}

export default function Acesso({ empresa, quiosque, aoEntrar }: Props) {
  const [etapa, setEtapa] = useState<'cracha' | 'pin' | 'primeiro' | 'cadastro'>(quiosque ? 'cracha' : 'pin');
  const [cracha, setCracha] = useState('');
  const [pin, setPin] = useState('');
  const [nasc, setNasc] = useState('');
  const [pin2, setPin2] = useState('');
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [camera, setCamera] = useState(false);
  const [semCadastro, setSemCadastro] = useState(false);
  const [aguardando, setAguardando] = useState(false);
  const [reset, setReset] = useState(false); // 'Esqueci meu PIN': redefine o PIN com a data de nascimento
  const entradaCracha = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (quiosque && etapa === 'cracha') entradaCracha.current?.focus();
  }, [quiosque, etapa]);

  async function entrar(e?: React.FormEvent) {
    e?.preventDefault();
    setErro('');
    if (!cracha.trim() || !pin) return setErro('Informe crachá e PIN.');
    setOcupado(true);
    const r = await apiColab<{ token?: string; primeiroAcesso?: boolean; cadastroPendente?: boolean }>('/api/colaborador/entrar', {
      method: 'POST',
      body: { slug: empresa.slug, cracha: cracha.trim(), pin, quiosque },
    });
    setOcupado(false);
    if (r.status === 409 && r.j.primeiroAcesso) {
      setPin('');
      setReset(false);
      return setEtapa('primeiro');
    }
    if (!r.ok) {
      setPin('');
      setAguardando(!!r.j.cadastroPendente);
      return setErro(r.j.erro || 'Não foi possível entrar.');
    }
    aoEntrar(r.j.token ?? null);
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (pin !== pin2) return setErro('Os PINs não conferem.');
    if (!reset && !aceite) return setErro('Leia e aceite o termo para continuar.');
    setOcupado(true);
    const r = await apiColab<{ token?: string; semCadastro?: boolean }>('/api/colaborador/primeiro-acesso', {
      method: 'POST',
      body: { slug: empresa.slug, cracha: cracha.trim(), nascimento: nasc, pin, aceite: reset ? true : aceite, quiosque, reset },
    });
    setOcupado(false);
    if (!r.ok) {
      setSemCadastro(!!r.j.semCadastro && empresa.autocadastro);
      return setErro(r.j.erro || 'Não foi possível concluir.');
    }
    aoEntrar(r.j.token ?? null);
  }

  if (etapa === 'cadastro') {
    return (
      <Cadastro
        empresa={empresa}
        crachaInicial={cracha.trim()}
        aoVoltar={() => { setEtapa(quiosque ? 'cracha' : 'pin'); setErro(''); setPin(''); }}
        aoIrPrimeiroAcesso={(c) => { setCracha(c); setErro(''); setPin(''); setReset(false); setEtapa('primeiro'); }}
      />
    );
  }

  if (etapa === 'primeiro') {
    return (
      <form onSubmit={criar} className="coluna-gap">
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>{reset ? 'Redefinir meu PIN' : 'Primeiro acesso'}</h2>
          <p className="meta" style={{ margin: 0 }}>{reset ? 'Confirme sua data de nascimento e crie um novo PIN de 4 a 6 números.' : 'Informe sua data de nascimento e crie um PIN de 4 a 6 números. O PIN é pessoal: não compartilhe.'}</p>
        </div>
        <div className="fixo">Crachá {cracha}</div>
        <label className="campo">Data de nascimento
          <input type="date" value={nasc} onChange={(e) => setNasc(e.target.value)} required />
        </label>
        <div className="grade2">
          <label className="campo">Novo PIN
            <input type="password" inputMode="numeric" autoComplete="new-password" pattern="\d{4,6}" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} required />
          </label>
          <label className="campo">Repita o PIN
            <input type="password" inputMode="numeric" autoComplete="new-password" pattern="\d{4,6}" maxLength={6} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} required />
          </label>
        </div>
        {!reset && (
          <>
            <div className="cartao" style={{ maxHeight: 220, overflowY: 'auto' }}>
              <div className="rotulo">Termo de ciência (LGPD) · versão {empresa.termo_colaborador_versao}</div>
              <div className="motivo">{empresa.termo_colaborador_texto}</div>
            </div>
            <label className="check"><input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} /> Li e concordo com o termo</label>
          </>
        )}
        {erro && <div className="aviso erro" role="alert">{erro}</div>}
        {semCadastro && <button type="button" className="btn contorno" onClick={() => { setErro(''); setSemCadastro(false); setEtapa('cadastro'); }}>Fazer meu cadastro</button>}
        <button className="btn" disabled={ocupado}>{ocupado ? 'Salvando…' : reset ? 'Redefinir PIN e entrar' : 'Criar PIN e entrar'}</button>
        <button type="button" className="botao-link" onClick={() => { setEtapa(quiosque ? 'cracha' : 'pin'); setErro(''); setReset(false); }}>Voltar</button>
        <p className="meta" style={{ margin: 0 }}>A data fica salva no seu cadastro e será pedida se você precisar criar um novo PIN.</p>
      </form>
    );
  }

  if (quiosque && etapa === 'cracha') {
    if (camera)
      return <LeitorCamera aoLer={(v) => { setCracha(v); setCamera(false); setEtapa('pin'); }} aoFechar={() => setCamera(false)} />;
    return (
      <form
        className="coluna-gap"
        onSubmit={(e) => {
          e.preventDefault();
          if (cracha.trim()) { setEtapa('pin'); setErro(''); }
        }}
      >
        <h2 style={{ margin: 0, fontSize: 24, textAlign: 'center' }}>Passe o crachá no leitor</h2>
        <p className="meta" style={{ textAlign: 'center', margin: 0 }}>ou digite o número</p>
        <input
          ref={entradaCracha}
          className="visor"
          aria-label="Número do crachá"
          value={cracha}
          onChange={(e) => setCracha(e.target.value.trim())}
          autoComplete="off"
          inputMode="none"
        />
        <Teclado valor={cracha} setValor={setCracha} max={20} aoConfirmar={() => cracha && setEtapa('pin')} />
        <button type="button" className="btn contorno" onClick={() => setCamera(true)}>Ler crachá pela câmera</button>
        {erro && <div className="aviso erro" role="alert">{erro}</div>}
      </form>
    );
  }

  return (
    <form onSubmit={entrar} className="coluna-gap">
      {quiosque ? (
        <>
          <h2 style={{ margin: 0, fontSize: 24, textAlign: 'center' }}>Digite seu PIN</h2>
          <p className="meta" style={{ textAlign: 'center', margin: 0 }}>Crachá {cracha}</p>
          <div className="visor" aria-live="polite" aria-label={`${pin.length} dígitos`}>{'•'.repeat(pin.length) || ' '}</div>
          <Teclado valor={pin} setValor={setPin} max={6} aoConfirmar={() => entrar()} />
          <button type="button" className="btn contorno" onClick={() => { setEtapa('cracha'); setCracha(''); setPin(''); setErro(''); }}>Trocar crachá</button>
        </>
      ) : (
        <>
          <div>
            <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>Entrar</h2>
            <p className="meta" style={{ margin: 0 }}>Use o número do seu crachá e seu PIN pessoal.</p>
          </div>
          <label className="campo">Crachá
            <input inputMode="numeric" autoComplete="username" value={cracha} onChange={(e) => setCracha(e.target.value)} required />
          </label>
          <div className="campo">
            <label className="campo" htmlFor="pin-pessoal">PIN</label>
            <input id="pin-pessoal" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} aria-describedby="pin-dica" />
            <span className="dica" id="pin-dica">4 a 6 números. É pessoal: não compartilhe.</span>
          </div>
          <button className="btn" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
        </>
      )}
      {erro && <div className={`aviso ${aguardando ? 'info' : 'erro'}`} role="alert">{erro}</div>}
      {!quiosque && (
        <button type="button" className="botao-link" onClick={() => { if (!cracha.trim()) return setErro('Digite o crachá primeiro.'); setErro(''); setReset(false); setEtapa('primeiro'); }}>
          Primeiro acesso / criar PIN
        </button>
      )}
      {!quiosque && (
        <button type="button" className="botao-link" onClick={() => { if (!cracha.trim()) return setErro('Digite o crachá primeiro.'); setErro(''); setReset(true); setPin(''); setPin2(''); setNasc(''); setEtapa('primeiro'); }}>
          Esqueci meu PIN
        </button>
      )}
      {!quiosque && empresa.autocadastro && (
        <button type="button" className="btn contorno" onClick={() => { setErro(''); setEtapa('cadastro'); }}>
          Não tenho cadastro
        </button>
      )}
    </form>
  );
}
