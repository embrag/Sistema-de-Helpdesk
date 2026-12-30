import test from 'node:test';
import assert from 'node:assert/strict';
import { ticketPatch } from '../src/features/tickets/changes.ts';
import { initialDeclaration, termBrand, termProtocol, termsForRecipient, termStatusLabel, validRecipient } from '../src/features/terms/identity.ts';

const ticket = {
  id: 'ticket-1',
  tenantDomain: 'embrag.com.br',
  status: 'em_atendimento',
  priority: 'media',
  slaDueDate: '2026-12-30T12:00:00.000Z',
};

test('ticket status updates are no-op safe and reject concurrent changes', () => {
  assert.equal(ticketPatch(ticket, ticket, { status: ticket.status }, '2026-12-30T13:00:00.000Z'), null);
  assert.throws(
    () => ticketPatch({ ...ticket, status: 'fechado' }, ticket, { status: 'resolvido' }, '2026-12-30T13:00:00.000Z'),
    /alterado/
  );
  assert.throws(
    () => ticketPatch({ ...ticket, tenantDomain: 'asbras.org.br' }, ticket, { status: 'resolvido' }, '2026-12-30T13:00:00.000Z'),
    /empresa divergente/
  );
});

test('ticket priority changes verify the existing SLA and calculate a new deadline', () => {
  const patch = ticketPatch(ticket, ticket, { priority: 'alta', hours: 4 }, '2026-12-30T13:00:00.000Z');
  assert.deepEqual(patch, {
    priority: 'alta',
    updatedAt: '2026-12-30T13:00:00.000Z',
    slaDueDate: '2026-12-30T17:00:00.000Z',
  });
  assert.throws(
    () => ticketPatch({ ...ticket, slaDueDate: '2026-12-30T14:00:00.000Z' }, ticket, { priority: 'alta', hours: 4 }, '2026-12-30T13:00:00.000Z'),
    /alterado/
  );
  assert.throws(
    () => ticketPatch(ticket, ticket, { priority: 'alta', hours: 0 }, '2026-12-30T13:00:00.000Z'),
    /SLA inválido/
  );
});

test('term identifiers and recipients remain scoped to supported tenant domains', () => {
  assert.equal(termProtocol('embrag.com.br', 2026, '1234-5678-abcd'), 'EMB-TRM-2026-12345678ABCD');
  assert.equal(termProtocol('asbras.org.br', 2026, '1234-5678-abcd'), 'ASBRAS-TRM-2026-12345678ABCD');
  assert.throws(() => termProtocol('other.example', 2026, 'term-1'), /Empresa desconhecida/);

  assert.equal(validRecipient('  ANA+TI@EMBRAG.COM.BR ', 'embrag.com.br'), true);
  assert.equal(validRecipient('ana@asbras.org.br', 'embrag.com.br'), false);
  assert.equal(validRecipient('ana@embrag.com.br.example', 'embrag.com.br'), false);
});

test('terms retain their issuing brand and tenant-specific declaration', () => {
  const priorBrand = { name: 'Marca gravada no termo' };
  assert.equal(termBrand('embrag.com.br', { name: 'Marca atual' }, {
    tenantDomain: 'embrag.com.br',
    issuerBrand: priorBrand,
  }), priorBrand);
  assert.equal(termBrand('embrag.com.br', { name: 'Marca atual' }, {
    tenantDomain: 'embrag.com.br',
    status: 'assinado',
  }).name, 'Embrag S/A');
  assert.throws(
    () => termBrand('embrag.com.br', undefined, { tenantDomain: 'asbras.org.br' }),
    /Empresa do termo divergente/
  );
  assert.match(initialDeclaration('embrag.com.br'), /EMBRAG/);
  assert.equal(initialDeclaration('asbras.org.br'), '');
  assert.equal(initialDeclaration('asbras.org.br', { declarationText: 'Declaração armazenada' }), 'Declaração armazenada');
});

test('recipients see only their own terms from their tenant', () => {
  const terms = [
    { id: 'own', tenantDomain: 'embrag.com.br', recipientEmail: 'ana@embrag.com.br' },
    { id: 'other-user', tenantDomain: 'embrag.com.br', recipientEmail: 'bia@embrag.com.br' },
    { id: 'foreign-tenant', tenantDomain: 'asbras.org.br', recipientEmail: 'ana@embrag.com.br' },
  ];
  assert.deepEqual(termsForRecipient(terms, ' ANA@EMBRAG.COM.BR ', 'embrag.com.br'), [terms[0]]);
  assert.deepEqual(termsForRecipient(terms, 'ana@asbras.org.br', 'asbras.org.br'), []);
});

test('term labels distinguish pending, signed, and cancelled records', () => {
  assert.equal(termStatusLabel('pendente'), 'Pendente de Assinatura');
  assert.equal(termStatusLabel('assinado'), 'Assinado');
  assert.equal(termStatusLabel('cancelado'), 'Cancelado');
});
