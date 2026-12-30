import type { HelpdeskNotification, NotificationType, Ticket, UserProfile } from '../types';


/**
 * Play subtle corporate audio chime for real-time alert using Web Audio API
 */
export function playNotificationSound() {
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12); // A5

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.35);
  } catch (e) {
    // Ignore audio autoplay restrictions gracefully
  }
}

// Só existe prévia no cliente. Entrega por e-mail exige confirmação do servidor.
function previewSubject(type: NotificationType, ticket: Ticket): string {
  switch (type) {
    case 'created': return `[Novo Chamado ${ticket.code}] ${ticket.title} - Helpdesk`;
    case 'status_updated': return `[Atualização ${ticket.code}] Status alterado para ${ticket.status.toUpperCase()} - Helpdesk`;
    case 'assigned': return `[Atribuição ${ticket.code}] Técnico designado para seu atendimento - Helpdesk`;
    case 'new_comment': return `[Nova Mensagem ${ticket.code}] Resposta adicionada ao chamado - Helpdesk`;
  }
}

export function createNotification(
  type: NotificationType,
  ticket: Ticket,
  actor: UserProfile,
  message: string,
  emailEnabled: boolean = true
): HelpdeskNotification | null {
  const actorEmail = actor.email.trim().toLowerCase();
  const requester = ticket.requesterEmail.trim().toLowerCase();
  const fromRequester = requester === actorEmail;
  const recipientEmail = (fromRequester ? ticket.assignedToEmail : requester)?.trim().toLowerCase();
  if (type === 'created' || !recipientEmail || recipientEmail === actorEmail ||
      ticket.tenantDomain !== actor.corporateDomain ||
      !recipientEmail.endsWith('@' + actor.corporateDomain)) return null;
  const recipientName = fromRequester ? ticket.assignedToName || 'Equipe de TI' : ticket.requesterName;

  const notification: HelpdeskNotification = {
    actorEmail,
    tenantDomain: ticket.tenantDomain,
    id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    ticketId: ticket.id,
    ticketCode: ticket.code,
    type,
    title:
      type === 'assigned'
        ? `Técnico Atribuído ${ticket.code}`
        : type === 'status_updated'
        ? `Status Atualizado ${ticket.code}`
        : `Nova Resposta ${ticket.code}`,
    message,
    recipientEmail,
    recipientName,
    createdAt: new Date().toISOString(),
    read: false,
    emailSent: false,
    ...(emailEnabled && {
      emailSubject: previewSubject(type, ticket),
      preview: {
        title: ticket.title,
        department: ticket.department,
        priority: ticket.priority,
        slaDueDate: ticket.slaDueDate,
        assignedTo: ticket.assignedToName || 'Equipe de triagem',
      }
    }),
  };

  return notification;
}

// A fila já é filtrada pelo Firestore. Não é necessário expor a lista de
// técnicos aos colaboradores para avisar a equipe de um chamado novo.
export function queueAlerts(tickets: Ticket[], user: UserProfile): HelpdeskNotification[] {
  if (user.role !== 'admin' && user.role !== 'agent') return [];
  return tickets.filter(t => t.tenantDomain === user.corporateDomain &&
    t.status === 'novo' && !t.assignedToEmail && !t.assignedToUid &&
    t.requesterEmail.toLowerCase() !== user.email.toLowerCase()
  ).map(t => ({
    id: 'queue-' + encodeURIComponent(user.email) + ':' + t.id,
    type: 'created',
    tenantDomain: t.tenantDomain,
    actorEmail: t.requesterEmail,
    recipientEmail: user.email,
    recipientName: user.name,
    ticketId: t.id,
    ticketCode: t.code,
    title: 'Novo chamado ' + t.code,
    message: t.requesterName + ' • ' + t.title,
    createdAt: t.createdAt,
    read: false,
    emailSent: false,
  }));
}

export function staffInbox(
  rows: HelpdeskNotification[], openings: HelpdeskNotification[], user: UserProfile, cleared: string
) {
  const byId = new Map<string, HelpdeskNotification>();
  for (const n of rows) {
    if (n.recipientEmail !== user.email || n.tenantDomain !== user.corporateDomain ||
        n.actorEmail?.toLowerCase() === user.email || n.createdAt <= cleared) continue;
    if (n.type === 'created' && (!n.actorEmail || user.role === 'user')) continue;
    byId.set(n.id, n);
  }
  const missing = openings.filter(n => n.createdAt > cleared && !byId.has(n.id) &&
    user.role !== 'user' && n.recipientEmail === user.email &&
    n.tenantDomain === user.corporateDomain && n.actorEmail !== user.email);
  const inbox = [...byId.values(), ...missing].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { inbox, missing };
}
