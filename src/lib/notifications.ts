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

/**
 * Generates official corporate HTML email template for dispatch
 */
export function generateCorporateEmailHtml(
  type: NotificationType,
  ticket: Ticket,
  recipientName: string,
  extraMessage?: string
): { subject: string; html: string } {
  let subject = '';
  let badgeLabel = '';
  let badgeColor = '#4f46e5';

  switch (type) {
    case 'created':
      subject = `[Novo Chamado ${ticket.code}] ${ticket.title} - Helpdesk`;
      badgeLabel = 'NOVO CHAMADO REGISTRADO';
      badgeColor = '#4f46e5';
      break;
    case 'status_updated':
      subject = `[Atualização ${ticket.code}] Status alterado para ${ticket.status.toUpperCase()} - Helpdesk`;
      badgeLabel = `STATUS: ${ticket.status.replace('_', ' ').toUpperCase()}`;
      badgeColor = ticket.status === 'resolvido' ? '#10b981' : '#2563eb';
      break;
    case 'assigned':
      subject = `[Atribuição ${ticket.code}] Técnico designado para seu atendimento - Helpdesk`;
      badgeLabel = 'TÉCNICO ATRIBUÍDO';
      badgeColor = '#8b5cf6';
      break;
    case 'new_comment':
      subject = `[Nova Mensagem ${ticket.code}] Resposta adicionada ao chamado - Helpdesk`;
      badgeLabel = 'NOVA RESPOSTA';
      badgeColor = '#06b6d4';
      break;
  }

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0f172a; color: #f8fafc; padding: 24px; border-radius: 12px; max-width: 600px; margin: 0 auto; border: 1px solid #1e293b;">
      <div style="border-bottom: 1px solid #334155; padding-bottom: 16px; margin-bottom: 20px;">
        <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #818cf8; font-weight: 700;">
          Helpdesk Corporativo
        </div>
        <h2 style="margin: 8px 0 0 0; color: #ffffff; font-size: 18px; font-weight: 700;">
          Notificação de Chamado Corporativo
        </h2>
      </div>

      <div style="margin-bottom: 20px;">
        <span style="display: inline-block; background-color: ${badgeColor}22; color: ${badgeColor}; border: 1px solid ${badgeColor}44; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; text-transform: uppercase;">
          ${badgeLabel}
        </span>
      </div>

      <p style="font-size: 14px; line-height: 1.6; color: #cbd5e1; margin-bottom: 16px;">
        Olá, <strong>${recipientName}</strong>,<br/>
        ${extraMessage || `Houve uma movimentação no chamado corporativo <strong>${ticket.code}</strong>.`}
      </p>

      <div style="background-color: #1e293b; border-radius: 8px; padding: 16px; margin-bottom: 20px; border: 1px solid #334155;">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr>
            <td style="color: #94a3b8; padding: 6px 0; width: 35%;">Código do Chamado:</td>
            <td style="color: #ffffff; font-weight: 600; font-family: monospace;">${ticket.code}</td>
          </tr>
          <tr>
            <td style="color: #94a3b8; padding: 6px 0;">Assunto:</td>
            <td style="color: #ffffff; font-weight: 600;">${ticket.title}</td>
          </tr>
          <tr>
            <td style="color: #94a3b8; padding: 6px 0;">Departamento:</td>
            <td style="color: #cbd5e1;">${ticket.department}</td>
          </tr>
          <tr>
            <td style="color: #94a3b8; padding: 6px 0;">Prioridade / SLA:</td>
            <td style="color: #cbd5e1; text-transform: uppercase; font-weight: 600;">${ticket.priority} (${new Date(ticket.slaDueDate).toLocaleString()})</td>
          </tr>
          <tr>
            <td style="color: #94a3b8; padding: 6px 0;">Responsável:</td>
            <td style="color: #cbd5e1;">${ticket.assignedToName || 'Equipe de Triagem TI'}</td>
          </tr>
        </table>
      </div>

      <div style="border-top: 1px solid #334155; padding-top: 16px; font-size: 11px; color: #64748b; line-height: 1.5;">
        Mensagem gerada automaticamente pelo Sistema de Helpdesk. Não responda diretamente a este e-mail. Para interagir com a equipe técnica, acesse o portal corporativo com sua conta Google corporativa.
      </div>
    </div>
  `;

  return { subject, html };
}

/**
 * Creates and stores a notification + simulated email dispatch
 */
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
  const { subject, html } = generateCorporateEmailHtml(type, ticket, recipientName, message);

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
    emailSent: emailEnabled,
    emailSubject: subject,
    emailHtmlPreview: html,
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
