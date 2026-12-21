import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLiveClassEmailContent } from './notify-live-class';

test('buildLiveClassEmailContent formats start countdown email with logo, text, and CTA', () => {
  const result = buildLiveClassEmailContent({
    type: 'start',
    title: 'Revisão ENEM — Eletrodinâmica',
    countdownMinutes: 3,
    appUrl: 'https://plataformaexcelencia.vercel.app',
  });

  assert.equal(
    result.subject,
    'Aula iniciando em 3 minutos — Revisão ENEM — Eletrodinâmica | Plataforma Excelência'
  );
  assert.match(result.html, /email-logo\.png\?v=2/);
  assert.match(result.html, /Acessar Aula no Portal/);
  assert.match(result.html, /Entrar na Aula/);
  assert.match(result.text, /Prof\. Felipe Henry/);
  assert.match(result.text, /3 minutos/);
});

test('buildLiveClassEmailContent formats immediate Agora start email cleanly', () => {
  const result = buildLiveClassEmailContent({
    type: 'start',
    title: 'Plantão de Redação',
    countdownMinutes: 0,
    appUrl: 'https://plataformaexcelencia.vercel.app',
  });

  assert.equal(
    result.subject,
    'Aula ao vivo agora — Plantão de Redação | Plataforma Excelência'
  );
  assert.match(result.text, /já começou/);
});

test('buildLiveClassEmailContent formats cancellation email with escaped reason', () => {
  const result = buildLiveClassEmailContent({
    type: 'cancel',
    title: 'Física <Moderna>',
    cancelReason: 'Imprevisto <script>alert(1)</script> — nova data em breve',
    appUrl: 'https://plataformaexcelencia.vercel.app',
  });

  assert.equal(
    result.subject,
    'Aviso: Aula cancelada — Física <Moderna> | Plataforma Excelência'
  );
  assert.equal(result.html.includes('<script>'), false);
  assert.match(result.html, /&lt;script&gt;/);
  assert.match(result.html, /Prof\. Felipe Henry/);
  assert.match(result.html, /Aulas/);
  assert.match(result.text, /não contabiliza falta/);
});
