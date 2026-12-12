'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, prepararArquivo } from '@/components/cliente';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { Formulario, type DadosFormulario } from '@/components/justificativa/Formulario';

/**
 * O gestor registra a PRÓPRIA justificativa pelo painel (sem precisar sair para o app do colaborador).
 * Usa o mesmo formulário do colaborador; o envio vai pela rota /api/gestor/justificativa.
 */
export default function NovaJustificativa({ aoEnviar }: { aoEnviar?: () => void }) {
  const [dados, setDados] = useState<(DadosFormulario & { empresaNome?: string }) | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    const r = await api<DadosFormulario & { empresaNome?: string }>('/api/gestor/justificativa');
    setCarregando(false);
    if (!r.ok) return setErro(r.j.erro || 'Não foi possível carregar.');
    setDados(r.j);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  async function subirAnexo(justificativaId: string, f: File) {
    const { arquivo, tipo, nome } = await prepararArquivo(f);
    const prep = await api<{ caminho: string; token: string }>('/api/anexos', {
      method: 'POST',
      body: { etapa: 'preparar', justificativa_id: justificativaId, tipo, tamanho: arquivo.size },
    });
    if (!prep.ok) throw new Error(prep.j.erro || 'Não foi possível enviar o arquivo.');
    const { error } = await supabaseBrowser().storage.from('anexos').uploadToSignedUrl(prep.j.caminho, prep.j.token, arquivo, { contentType: tipo });
    if (error) throw new Error('Falha no envio do arquivo. Verifique a conexão.');
    const conf = await api('/api/anexos', {
      method: 'POST',
      body: { etapa: 'confirmar', justificativa_id: justificativaId, caminho: prep.j.caminho, nome, tipo, tamanho: arquivo.size },
    });
    if (!conf.ok) throw new Error((conf.j as { erro?: string }).erro || 'Não foi possível registrar o arquivo.');
  }

  if (carregando) return <div className="meta">Carregando…</div>;
  if (erro || !dados)
    return (
      <div className="coluna-gap">
        <div className="aviso erro" role="alert">{erro || 'Não foi possível carregar.'}</div>
        <button className="btn contorno" onClick={carregar}>Tentar de novo</button>
      </div>
    );

  return (
    <div className="coluna-gap">
      <div className="aviso info">Você está registrando a <strong>sua própria</strong> justificativa (crachá {dados.colaborador.cracha}). Ela segue para a aprovação do seu superior, igual à de qualquer colaborador.</div>
      <Formulario
        eu={dados}
        quiosque={false}
        empresaNome={dados.empresaNome}
        aoEnviar={() => aoEnviar?.()}
        enviar={(body) => api('/api/gestor/justificativa', { method: 'POST', body })}
        subirAnexo={subirAnexo}
      />
    </div>
  );
}
