/** Código de protocolo legível, derivado do id da justificativa (determinístico, sem coluna nova). */
export function protocolo(id: string): string {
  const hex = (id || '').replace(/[^a-fA-F0-9]/g, '').slice(0, 8).toUpperCase();
  return `JD-${hex || '00000000'}`;
}
