import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLOWED_DOMAINS, loginDomains, validateCorporateDomain } from '../src/lib/tenants.ts';
import { createNotification, queueAlerts } from '../src/lib/notifications.ts';

for (const domain of ALLOWED_DOMAINS) {
  const other = ALLOWED_DOMAINS.find(d => d !== domain);
  const profile = role => ({ role, email: role + '@' + domain, corporateDomain: domain });
  const user = profile('user');
  const ticket = {
    id: '123', code: 'TKT-123', tenantDomain: domain, status: 'novo',
    requesterEmail: user.email, requesterName: 'Ana', title: 'Suporte',
  };

  test(domain + ' aceita apenas o domínio do link', () => {
    const allowed = loginDomains('helpdesk.' + domain);
    assert.equal(validateCorporateDomain(user.email.toUpperCase(), allowed), true);
    for (const address of ['a@' + other, 'a@' + domain + '.example', null]) {
      assert.equal(validateCorporateDomain(address, allowed), false);
    }
    assert.deepEqual(queueAlerts([ticket], user), []);
  });

  for (const role of ['agent', 'admin']) {
    test(domain + ' • fila e respostas de ' + role, () => {
      const staff = profile(role);
      const assigned = { ...ticket, assignedToEmail: staff.email };
      const queue = queueAlerts([ticket, assigned, { ...ticket, tenantDomain: other },
        { ...ticket, requesterEmail: staff.email }, { ...ticket, status: 'fechado' }], staff);
      assert.equal(queue.length, 1);
      assert.equal(queue[0].recipientEmail, staff.email);
      for (const type of ['assigned', 'status_updated', 'new_comment']) {
        assert.equal(createNotification(type, assigned, staff, 'Teste').recipientEmail, user.email);
      }
      assert.equal(createNotification('new_comment', assigned, user, 'Teste').recipientEmail, staff.email);
      for (const assignedToEmail of [user.email, 'a@' + other, undefined]) {
        assert.equal(createNotification('new_comment', { ...ticket, assignedToEmail }, user, 'Teste'), null);
      }
    });
  }
}
