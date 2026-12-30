import type { Ticket, TicketPriority, TicketStatus } from '../../types';

export type TicketChange = { status: TicketStatus } | { priority: TicketPriority; hours: number };

export function ticketPatch(
  current: Ticket, expected: Ticket, change: TicketChange, now: string
): Partial<Ticket> | null {
  if (!expected.tenantDomain || current.tenantDomain !== expected.tenantDomain || current.id !== expected.id) {
    throw new Error('Chamado ou empresa divergente.');
  }
  const conflict = 'O chamado foi alterado. Confira os dados atuais antes de tentar novamente.';
  if ('status' in change) {
    if (current.status === change.status) return null;
    if (current.status !== expected.status) throw new Error(conflict);
    const resolved = change.status === 'resolvido' || change.status === 'fechado';
    return {
      status: change.status,
      updatedAt: now,
      ...(resolved && !current.resolvedAt ? { resolvedAt: now } : {}),
    };
  }
  if (current.priority === change.priority) return null;
  if (current.priority !== expected.priority || current.slaDueDate !== expected.slaDueDate) {
    throw new Error(conflict);
  }
  if (!Number.isFinite(change.hours) || change.hours <= 0) throw new Error('Prazo de SLA inválido.');
  return {
    priority: change.priority,
    updatedAt: now,
    slaDueDate: new Date(Date.parse(now) + change.hours * 3600000).toISOString(),
  };
}
