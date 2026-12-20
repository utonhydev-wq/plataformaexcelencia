import assert from 'node:assert/strict';
import test from 'node:test';
import handler, {
  buildMailOptions,
  escapeHtml,
  isAuthorizedAdminEmail,
  normalizeRecipients,
  normalizeSmtpPassword,
  renderEmailTemplate,
  sanitizePortalUrl,
  stripHeaderControlChars,
} from './send-email';

test('escapeHtml neutralizes HTML injection characters cleanly', () => {
  const escaped = escapeHtml(`<script>alert("x")</script> & 'ok'`);
  assert.equal(escaped, '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;ok&#39;');
});

test('stripHeaderControlChars removes CRLF injection characters', () => {
  const clean = stripHeaderControlChars('Tema\r\nBcc: evil@attacker.com\nFinal');
  assert.equal(clean, 'Tema Bcc: evil@attacker.com Final');
  assert.ok(!clean.includes('\r') && !clean.includes('\n'));
});

test('sanitizePortalUrl permits http/https and rejects javascript/data schemes', () => {
  assert.equal(
    sanitizePortalUrl('https://excelencia.vercel.app///'),
    'https://excelencia.vercel.app'
  );
  assert.equal(
    sanitizePortalUrl('javascript:alert(1)', 'https://fallback.vercel.app'),
    'https://fallback.vercel.app'
  );
  assert.equal(
    sanitizePortalUrl('data:text/html,hi'),
    'https://plataformaexcelencia.vercel.app'
  );
});

test('normalizeSmtpPassword strips spaces from Google 16-char App Passwords', () => {
  assert.equal(normalizeSmtpPassword('abcd efgh ijkl mnop'), 'abcdefghijklmnop');
  assert.equal(normalizeSmtpPassword('  ab\tcd\nef  '), 'abcdef');
});

test('normalizeRecipients deduplicates, lowercases, and rejects invalid emails', () => {
  const list = normalizeRecipients({
    type: 'notice',
    to: 'Aluno1@Exemplo.com ',
    recipients: [
      'aluno1@exemplo.com',
      'aluno2@exemplo.com',
      { email: 'ALUNO3@EXEMPLO.COM' },
      'invalido-sem-arroba',
      '',
    ],
  });
  assert.deepEqual(list, ['aluno1@exemplo.com', 'aluno2@exemplo.com', 'aluno3@exemplo.com']);
});

test('isAuthorizedAdminEmail only accepts official admin email', () => {
  assert.equal(isAuthorizedAdminEmail('FELIPHENRY41@GMAIL.COM', 'feliphenry41@gmail.com'), true);
  assert.equal(isAuthorizedAdminEmail('aluno@exemplo.com', 'feliphenry41@gmail.com'), false);
  assert.equal(isAuthorizedAdminEmail('', 'feliphenry41@gmail.com'), false);
});

