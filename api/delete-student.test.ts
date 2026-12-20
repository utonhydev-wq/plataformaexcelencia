import test from 'node:test';
import assert from 'node:assert/strict';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import handler, {
  createGoogleServiceAccountJwt,
  isAuthorizedAdminEmail,
  isValidDocumentId,
  isValidEmail,
  normalizePrivateKey,
  translateIdentityToolkitError,
} from './delete-student';

test('normalizePrivateKey unescapes literal \\n sequences and strips wrapping quotes', () => {
  const raw = '"-----BEGIN PRIVATE KEY-----\\nLINE1\\nLINE2\\n-----END PRIVATE KEY-----\\n"';
  const normalized = normalizePrivateKey(raw);
  assert.equal(
    normalized,
    '-----BEGIN PRIVATE KEY-----\nLINE1\nLINE2\n-----END PRIVATE KEY-----\n'
  );
});

test('isValidDocumentId accepts safe Firestore IDs and rejects traversal or injection', () => {
  assert.equal(isValidDocumentId('uid_abc-12345'), true);
  assert.equal(isValidDocumentId('PE-2027-0001'), true);
  assert.equal(isValidDocumentId('PE-2026-0001'), true);
  assert.equal(isValidDocumentId('../users/admin'), false);
  assert.equal(isValidDocumentId('student/nested'), false);
  assert.equal(isValidDocumentId(''), false);
  assert.equal(isValidDocumentId(null), false);
});

test('isValidEmail validates emails cleanly', () => {
  assert.equal(isValidEmail('aluno@escola.com.br'), true);
  assert.equal(isValidEmail('  ALUNO@TESTE.COM  '), true);
  assert.equal(isValidEmail('invalido'), false);
  assert.equal(isValidEmail('a@b'), false);
  assert.equal(isValidEmail(null), false);
});

test('isAuthorizedAdminEmail allows only the official teacher email', () => {
  assert.equal(isAuthorizedAdminEmail('feliphenry41@gmail.com'), true);
  assert.equal(isAuthorizedAdminEmail('  FELIPHENRY41@GMAIL.COM  '), true);
  assert.equal(isAuthorizedAdminEmail('estudante@gmail.com'), false);
  assert.equal(isAuthorizedAdminEmail(''), false);
  assert.equal(isAuthorizedAdminEmail(undefined), false);
  assert.equal(isAuthorizedAdminEmail('admin@custom.edu.br', 'admin@custom.edu.br'), true);
  assert.equal(isAuthorizedAdminEmail('feliphenry41@gmail.com', 'admin@custom.edu.br'), false);
});

test('translateIdentityToolkitError maps Firebase REST codes to Portuguese responses', () => {
  assert.equal(translateIdentityToolkitError('EMAIL_EXISTS', 'fallback').status, 409);
  assert.match(translateIdentityToolkitError('EMAIL_EXISTS', 'fallback').message, /já está em uso/i);
  assert.equal(translateIdentityToolkitError('WEAK_PASSWORD : ...', 'fallback').status, 400);
  assert.equal(translateIdentityToolkitError('PERMISSION_DENIED', 'fallback').status, 403);
  assert.equal(translateIdentityToolkitError('SOMETHING_ELSE', 'fallback').status, 500);
});

test('createGoogleServiceAccountJwt produces a cryptographically valid RS256 JWT', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  // Simula chave salva com \n escapado na Vercel
  const escapedPrivateKey = privateKey.replace(/\n/g, '\\n');
  const token = createGoogleServiceAccountJwt({
    clientEmail: 'firebase-adminsdk@plataforma-excelencia.iam.gserviceaccount.com',
    privateKey: escapedPrivateKey,
    nowSeconds: 1700000000,
  });

  const parts = token.split('.');
  assert.equal(parts.length, 3);

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));

  assert.equal(header.alg, 'RS256');
  assert.equal(header.typ, 'JWT');
  assert.equal(payload.iss, 'firebase-adminsdk@plataforma-excelencia.iam.gserviceaccount.com');
  assert.equal(payload.aud, 'https://oauth2.googleapis.com/token');
  assert.equal(payload.iat, 1700000000);
  assert.equal(payload.exp, 1700003600);

  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${encodedHeader}.${encodedPayload}`);
  verifier.end();
  assert.equal(verifier.verify(publicKey, Buffer.from(encodedSignature, 'base64url')), true);
});

test('handler enforces POST, Bearer token, action, safe studentId, and credential validation', async () => {
  let statusCode = 0;
  let body: unknown = null;
  const mockRes = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(data: unknown) {
      body = data;
    },
  };

  await handler({ method: 'GET', headers: {} }, mockRes);
  assert.equal(statusCode, 405);
  assert.ok((body as { error: string }).error);

  process.env.FIREBASE_PROJECT_ID = 'plataforma-excelencia-test';
  process.env.FIREBASE_CLIENT_EMAIL = 'svc@plataforma-excelencia-test.iam.gserviceaccount.com';
  process.env.FIREBASE_PRIVATE_KEY = 'dummy-key';

  await handler({ method: 'POST', headers: {}, body: { studentId: 'st-1' } }, mockRes);
  assert.equal(statusCode, 401);

  await handler(
    {
      method: 'POST',
      headers: { authorization: 'Bearer fake-token' },
      body: { action: 'invalid-action', studentId: 'st-1' },
    },
    mockRes
  );
  assert.equal(statusCode, 400);

  await handler(
    {
      method: 'POST',
      headers: { authorization: 'Bearer fake-token' },
      body: { studentId: '../users/admin' },
    },
    mockRes
  );
  assert.equal(statusCode, 400);

  await handler(
    {
      method: 'POST',
      headers: { authorization: 'Bearer fake-token' },
      body: {
        action: 'upsert-credentials',
        studentId: 'st-1',
        email: 'email-invalido',
        password: '123',
      },
    },
    mockRes
  );
  assert.equal(statusCode, 400);

  await handler(
    {
      method: 'POST',
      headers: { authorization: 'Bearer fake-token' },
      body: {
        action: 'upsert-credentials',
        studentId: 'st-1',
        email: 'aluno@teste.com',
        password: '123',
      },
    },
    mockRes
  );
  assert.equal(statusCode, 400);

  delete process.env.FIREBASE_PROJECT_ID;
  delete process.env.FIREBASE_CLIENT_EMAIL;
  delete process.env.FIREBASE_PRIVATE_KEY;
});
