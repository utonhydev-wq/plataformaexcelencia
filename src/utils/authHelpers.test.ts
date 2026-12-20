import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ADMIN_EMAIL,
  isOfficialAdminEmail,
  isValidEmailAddress,
  normalizeEmail,
  resolveStudentAuthEmail,
  translateFirebaseError,
} from './authHelpers';

test('normalizeEmail and isValidEmailAddress sanitize and validate email inputs', () => {
  assert.equal(normalizeEmail('  Aluno.Teste@Gmail.COM  '), 'aluno.teste@gmail.com');
  assert.equal(isValidEmailAddress('  Clara.Mendes@Exemplo.com '), true);
  assert.equal(isValidEmailAddress('sem-arroba'), false);
  assert.equal(isValidEmailAddress('a@b'), false);
  assert.equal(isValidEmailAddress(''), false);
});

test('resolveStudentAuthEmail preserves real email addresses and converts 2027 and legacy 2026 student codes', () => {
  assert.equal(
    resolveStudentAuthEmail('  Clara.Mendes@Exemplo.com '),
    'clara.mendes@exemplo.com'
  );
  assert.equal(
    resolveStudentAuthEmail('PE-2027-0001'),
    'pe-2027-0001@alunos.plataformaexcelencia.app'
  );
  assert.equal(
    resolveStudentAuthEmail('  pe-2027-0042  '),
    'pe-2027-0042@alunos.plataformaexcelencia.app'
  );
  // Compatibilidade garantida com códigos legados de 2026 já salvos no banco
  assert.equal(
    resolveStudentAuthEmail('PE-2026-0001'),
    'pe-2026-0001@alunos.plataformaexcelencia.app'
  );
  assert.equal(resolveStudentAuthEmail('   '), '');
});

test('isOfficialAdminEmail matches the official teacher email case-insensitively and rejects others', () => {
  assert.equal(DEFAULT_ADMIN_EMAIL, 'feliphenry41@gmail.com');
  assert.equal(isOfficialAdminEmail('feliphenry41@gmail.com'), true);
  assert.equal(isOfficialAdminEmail('  FELIPHENRY41@GMAIL.COM  '), true);
  assert.equal(isOfficialAdminEmail('aluno@gmail.com'), false);
  assert.equal(isOfficialAdminEmail(''), false);
  assert.equal(isOfficialAdminEmail(null), false);
  assert.equal(
    isOfficialAdminEmail('custom.admin@escola.com', 'custom.admin@escola.com'),
    true
  );
  assert.equal(
    isOfficialAdminEmail('feliphenry41@gmail.com', 'custom.admin@escola.com'),
    false
  );
});

test('translateFirebaseError returns clear Portuguese messages for Auth and Firestore errors', () => {
  assert.match(
    translateFirebaseError({ code: 'auth/email-already-in-use' }),
    /já está cadastrado/i
  );
  assert.match(translateFirebaseError({ code: 'auth/weak-password' }), /mínimo 6 caracteres/i);
  assert.match(translateFirebaseError({ code: 'permission-denied' }), /Permissão negada/i);
  assert.match(translateFirebaseError({ code: 'auth/invalid-email' }), /e-mail inválido/i);
  assert.equal(translateFirebaseError({ code: 'unknown' }, 'Erro padrão'), 'Erro padrão');
});
