export const metadata = { title: 'Termos de uso · Justificativas' };

/** MODELO — revise com o jurídico antes de publicar. */
export default function Termos() {
  return (
    <main className="documento">
      <p className="meta">Modelo — versão 1 · revisar com o jurídico antes de publicar</p>
      <h1>Termos de uso</h1>

      <h2>1. Objeto</h2>
      <p>O sistema permite que colaboradores de <strong>[RAZÃO SOCIAL]</strong> registrem justificativas de saída antecipada, chegada atrasada ou adiantada, saída para intervalo e falta, e que a liderança as analise e aprove.</p>

      <h2>2. Acesso</h2>
      <p>O acesso do colaborador é pessoal, pelo crachá e PIN. O PIN não deve ser compartilhado. O uso do acesso de outra pessoa é proibido e pode gerar medidas disciplinares. A gestão acessa com e-mail corporativo e, quando exigido, verificação em duas etapas.</p>

      <h2>3. Veracidade</h2>
      <p>O colaborador declara que as informações e documentos enviados são verdadeiros. Documentos falsos podem configurar falta grave e crime.</p>

      <h2>4. Aprovação</h2>
      <p>O envio não significa aprovação automática. A decisão segue as regras internas da empresa e a legislação trabalhista. Em caso de recusa, o motivo é informado ao colaborador.</p>

      <h2>5. Disponibilidade</h2>
      <p>O serviço é oferecido com meta de disponibilidade de [99,5]% ao mês, exceto manutenções programadas. Em caso de indisponibilidade, procure a liderança pelos meios habituais.</p>

      <h2>6. Registros</h2>
      <p>As ações no sistema são registradas (data, hora, IP) para segurança e prova, conforme a política de privacidade.</p>

      <h2>7. Alterações</h2>
      <p>Estes termos podem ser atualizados. Mudanças relevantes serão apresentadas para novo aceite no aplicativo.</p>

      <p className="meta">Foro: [CIDADE/UF]. Última atualização: [DATA].</p>
    </main>
  );
}
