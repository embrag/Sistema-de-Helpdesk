import type { DeliveryTerm } from '../../types';
import { STATIC_TENANT_BRANDS, type TenantBrand } from '../../lib/tenants.ts';

const DEFAULT_DECLARATION = `Declaro ter recebido da EMBRAG o equipamento tecnológico discriminado neste termo, em perfeitas condições de uso, funcionamento e conservação física, juntamente com todos os seus acessórios relacionados.

Comprometo-me a:
1. Utilizar o referido equipamento e seus softwares estritamente para o desempenho de minhas atividades profissionais na EMBRAG, observando a Política de Segurança da Informação e LGPD.
2. Zelar pela guarda, integridade física e segurança do equipamento, mantendo-o protegido contra quedas, líquidos, temperaturas excessivas ou furto/roubo.
3. Comunicar imediatamente à equipe de Tecnologia da Informação (TI) qualquer extravio, dano, avaria ou anomalia técnica, acompanhado de Boletim de Ocorrência policial em caso de furto ou roubo.
4. Restituir o equipamento e seus acessórios de imediato à EMBRAG nas mesmas condições em que os recebi (ressalvado o desgaste natural do uso) em caso de substituição, transferência de setor ou rescisão contratual.`;

export function termProtocol(domain: string, year: number, id: string) {
  const prefix = domain === 'embrag.com.br' ? 'EMB' : domain === 'asbras.org.br' ? 'ASBRAS' : null;
  if (!prefix) throw Error('Empresa desconhecida.');
  return [prefix, 'TRM', year, id.replaceAll('-', '').slice(0, 12).toUpperCase()].join('-');
}

export function validRecipient(email: string, domain: string) {
  const parts = email.trim().toLowerCase().split('@');
  return Object.hasOwn(STATIC_TENANT_BRANDS, domain) && parts.length === 2 &&
    /^[^\s/]+$/.test(parts[0]) && parts[1] === domain;
}

export function termsForRecipient(terms: DeliveryTerm[], email: string, domain: string) {
  const recipientEmail = email.trim().toLowerCase();
  const tenantDomain = domain.trim().toLowerCase();
  if (!validRecipient(recipientEmail, tenantDomain)) return [];
  return terms.filter(term =>
    term.tenantDomain?.toLowerCase() === tenantDomain &&
    term.recipientEmail?.trim().toLowerCase() === recipientEmail
  );
}

export function termStatusLabel(status: DeliveryTerm['status']) {
  if (status === 'assinado') return 'Assinado';
  if (status === 'cancelado') return 'Cancelado';
  return 'Pendente de Assinatura';
}

export function termBrand(domain: string, brand?: TenantBrand, term?: DeliveryTerm | null) {
  if (!Object.hasOwn(STATIC_TENANT_BRANDS, domain) || (term?.tenantDomain && term.tenantDomain !== domain))
    throw Error('Empresa do termo divergente.');
  const historical = !!term && (term.status !== 'pendente' || !!term.signatureDataUrl || !!term.sourcePdfId);
  return term?.issuerBrand ?? (historical ? STATIC_TENANT_BRANDS[domain] : brand ?? STATIC_TENANT_BRANDS[domain]);
}

export function initialDeclaration(domain: string, term?: DeliveryTerm | null) {
  if (term) return term.declarationText ?? '';
  return domain === 'embrag.com.br' ? DEFAULT_DECLARATION : '';
}
