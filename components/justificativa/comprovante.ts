// Comprovante de registro de justificativa em PDF (gerado no próprio aparelho, sem servidor).

export type DadosComprovante = {
  empresaNome: string;
  protocolo: string;
  statusLabel: string;
  registradoEm: string; // ISO
  linhas: [string, string][]; // rótulo, valor (vindas de linhasJustificativa)
};

const VERDE: [number, number, number] = [14, 90, 67];
const CINZA: [number, number, number] = [90, 95, 102];
const CLARO: [number, number, number] = [246, 243, 242];

function dataHora(iso: string) {
  try {
    return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Cuiaba', dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

/** Gera e baixa o comprovante em PDF. */
export async function baixarComprovante(d: DadosComprovante) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const M = 48;
  let y = 0;

  // Faixa superior
  doc.setFillColor(...VERDE);
  doc.rect(0, 0, W, 64, 'F');
  // Check branco
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(2.2);
  doc.line(M, 34, M + 7, 41);
  doc.line(M + 7, 41, M + 20, 24);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('Justificativas Digitais', M + 32, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Comprovante', W - M, 38, { align: 'right' });

  y = 104;
  doc.setTextColor(20, 23, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text('Comprovante de registro', M, y);
  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...CINZA);
  doc.text(d.empresaNome, M, y);

  // Caixa do protocolo
  y += 16;
  doc.setFillColor(...CLARO);
  doc.roundedRect(M, y, W - 2 * M, 54, 6, 6, 'F');
  doc.setTextColor(...CINZA);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('PROTOCOLO', M + 16, y + 20);
  doc.setTextColor(...VERDE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(d.protocolo, M + 16, y + 42);
  doc.setTextColor(...CINZA);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Situação atual', W - M - 16, y + 20, { align: 'right' });
  doc.setTextColor(20, 23, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(d.statusLabel, W - M - 16, y + 42, { align: 'right' });
  y += 54 + 26;

  // Linhas de detalhe
  doc.setFontSize(11);
  for (const [rot, val] of d.linhas) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...CINZA);
    doc.text(String(rot), M, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(20, 23, 26);
    const texto = doc.splitTextToSize(String(val ?? ''), W - 2 * M - 150);
    doc.text(texto, M + 150, y);
    const alt = Array.isArray(texto) ? texto.length : 1;
    y += 16 * alt + 6;
    doc.setDrawColor(228, 224, 221);
    doc.setLineWidth(0.5);
    doc.line(M, y - 6, W - M, y - 6);
    if (y > 740) {
      doc.addPage();
      y = 72;
    }
  }

  // Rodapé
  y += 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...CINZA);
  const nota = doc.splitTextToSize(
    `Este documento comprova o registro da justificativa no sistema em ${dataHora(d.registradoEm)}. ` +
      'O resultado da aprovação aparece no aplicativo. Guarde este comprovante.',
    W - 2 * M
  );
  doc.text(nota, M, y);

  // Carimbo de geração no rodapé da página
  doc.setFontSize(8);
  doc.setTextColor(150, 155, 160);
  doc.text(`Gerado em ${dataHora(new Date().toISOString())} · Justificativas Digitais`, M, doc.internal.pageSize.getHeight() - 28);

  doc.save(`Comprovante ${d.protocolo}.pdf`);
}
