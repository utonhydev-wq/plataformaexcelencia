import test from 'node:test';
import assert from 'node:assert/strict';
import handler, {
  buildGeminiEnemPrompt,
  computeStatementFingerprint,
  normalizeEnemDevQuestion,
  parseAndNormalizeGeminiOutput,
  sanitizeSummaryForAi,
} from './generate-questions';

function createMockRes() {
  let statusCode = 200;
  let body: unknown = null;
  const headers: Record<string, string> = {};
  return {
    res: {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
      },
      setHeader(name: string, value: string) {
        headers[name] = value;
      },
    },
    getStatus: () => statusCode,
    getBody: () => body as Record<string, unknown>,
    getHeaders: () => headers,
  };
}

test('computeStatementFingerprint produces 24-char SHA-256 hash invariant to accents and punctuation', () => {
  const h1 = computeStatementFingerprint('Qual é a aceleração média do móvel?');
  const h2 = computeStatementFingerprint('  qual e a aceleracao media do movel!!! ');
  assert.equal(h1.length, 24);
  assert.match(h1, /^[a-f0-9]{24}$/);
  assert.equal(h1, h2);
});

test('sanitizeSummaryForAi redacts emails and CPFs and prompt excludes personal data', () => {
  assert.equal(
    sanitizeSummaryForAi('Aluno joao@escola.com CPF 123.456.789-00 sobre termodinâmica'),
    'Aluno [redacted] CPF [redacted] sobre termodinâmica'
  );
  const prompt = buildGeminiEnemPrompt({
    area: 'Natureza',
    subject: 'Física',
    topic: 'Termodinâmica',
    difficulty: 'Média',
    quantity: 3,
    existingSummaries: Array.from({ length: 30 }, (_, i) => `Resumo existente ${i + 1}`),
  });
  assert.match(prompt, /Termodinâmica/);
  assert.match(prompt, /25\. Resumo existente 25/);
  assert.doesNotMatch(prompt, /26\. Resumo existente 26/);
});

test('normalizeEnemDevQuestion converts official API question to question_bank schema with safe URLs', () => {
  const item = normalizeEnemDevQuestion(
    {
      title: 'Questão 12 - ENEM 2023',
      index: 12,
      discipline: 'ciencias-natureza',
      year: 2023,
      context: 'Analise o gráfico abaixo.\n![](https://enem.dev/2023/q12-chart.png)',
      files: ['https://enem.dev/2023/q12-extra.png', 'javascript:alert(1)'],
      alternativesIntroduction: 'A partir do gráfico, conclui-se que',
      correctAlternative: 'D',
      alternatives: [
        { letter: 'A', text: 'Opção A', isCorrect: false },
        { letter: 'B', text: 'Opção B', isCorrect: false },
        { letter: 'C', text: 'Opção C', isCorrect: false },
        { letter: 'D', text: 'Opção D', isCorrect: true },
        { letter: 'E', text: 'Opção E', isCorrect: false },
      ],
    },
    2023
  );

  assert.ok(item);
  assert.equal(item.id, 'enem-2023-12');
  assert.equal(item.source, 'enem_oficial');
  assert.equal(item.area, 'Natureza');
  assert.equal(item.correctOption, 'D');
  assert.deepEqual(item.files, [
    'https://enem.dev/2023/q12-extra.png',
    'https://enem.dev/2023/q12-chart.png',
  ]);
  assert.equal(item.contextText, 'Analise o gráfico abaixo.');
});

test('parseAndNormalizeGeminiOutput deduplicates identical statements by SHA-256 fingerprint', () => {
  const raw = JSON.stringify({
    questions: [
      {
        topic: 'Óptica',
        contextText: 'Contexto 1',
        statement: 'Qual fenômeno óptico explica o arco-íris?',
        options: [
          { letter: 'A', text: 'Refração e dispersão' },
          { letter: 'B', text: 'Difração sonora' },
          { letter: 'C', text: 'Polarização magnética' },
          { letter: 'D', text: 'Efeito Doppler' },
          { letter: 'E', text: 'Condução térmica' },
        ],
        correctOption: 'A',
        explanation: 'A luz branca sofre refração e dispersão nas gotículas de água.',
      },
      {
        topic: 'Óptica duplicada',
        contextText: 'Contexto duplicado',
        statement: 'qual fenomeno optico explica o arco iris',
        options: [
          { letter: 'A', text: 'Refração e dispersão' },
          { letter: 'B', text: 'Difração sonora' },
          { letter: 'C', text: 'Polarização magnética' },
          { letter: 'D', text: 'Efeito Doppler' },
          { letter: 'E', text: 'Condução térmica' },
        ],
        correctOption: 'A',
        explanation: 'Duplicada',
      },
    ],
  });

  const out = parseAndNormalizeGeminiOutput(raw, {
    area: 'Natureza',
    subject: 'Física',
    topic: 'Óptica',
    difficulty: 'Média',
    createdBy: 'uid-admin',
  });

  assert.equal(out.length, 1);
  assert.equal(out[0].id, computeStatementFingerprint('Qual fenômeno óptico explica o arco-íris?'));
  assert.equal(out[0].source, 'ia_enem');
});

test('handler rejects unauthenticated requests with 401', async () => {
  const mock = createMockRes();
  await handler({ method: 'POST', headers: {}, body: { mode: 'enem_oficial', year: 2023 } }, mock.res);
  assert.equal(mock.getStatus(), 401);
});