test('renderEmailTemplate builds clean, natural personal emails for all 4 types with spam-safe subjects and plain text', () => {
  const portalUrl = 'https://portal.excelencia.edu.br';
  const spammySubjectPattern = /URGENTE|SENHA|CLIQUE AQUI/i;

  const welcome = renderEmailTemplate(
    {
      type: 'welcome',
      to: 'clara@aluno.edu.br',
      studentName: 'Clara <script>Mendes</script>',
      studentCode: 'PE-2027-0001',
      loginEmail: 'clara@aluno.edu.br',
      initialPassword: 'Senha<123>',
    },
    portalUrl
  );
  assert.equal(welcome.subject, 'Acesso liberado — Plataforma Excelência');
  assert.ok(!spammySubjectPattern.test(welcome.subject));
  assert.ok(welcome.html.includes('background-color:#FFFFFF'));
  assert.ok(!welcome.html.includes('#090E1A'));
  assert.ok(welcome.html.includes('Ol&#225;, Clara,'));
  assert.ok(welcome.html.includes('PE-2027-0001'));
  assert.ok(welcome.html.includes('Senha&lt;123&gt;'));
  assert.ok(!welcome.html.includes('<script>'));
  assert.ok(welcome.html.includes('Se preferir, acesse diretamente por:'));
  assert.ok(welcome.html.includes(portalUrl));
  assert.ok(welcome.html.includes('Prof. Felipe Henry'));
  assert.ok(welcome.html.includes("responda este e-mail com um &#39;Ok&#39;"));
  assert.ok(welcome.text.includes('Olá, Clara,'));
  assert.ok(welcome.text.includes(`Se preferir, acesse diretamente por: ${portalUrl}`));
  assert.ok(welcome.text.includes('Atenciosamente,\nProf. Felipe Henry — Plataforma Excelência'));
  assert.ok(welcome.text.includes("responda este e-mail com um 'Ok'"));

  const report = renderEmailTemplate(
    {
      type: 'report_published',
      to: 'clara@aluno.edu.br',
      studentName: 'Clara Mendes',
      periodLabel: 'Abril / 2027',
    },
    portalUrl
  );
  assert.equal(report.subject, 'Novo relatório disponível — Plataforma Excelência');
  assert.ok(!spammySubjectPattern.test(report.subject));
  assert.ok(report.html.includes('Ol&#225;, Clara,'));
  assert.ok(report.html.includes('Acessar Portal'));
  assert.ok(report.html.includes('Abril / 2027'));
  assert.ok(report.html.includes('Se preferir, acesse diretamente por:'));
  assert.ok(report.text.includes('Abril / 2027'));
  assert.ok(report.text.includes('Atenciosamente,\nProf. Felipe Henry — Plataforma Excelência'));

  const essay = renderEmailTemplate(
    {
      type: 'essay_graded',
      to: 'clara@aluno.edu.br',
      studentName: 'Clara Mendes',
      essayTheme: 'Desafios da educação digital no Brasil',
      essayScore: 940,
      essayMaxScore: 1000,
      essayCompetencies: { c1: 180, c2: 200, c3: 180, c4: 180, c5: 200 },
    },
    portalUrl
  );
  assert.equal(essay.subject, 'Sua redação foi corrigida — Plataforma Excelência');
  assert.ok(!spammySubjectPattern.test(essay.subject));
  assert.ok(essay.html.includes('Ol&#225;, Clara,'));
  assert.ok(essay.html.includes('Desafios da educa'));
  assert.ok(essay.html.includes('940/1000'));
  assert.ok(essay.html.includes('C1: 180'));
  assert.ok(essay.text.includes('940/1000'));
  assert.ok(essay.text.includes('C1: 180'));

  const notice = renderEmailTemplate(
    {
      type: 'notice',
      recipients: ['clara@aluno.edu.br', 'lucas@aluno.edu.br'],
      noticeTitle: 'Simulado ENEM neste sábado',
      noticeMessage: 'Tragam caneta preta.\nCheguem às 13h30.',
      noticeType: 'Lembrete',
      noticePriority: 'Urgente',
    },
    portalUrl
  );
  assert.equal(notice.subject, 'Comunicado — Plataforma Excelência');
  assert.ok(!spammySubjectPattern.test(notice.subject));
  assert.ok(notice.html.includes('Tragam caneta preta.<br />Cheguem'));
  assert.ok(notice.html.includes('Se preferir, acesse diretamente por:'));
  assert.ok(notice.text.includes('Tragam caneta preta.\nCheguem às 13h30.'));
  assert.ok(notice.text.includes('Atenciosamente,\nProf. Felipe Henry — Plataforma Excelência'));

  const singleMail = buildMailOptions({
    smtpEmail: 'feliphenry41@gmail.com',
    recipients: ['clara@aluno.edu.br'],
    rendered: welcome,
  });
  assert.equal(singleMail.replyTo, 'feliphenry41@gmail.com');
  assert.equal(singleMail.to, 'clara@aluno.edu.br');
  assert.equal(singleMail.bcc, undefined);
  assert.ok(singleMail.text.length > 50);

  const multiMail = buildMailOptions({
    smtpEmail: 'feliphenry41@gmail.com',
    recipients: ['clara@aluno.edu.br', 'lucas@aluno.edu.br'],
    rendered: notice,
  });
  assert.equal(multiMail.replyTo, 'feliphenry41@gmail.com');
  assert.equal(multiMail.to, 'feliphenry41@gmail.com');
  assert.deepEqual(multiMail.bcc, ['clara@aluno.edu.br', 'lucas@aluno.edu.br']);
  assert.ok(multiMail.text.length > 50);
});

test('handler enforces POST, Bearer auth, valid type, valid recipient, and notice fields', async () => {
  const createRes = () => {
    let statusCode = 0;
    let body: unknown = null;
    return {
      res: {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(payload: unknown) {
          body = payload;
        },
        setHeader() {},
      },
      getStatus: () => statusCode,
      getBody: () => body as Record<string, unknown>,
    };
  };

  // Non-POST rejected
  const r1 = createRes();
  await handler({ method: 'GET', headers: {} }, r1.res);
  assert.equal(r1.getStatus(), 405);

  // Missing Authorization header
  const r2 = createRes();
  await handler({ method: 'POST', headers: {}, body: { type: 'welcome', to: 'a@b.com' } }, r2.res);
  assert.equal(r2.getStatus(), 401);

  // Invalid email type
  const r3 = createRes();
  await handler(
    {
      method: 'POST',
      headers: { authorization: 'Bearer fake-token' },
      body: { type: 'unknown', to: 'a@b.com' },
    },
    r3.res
  );
  assert.equal(r3.getStatus(), 400);

  // Missing valid recipient
  const r4 = createRes();
  await handler(
    {
      method: 'POST',
      headers: { authorization: 'Bearer fake-token' },
      body: { type: 'welcome', to: 'not-an-email' },
    },
    r4.res
  );
  assert.equal(r4.getStatus(), 400);

  // Notice without message
  const r5 = createRes();
  await handler(
    {
      method: 'POST',
      headers: { authorization: 'Bearer fake-token' },
      body: { type: 'notice', recipients: ['aluno@exemplo.com'], noticeTitle: 'Oi' },
    },
    r5.res
  );
  assert.equal(r5.getStatus(), 400);
});
