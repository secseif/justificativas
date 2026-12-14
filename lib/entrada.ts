'use client';

/**
 * Lembra, neste aparelho, por onde a pessoa costuma entrar: pela gestão (/painel)
 * ou pelo crachá do colaborador. Serve para o app instalado abrir direto no lugar certo.
 */
const CHAVE = 'jd_entrada';
export type Entrada = 'gestao' | 'colaborador';

export function lembrarEntrada(v: Entrada) {
  try {
    localStorage.setItem(CHAVE, v);
  } catch {}
}

export function entradaLembrada(): Entrada | null {
  try {
    const v = localStorage.getItem(CHAVE);
    return v === 'gestao' || v === 'colaborador' ? v : null;
  } catch {
    return null;
  }
}

/** true quando está rodando como app instalado (tela de início), não no navegador */
export function appInstalado(): boolean {
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}