test('handler returns 500 immediately when GEMINI_API_KEY is missing for ia_enem', async () => {
  const prevApiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const mock = createMockRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-id-token' },
        body: {
          mode: 'ia_enem',
          area: 'Matemática',
          subject: 'Matemática',
          topic: 'Funções',
          difficulty: 'Média',
          quantity: 1,
        },
      },
      mock.res
    );
    assert.equal(mock.getStatus(), 500);
    assert.equal(mock.getBody().error, 'Chave GEMINI_API_KEY não configurada na Vercel.');
  } finally {
    if (prevApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevApiKey;
  }
});

test('handler tries gemini-3.5-flash-lite first and falls back to gemini-3.8-flash then gemini-2.5-flash on 404/429', async () => {
  const prevFetch = globalThis.fetch;
  const prevApiKey = process.env.GEMINI_API_KEY;
  const prevWebKey = process.env.VITE_FIREBASE_API_KEY;
  const calledUrls: string[] = [];

  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.VITE_FIREBASE_API_KEY = 'test-firebase-web-key';

  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    calledUrls.push(url);
    if (url.includes('identitytoolkit.googleapis.com')) {
      return new Response(
        JSON.stringify({ users: [{ localId: 'uid-prof-1', email: 'feliphenry41@gmail.com' }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('gemini-3.5-flash-lite:generateContent')) {
      return new Response(
        JSON.stringify({ error: { message: 'Model not found' } }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('gemini-3.8-flash:generateContent')) {
      return new Response(
        JSON.stringify({ error: { message: 'Resource exhausted' } }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('gemini-2.5-flash:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      questions: [
                        {
                          topic: 'Funções Quadráticas',
                          contextText: 'Um projétil descreve trajetória parabólica.',
                          statement: 'Em qual instante o projétil atinge altura máxima?',
                          options: [
                            { letter: 'A', text: '1 s' },
                            { letter: 'B', text: '2 s' },
                            { letter: 'C', text: '3 s' },
                            { letter: 'D', text: '4 s' },
                            { letter: 'E', text: '5 s' },
                          ],
                          correctOption: 'B',
                          explanation: 'Pelo vértice t = -b / 2a = 2 s.',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  try {
    const mock = createMockRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-id-token' },
        body: {
          mode: 'ia_enem',
          area: 'Matemática',
          subject: 'Matemática',
          topic: 'Funções Quadráticas',
          difficulty: 'Média',
          quantity: 1,
          existingSummaries: [],
        },
      },
      mock.res
    );

    assert.equal(mock.getStatus(), 200);
    const body = mock.getBody();
    assert.equal(body.ok, true);
    assert.equal(body.modelUsed, 'gemini-2.5-flash');
    assert.equal(Array.isArray(body.questions) && body.questions.length, 1);
    const geminiCalls = calledUrls.filter((u) => u.includes('generativelanguage.googleapis.com'));
    assert.equal(geminiCalls.length, 3);
    assert.ok(geminiCalls[0].includes('gemini-3.5-flash-lite:generateContent'));
    assert.ok(geminiCalls[1].includes('gemini-3.8-flash:generateContent'));
    assert.ok(geminiCalls[2].includes('gemini-2.5-flash:generateContent'));
  } finally {
    globalThis.fetch = prevFetch;
    if (prevApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevApiKey;
    if (prevWebKey === undefined) delete process.env.VITE_FIREBASE_API_KEY;
    else process.env.VITE_FIREBASE_API_KEY = prevWebKey;
  }
});

test('handler proxies mode enem_oficial and returns normalized batch with metadata', async () => {
  const prevFetch = globalThis.fetch;
  const prevWebKey = process.env.VITE_FIREBASE_API_KEY;

  process.env.VITE_FIREBASE_API_KEY = 'test-firebase-web-key';

  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    if (url.includes('identitytoolkit.googleapis.com')) {
      return new Response(
        JSON.stringify({ users: [{ localId: 'uid-prof-1', email: 'feliphenry41@gmail.com' }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url === 'https://api.enem.dev/v1/exams/2023/questions?limit=50&offset=1') {
      return new Response(
        JSON.stringify({
          metadata: { limit: 50, offset: 1, total: 180, hasMore: true },
          questions: [
            {
              title: 'Questão 1 - ENEM 2023',
              index: 1,
              discipline: 'linguagens',
              language: 'ingles',
              year: 2023,
              context: 'Text excerpt about urban gardens.',
              files: [],
              correctAlternative: 'C',
              alternativesIntroduction: 'O texto destaca principalmente:',
              alternatives: [
                { letter: 'A', text: 'Alt A', isCorrect: false },
                { letter: 'B', text: 'Alt B', isCorrect: false },
                { letter: 'C', text: 'Alt C', isCorrect: true },
                { letter: 'D', text: 'Alt D', isCorrect: false },
                { letter: 'E', text: 'Alt E', isCorrect: false },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  try {
    const mock = createMockRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-id-token' },
        body: { mode: 'enem_oficial', year: 2023, limit: 50, offset: 1 },
      },
      mock.res
    );

    assert.equal(mock.getStatus(), 200);
    const body = mock.getBody();
    assert.equal(body.ok, true);
    assert.equal(body.year, 2023);
    const meta = body.metadata as { total: number; hasMore: boolean; nextOffset: number };
    assert.equal(meta.total, 180);
    assert.equal(meta.hasMore, true);
    assert.equal(meta.nextOffset, 51);
    const qs = body.questions as Array<{ id: string; subject: string }>;
    assert.equal(qs.length, 1);
    assert.equal(qs[0].id, 'enem-2023-1');
    assert.equal(qs[0].subject, 'Inglês');
  } finally {
    globalThis.fetch = prevFetch;
    if (prevWebKey === undefined) delete process.env.VITE_FIREBASE_API_KEY;
    else process.env.VITE_FIREBASE_API_KEY = prevWebKey;
  }
});
