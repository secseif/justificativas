'use client';

import { useEffect } from 'react';
import { appInstalado, entradaLembrada } from '@/lib/entrada';

/**
 * No app instalado (tela de início), se a última entrada neste aparelho foi pela gestão,
 * pula a tela de crachá e abre direto o login da gestão (/painel). No navegador comum
 * não faz nada — a pessoa continua escolhendo normalmente.
 */
export function EntradaPreferida() {
  useEffect(() => {
    if (!appInstalado()) return;
    if (window.location.pathname.startsWith('/painel')) return;
    if (entradaLembrada() === 'gestao') window.location.replace('/painel');
  }, []);
  return null;
}
