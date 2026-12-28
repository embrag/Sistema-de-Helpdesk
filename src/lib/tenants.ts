import type { Ticket, UserProfile } from '../types';

// O link limita o login. As regras do Firestore isolam os dados pelo e-mail.
export const ALLOWED_DOMAINS = ['embrag.com.br', 'asbras.org.br'] as const;

export interface TenantBrand {
  name: string;
  logoUrl?: string;
  logoUrlLight?: string;
  logoUrlDark?: string;
}

// Branding estático usado antes do login (sem leitura pública no Firestore)
// e como padrão quando ainda não existe /tenants/{dominio}.
export const STATIC_TENANT_BRANDS: Record<string, TenantBrand> = {
  'embrag.com.br': {
    name: 'Embrag S/A',
    logoUrlLight: '/assets/embrag-logo-light.png',
    logoUrlDark: '/assets/embrag-logo-dark.png',
  },
  'asbras.org.br': {
    name: 'ASBRAS',
    logoUrl: '/assets/asbras-horizontal.png',
  },
};

export const NEUTRAL_BRAND: TenantBrand = { name: 'Helpdesk' };

/**
 * Detecta a empresa pelo hostname, para login e identidade visual.
 * Aceita helpdesk.embrag.com.br, embrag.exemplo.com.br,
 * helpdesk.asbras.org.br, asbras.exemplo.com.br etc.
 * Retorna null para endereço sem empresa conhecida (logo neutra).
 */
export function detectTenantDomainFromHostname(
  hostname: string = typeof window !== 'undefined' ? window.location.hostname : ''
): string | null {
  const host = hostname.toLowerCase().trim();
  if (!host) return null;

  for (const domain of ALLOWED_DOMAINS) {
    if (host === domain || host.endsWith(`.${domain}`)) return domain;
  }

  const firstLabel = host.split('.')[0];
  if (firstLabel === 'embrag') return 'embrag.com.br';
  if (firstLabel === 'asbras') return 'asbras.org.br';

  return null;
}

export function loginDomains(hostname?: string): string[] {
  const domain = detectTenantDomainFromHostname(hostname);
  return domain ? [domain] : [...ALLOWED_DOMAINS];
}

export function brandForHostname(hostname?: string): TenantBrand {
  const domain = detectTenantDomainFromHostname(hostname);
  return domain ? STATIC_TENANT_BRANDS[domain] : NEUTRAL_BRAND;
}

export function canViewTicket(user: UserProfile | null, ticket: Ticket): boolean {
  if (!user || ticket.tenantDomain !== user.corporateDomain) return false;
  return user.role === 'agent' || user.role === 'admin' || ticket.requesterEmail === user.email;
}

export function validateCorporateDomain(email: string | null | undefined, allowedDomains: string[]): boolean {
  if (!email) return false;
  const parts = email.toLowerCase().trim().split('@');
  if (parts.length !== 2) return false;
  const domain = parts[1];
  return allowedDomains.some((d) => d.toLowerCase().trim() === domain);
}
