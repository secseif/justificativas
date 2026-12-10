export const metadata = { title: 'Política de privacidade · Justificativas' };

/**
 * MODELO — revise com o jurídico/encarregado (DPO) da empresa antes de publicar.
 * Substitua os campos entre [COLCHETES].
 */
export default function Privacidade() {
  return (
    <main className="documento">
      <p className="meta">Modelo — versão 1 · revisar com o jurídico antes de publicar</p>
      <h1>Política de privacidade do sistema de justificativas</h1>

      <h2>1. Quem trata seus dados</h2>
      <p>O controlador dos dados é a empresa empregadora <strong>[RAZÃO SOCIAL], CNPJ [CNPJ]</strong>. O sistema é operado por <strong>[NOME DO FORNECEDOR]</strong>, que atua como operador, seguindo instruções do controlador. Encarregado (DPO): <strong>[NOME] — [E-MAIL DO ENCARREGADO]</strong>.</p>

      <h2>2. Quais dados</h2>
      <p>Nome, crachá, matrícula, setor, turno, data de nascimento (somente para confirmar seu primeiro acesso), e-mail e telefone (opcionais), datas e horários das ocorrências, motivos informados, comprovantes anexados e registros de acesso (data, hora, IP). Motivos e atestados de saúde são <strong>dados sensíveis</strong> (LGPD, art. 11).</p>

      <h2>3. Para quê e com qual base legal</h2>
      <ul>
        <li>Registrar e aprovar justificativas de jornada — cumprimento de obrigação legal e execução do contrato de trabalho (LGPD, art. 7º, II e V).</li>
        <li>Dados de saúde — cumprimento de obrigação legal e exercício regular de direitos em contrato de trabalho (art. 11, II, “a” e “d”).</li>
        <li>Segurança e prevenção a fraudes (registros de acesso) — legítimo interesse e obrigação legal (Marco Civil da Internet).</li>
        <li>Comprovar presença na unidade ao confirmar comparecimento ou horário real — legítimo interesse e prevenção a fraudes. A localização é lida uma única vez, no momento da confirmação; guardamos só a distância até a unidade, a precisão e o endereço IP, nunca as coordenadas.</li>
      </ul>

      <h2>4. Quem acessa</h2>
      <p>Somente sua liderança direta, coordenação, supervisão, analistas e RH da sua área, conforme o cargo. Atestados só são abertos por perfis autorizados, e cada acesso fica registrado. Os dados podem ser enviados ao sistema de ponto/folha da empresa para lançamento. Não vendemos nem compartilhamos dados para marketing.</p>

      <h2>5. Onde ficam e por quanto tempo</h2>
      <p>Em servidores em nuvem ([REGIÃO DO SUPABASE, ex.: São Paulo — sa-east-1]) com criptografia em trânsito e em repouso. São mantidos por <strong>[5] anos</strong> (prazo prescricional trabalhista) e apagados automaticamente depois.</p>

      <h2>6. Seus direitos</h2>
      <p>Pelo próprio aplicativo (aba “Meus dados”) você pode baixar todos os seus dados e pedir correção ou exclusão. A resposta é dada em até 15 dias. Alguns dados precisam ser mantidos por obrigação legal mesmo após o pedido. Você também pode falar com o encarregado ou com a ANPD.</p>

      <h2>7. Segurança</h2>
      <p>PIN pessoal com bloqueio após tentativas erradas, verificação em duas etapas para perfis com acesso amplo, controle de acesso por setor aplicado no banco de dados, trilha de auditoria imutável, links temporários para comprovantes e cópias de segurança diárias.</p>

      <h2>8. Contato</h2>
      <p>[E-MAIL DO ENCARREGADO] · [TELEFONE]</p>
    </main>
  );
}
