import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ADMIN_EMAIL,
  isOfficialAdminEmail,
  resolveStudentAuthEmail,
} from './authHelpers';

test('resolveStudentAuthEmail preserves real email addresses and converts student access codes', () => {
  assert.equal(
    resolveStudentAuthEmail('  Clara.Mendes@Exemplo.com '),
    'clara.mendes@exemplo.com'
  );
  assert.equal(
    resolveStudentAuthEmail('PE-2026-0001'),
    'pe-2026-0001@alunos.plataformaexcelencia.app'
  );
  assert.equal(
    resolveStudentAuthEmail('  pe-2026-0042  '),
    'pe-2026-0042@alunos.plataformaexcelencia.app'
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
