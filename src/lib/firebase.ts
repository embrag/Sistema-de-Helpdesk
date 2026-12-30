import { initializeApp, getApps, getApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  initializeFirestore,
  increment,
  doc,
  getDoc,
  getDocFromServer,
  collection,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  runTransaction,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AuditLogEntry,
  CorporateConfig,
  TenantConfig,
  Department,
  HelpdeskNotification,
  Ticket,
  TicketComment,
  UserProfile,
  UserRole,
  UserRoleAssignment,
  Equipment,
  EquipmentMovement,
  DeliveryTerm,
} from '../types';
import { logger } from './monitoring';
import { loginDomains, validateCorporateDomain } from './tenants';

// Initialize Firebase App instance safely
export const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
// A chave de site é pública e restrita às duas origens no reCAPTCHA Enterprise.
const productionOrigins = ['https://helpdesk.embrag.com.br', 'https://helpdesk.asbras.org.br'];
function startAppCheck() {
  if (!import.meta.env.PROD || typeof window === 'undefined' ||
      !productionOrigins.includes(window.location.origin)) return null;
  try {
    return initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider('6Le4OVMuAAAAAEqxLeoZdbXS3Kuy1d6DgPAuXwT8'),
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    logger.warn('Não foi possível iniciar o App Check.');
    return null;
  }
}

const appCheck = startAppCheck();

// O SDK cuida das chamadas normais. O commit REST da planilha exige cabeçalho explícito.
export async function firestoreAppCheckHeaders(): Promise<Record<string, string>> {
  if (!appCheck) return {};
  try {
    const { token } = await getToken(appCheck);
    return { 'X-Firebase-AppCheck': token };
  } catch {
    logger.warn('App Check sem token para sincronização em modo de monitoramento.');
    return {};
  }
}

export const auth = getAuth(app);
// Critical: must pass firestoreDatabaseId
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true }, (firebaseConfig as any).firestoreDatabaseId);

// Sem leitura pública: se houver usuário logado, lê o próprio papel
// (permitido pelas regras); deslogado, não faz nenhuma leitura.
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    const email = auth.currentUser?.email?.toLowerCase();
    if (!email) return true;
    await getDocFromServer(doc(db, 'roles', email));
    logger.info('Cloud Firestore conectado com sucesso.');
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      logger.warn('Firestore offline ou em modo inicialização.');
    }
    return false;
  }
}

// Error handling as specified in skill
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  logger.captureError(error, { operationType, path: path || undefined });
  throw new Error(JSON.stringify(errInfo));
}

// Google Auth Provider setup with Workspace Scopes
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/userinfo.email');
googleProvider.addScope('https://www.googleapis.com/auth/userinfo.profile');
googleProvider.setCustomParameters({
  prompt: 'select_account',
  ...(loginDomains().length === 1 ? { hd: loginDomains()[0] } : {}),
});

export class UnauthorizedCorporateDomainError extends Error {
  email: string;
  domain: string;
  allowedDomains: string[];

  constructor(email: string, domain: string, allowedDomains: string[]) {
    super(`O endereço ${email} não pertence a um domínio corporativo autorizado (${allowedDomains.join(', ')}).`);
    this.name = 'UnauthorizedCorporateDomainError';
    this.email = email;
    this.domain = domain;
    this.allowedDomains = allowedDomains;
  }
}

export const BOOTSTRAP_ADMIN_EMAIL = 'admin@embrag.com.br';

function currentTenantDomain(fallback?: string): string {
  const email = auth.currentUser?.email?.toLowerCase() || '';
  return email.split('@')[1] || fallback?.toLowerCase() || '';
}

function withTenant<T extends { tenantDomain?: string }>(data: T, fallback?: string): T {
  return { ...data, tenantDomain: currentTenantDomain(data.tenantDomain || fallback) };
}

/** Busca o papel em /roles/{email}. Sem documento = colaborador comum. */
export async function fetchUserRoleAssignment(
  email: string
): Promise<UserRoleAssignment | null> {
  const normalized = email.toLowerCase().trim();
  const domain = normalized.split('@')[1] || '';
  if (normalized === BOOTSTRAP_ADMIN_EMAIL) {
    return {
      email: normalized,
      tenantDomain: domain,
      role: 'admin',
      name: 'Administrador Geral TI',
      department: 'Tecnologia da Informação',
      assignedAt: '',
      assignedByEmail: 'bootstrap',
    };
  }
  try {
    const snap = await getDoc(doc(db, 'roles', normalized));
    if (!snap.exists()) return null;
    const data = snap.data() as UserRoleAssignment;
    if ((data.tenantDomain || domain).toLowerCase() !== domain) return null;
    return { ...data, email: normalized, tenantDomain: domain };
  } catch (error) {
    logger.warn('Não foi possível ler o papel do usuário:', { error: String(error) });
    return null;
  }
}

export function buildUserProfile(
  user: User,
  allowedDomains: string[],
  roleAssignments?: UserRoleAssignment[] | UserRoleAssignment | null
): UserProfile {
  const email = (user.email || '').toLowerCase().trim();
  const domain = email.split('@')[1] || '';
  const isCorporate = validateCorporateDomain(email, allowedDomains);

  // Papel vem somente de /roles/{email} (ou do bootstrap admin@embrag.com.br).
  // Nunca deduzir papel por prefixo de e-mail.
  const assignment = Array.isArray(roleAssignments)
    ? roleAssignments.find((a) => a.email.toLowerCase().trim() === email)
    : roleAssignments;
  const role: UserRole =
    email === BOOTSTRAP_ADMIN_EMAIL ? 'admin' : assignment?.role || 'user';
  const assignedDept: Department | undefined = assignment?.department;

  return {
    uid: user.uid,
    name: user.displayName || email.split('@')[0],
    email: email,
    photoURL: user.photoURL || undefined,
    role,
    department: assignedDept || (role === 'admin' || role === 'agent' ? 'Tecnologia da Informação' : undefined),
    isCorporateVerified: isCorporate,
    corporateDomain: domain,
  };
}

export async function signInWithGoogleCorporate(
  allowedDomains: string[] = loginDomains()
): Promise<UserProfile> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    const email = user.email || '';

    const isValid = validateCorporateDomain(email, allowedDomains);
    if (!isValid) {
      const userDomain = email.split('@')[1] || 'desconhecido';
      await signOut(auth);
      throw new UnauthorizedCorporateDomainError(email, userDomain, allowedDomains);
    }

    const assignment = await fetchUserRoleAssignment(email);
    return buildUserProfile(user, allowedDomains, assignment);
  } catch (error: any) {
    if (error instanceof UnauthorizedCorporateDomainError) {
      throw error;
    }
    logger.captureError(error, { action: 'signInWithGoogleCorporate' });
    throw error;
  }
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

// ========================
// FIRESTORE CLOUD SERVICES
// ========================

/**
 * Real-time listener for tickets with RBAC:
 * - Colaboradores (user) ONLY receive their own tickets.
 * - Staff (admin / agent) receive all tickets.
 */
export function subscribeToCloudTickets(
  userRole: UserRole,
  userEmail: string,
  tenantDomain: string,
  onUpdate: (tickets: Ticket[]) => void,
  onError?: (error: any) => void
) {
  const tenant = tenantDomain.toLowerCase();
  const base = [where('tenantDomain', '==', tenant)];
  if (userRole === 'user') {
    base.push(where('requesterEmail', '==', userEmail.toLowerCase().trim()));
  }
  const q = query(collection(db, 'tickets'), ...base);

  return onSnapshot(
    q,
    (snapshot) => {
      const tickets = snapshot.docs.map((d) => d.data() as Ticket);
      tickets.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onUpdate(tickets);
    },
    (err) => {
      logger.warn('Erro ou fallback de conexão Cloud Firestore ao listar chamados:', { error: String(err) });
      if (onError) onError(err);
    }
  );
}

// createDocument rejeita IDs existentes sem exigir leitura de um documento ausente.
export async function createCloudTicket(ticket: Ticket): Promise<void> {
  const user = auth.currentUser;
  const tenant = currentTenantDomain();
  if (!user || !tenant || user.uid !== ticket.requesterUid ||
      user.email?.toLowerCase() !== ticket.requesterEmail ||
      (ticket.tenantDomain && ticket.tenantDomain !== tenant)) {
    throw new Error('Solicitante ou empresa divergente. Entre novamente.');
  }
  if (!ticket.id || ticket.id.includes('/')) throw new Error('Identificador de chamado inválido.');
  function encode(value: unknown): object {
    if (value === null) return { nullValue: null };
    if (typeof value === 'string') return { stringValue: value };
    if (typeof value === 'boolean') return { booleanValue: value };
    if (typeof value === 'number' && Number.isFinite(value)) {
      return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
    }
    if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
    if (typeof value === 'object') return { mapValue: { fields: fields(value) } };
    throw new Error('Campo inválido no chamado.');
  }
  function fields(value: object): object {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)
      .map(([key, v]) => [key, encode(v)]));
  }
  const root = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}`;
  const [token, headers] = await Promise.all([user.getIdToken(), firestoreAppCheckHeaders()]);
  if (auth.currentUser?.uid !== user.uid) throw new Error('A sessão mudou. Entre novamente.');
  const response = await fetch(root + '/documents/tickets?documentId=' + encodeURIComponent(ticket.id), {
    method: 'POST',
    headers: { ...headers, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: fields({ ...ticket, tenantDomain: tenant }) }),
    signal: AbortSignal.timeout(30000),
  });
  if (response.status === 409) throw new Error('Chamado já registrado. Atualize a fila.');
  if (!response.ok) throw new Error('Falha ao registrar chamado (' + response.status + ').');
}

/**
 * Concurrency-safe ticket assignment using Firestore atomic transactions
 */
export async function assignTicketSafely(
  ticketId: string,
  agent: UserProfile
): Promise<{ success: boolean; message: string; ticket?: Ticket }> {
  const ticketRef = doc(db, 'tickets', ticketId);
  try {
    const result = await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ticketRef);
      if (!snap.exists()) {
        throw new Error('Chamado não encontrado.');
      }
      const data = snap.data() as Ticket;

      // If already assigned to someone else
      if (data.assignedToEmail && data.assignedToEmail.toLowerCase() !== agent.email.toLowerCase()) {
        return {
          success: false,
          message: `Este chamado já foi assumido anteriormente por ${data.assignedToName || data.assignedToEmail}.`,
          ticket: data,
        };
      }

      const updated: Ticket = {
        ...data,
        assignedToUid: agent.uid,
        assignedToName: agent.name,
        assignedToEmail: agent.email,
        status: data.status === 'novo' ? 'em_atendimento' : data.status,
        updatedAt: new Date().toISOString(),
      };

      transaction.update(ticketRef, {
        assignedToUid: updated.assignedToUid,
        assignedToName: updated.assignedToName,
        assignedToEmail: updated.assignedToEmail,
        status: updated.status,
        updatedAt: updated.updatedAt,
      });

      return {
        success: true,
        message: 'Chamado atribuído com sucesso!',
        ticket: updated,
      };
    });

    return result;
  } catch (error) {
    logger.captureError(error, { action: 'assignTicketSafely', ticketId });
    throw error;
  }
}

/**
 * Record immutable audit log entry in Cloud Firestore
 */
export async function recordAuditLog(entry: AuditLogEntry): Promise<void> {
  try {
    const tenantDomain =
      entry.tenantDomain ||
      (entry.performedByEmail || '').split('@')[1]?.toLowerCase() ||
      'embrag.com.br';
    await setDoc(doc(db, 'audit_logs', entry.id), { ...entry, tenantDomain });
    logger.info(`Audit log registrado: ${entry.action}`, {
      ticketCode: entry.ticketCode,
      user: entry.performedByEmail,
    });
  } catch (error) {
    logger.warn('Aviso ao registrar auditoria no Firestore:', { error: String(error) });
  }
}

/**
 * Subscribe to audit logs (Admin only)
 */
export function subscribeToAuditLogs(
  tenantDomain: string,
  onUpdate: (logs: AuditLogEntry[]) => void
) {
  const q = query(
    collection(db, 'audit_logs'),
    where('tenantDomain', '==', tenantDomain.toLowerCase()),
    orderBy('timestamp', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => onUpdate(snapshot.docs.map((d) => d.data() as AuditLogEntry)),
    (err) => {
      logger.warn('Aviso ao escutar logs de auditoria:', { error: String(err) });
    }
  );
}

/**
 * Real-time listener for comments on a ticket
 */
export function subscribeToCloudComments(
  ticketId: string,
  userRole: UserRole,
  onUpdate: (comments: TicketComment[]) => void
) {
  const constraints = userRole === 'user' ? [where('isInternalNote', '==', false)] : [];
  const q = query(
    collection(db, 'tickets', ticketId, 'comments'),
    ...constraints
  );
  return onSnapshot(
    q,
    (snapshot) => onUpdate(snapshot.docs.map((d) => d.data() as TicketComment)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))),
    (err) => {
      console.warn('Erro ao escutar comentários do Cloud Firestore:', err);
    }
  );
}

/** Recalcula o contador e o primeiro atendimento em cada tentativa da transação. */
export async function addCloudComment(comment: TicketComment): Promise<Ticket> {
  const ticketRef = doc(db, 'tickets', comment.ticketId);
  const commentRef = doc(ticketRef, 'comments', comment.id);
  try {
    return await runTransaction(db, async tx => {
      const snapshot = await tx.get(ticketRef);
      if (!snapshot.exists()) throw new Error('Chamado não encontrado.');
      const ticket = snapshot.data() as Ticket;
      const tenantDomain = currentTenantDomain();
      if (!tenantDomain || ticket.tenantDomain !== tenantDomain ||
          (comment.tenantDomain && comment.tenantDomain !== tenantDomain)) {
        throw new Error('O chamado não pertence à empresa atual.');
      }
      const staff = comment.authorRole === 'admin' || comment.authorRole === 'agent';
      const patch = {
        commentsCount: (ticket.commentsCount ?? 0) + 1,
        lastCommentId: comment.id,
        updatedAt: comment.createdAt,
        ...(staff && !comment.isInternalNote && !ticket.firstResponseAt
          ? { firstResponseAt: comment.createdAt }
          : {}),
      };
      tx.set(commentRef, { ...comment, tenantDomain });
      // O servidor calcula o incremento mesmo quando duas respostas chegam juntas.
      tx.update(ticketRef, { ...patch, commentsCount: increment(1) });
      return { ...ticket, ...patch };
    });
  } catch (error) {
    logger.captureError(error, { operationType: OperationType.WRITE, path: commentRef.path });
    throw error;
  }
}

/**
 * Save notification to Cloud Firestore
 */
export async function saveCloudNotification(notification: HelpdeskNotification): Promise<void> {
  await setDoc(
    doc(db, 'notifications', notification.id),
    withTenant(notification, notification.recipientEmail?.split('@')[1])
  );
}

/** Notificações do próprio usuário, filtradas no servidor. */
export function subscribeToCloudNotifications(
  userEmail: string,
  tenantDomain: string,
  onUpdate: (notifications: HelpdeskNotification[], fromCache: boolean) => void,
  onError: () => void
) {
  const q = query(
    collection(db, 'notifications'),
    where('tenantDomain', '==', tenantDomain.toLowerCase()),
    where('recipientEmail', '==', userEmail.toLowerCase().trim())
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => onUpdate(snapshot.docs.map((d) => d.data() as HelpdeskNotification), snapshot.metadata.fromCache),
    (err) => {
      logger.warn('Falha ao receber notificações', { error: String(err) });
      onError();
    }
  );
}

export async function markCloudNotificationAsRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (error) {
    console.warn('Aviso ao marcar notificação como lida:', error);
  }
}

/**
 * Real-time listener for corporate configuration and role assignments
 */
export function subscribeToTenantConfig(
  tenantDomain: string,
  onUpdate: (config: TenantConfig | null) => void
) {
  return onSnapshot(
    doc(db, 'tenants', tenantDomain.toLowerCase()),
    (snapshot) => onUpdate(snapshot.exists() ? (snapshot.data() as TenantConfig) : null),
    (err) => console.warn('Configuração da empresa em modo fallback:', err)
  );
}

export async function saveTenantConfig(
  tenantDomain: string,
  config: TenantConfig
): Promise<void> {
  // O Firestore rejeita campos undefined; remove os vazios (ex.: logo não enviada).
  const clean = Object.fromEntries(
    Object.entries(config).filter(([, value]) => value !== undefined)
  );
  await setDoc(doc(db, 'tenants', tenantDomain.toLowerCase()), clean, { merge: true });
}

/** Papéis da empresa do admin (regras só permitem ao admin da empresa). */
export function subscribeToRoleAssignments(
  tenantDomain: string,
  onUpdate: (assignments: UserRoleAssignment[]) => void
) {
  const q = query(
    collection(db, 'roles'),
    where('tenantDomain', '==', tenantDomain.toLowerCase())
  );
  return onSnapshot(
    q,
    (snapshot) =>
      onUpdate(
        snapshot.docs.map((d) => ({ ...(d.data() as UserRoleAssignment), email: d.id }))
      ),
    (err) => console.warn('Aviso ao escutar papéis:', err)
  );
}

export async function saveRoleAssignment(assignment: UserRoleAssignment): Promise<void> {
  const email = assignment.email.toLowerCase().trim();
  await setDoc(doc(db, 'roles', email), {
    ...assignment,
    email,
    tenantDomain: (assignment.tenantDomain || email.split('@')[1] || '').toLowerCase(),
  });
}

export async function deleteRoleAssignment(email: string): Promise<void> {
  await deleteDoc(doc(db, 'roles', email.toLowerCase().trim()));
}

// ==========================================
// ESTOQUE TECNOLÓGICO - SERVIÇOS FIRESTORE
// ==========================================

/**
 * Escuta equipamentos em tempo real no Firestore (ordem decrescente por updatedAt)
 */
export function subscribeToEquipment(
  tenantDomain: string,
  onUpdate: (equipments: Equipment[]) => void,
  onError?: (err: any) => void
) {
  const q = query(
    collection(db, 'inventory'),
    where('tenantDomain', '==', tenantDomain.toLowerCase())
  );
  return onSnapshot(
    q,
    (snapshot) => onUpdate(snapshot.docs.map((d) => d.data() as Equipment).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))),
    (err) => {
      console.warn('Fallback no listener de equipamentos do Firestore:', err);
      if (onError) onError(err);
    }
  );
}

/**
 * Salva ou atualiza um equipamento no Cloud Firestore
 */
export async function saveCloudEquipment(equipment: Equipment): Promise<void> {
  try {
    await setDoc(doc(db, 'inventory', equipment.id), withTenant(equipment));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `inventory/${equipment.id}`);
  }
}

/**
 * Remove um equipamento no Cloud Firestore
 */
export async function deleteCloudEquipment(equipmentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'inventory', equipmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `inventory/${equipmentId}`);
  }
}

/**
 * Escuta o histórico de movimentações em tempo real no Firestore
 */
export function subscribeToEquipmentMovements(
  equipmentId: string | null,
  tenantDomain: string,
  onUpdate: (movements: EquipmentMovement[]) => void,
  onError?: (err: any) => void
) {
  const constraints = [where('tenantDomain', '==', tenantDomain.toLowerCase())];
  if (equipmentId) constraints.push(where('equipmentId', '==', equipmentId));
  const q = query(collection(db, 'inventory_movements'), ...constraints, orderBy('timestamp', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => onUpdate(snapshot.docs.map((d) => d.data() as EquipmentMovement)),
    (err) => {
      console.warn('Fallback no listener de movimentações:', err);
      if (onError) onError(err);
    }
  );
}

/**
 * Grava um registro imutável de movimentação no Cloud Firestore
 */
export async function saveCloudMovementAtomic(
  equipment: Equipment,
  movement: EquipmentMovement,
  audit: AuditLogEntry,
  expected: Equipment
): Promise<void> {
  const tenantDomain = currentTenantDomain();
  const actor = auth.currentUser;
  if (!actor || !tenantDomain || expected.tenantDomain !== tenantDomain ||
      [equipment, movement, audit].some(item => item.tenantDomain && item.tenantDomain !== tenantDomain) ||
      [movement, audit].some(item => item.performedByUid !== actor.uid ||
        item.performedByEmail !== actor.email?.toLowerCase())) {
    throw new Error('Sessão ou empresa divergente. Entre novamente.');
  }
  if (movement.equipmentId !== expected.id || equipment.id !== expected.id ||
      movement.previousStatus !== expected.status || movement.newStatus !== equipment.status ||
      movement.newLocation !== equipment.location) {
    throw new Error('Movimentação divergente. Reabra o equipamento e tente novamente.');
  }

  // A sincronização da planilha pode mudar campos sem alterar updatedAt.
  const canonical = (value: unknown) => JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
  const original = canonical(expected);
  const ref = doc(db, 'inventory', expected.id);
  await runTransaction(db, async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists() || canonical(snapshot.data()) !== original) {
      throw new Error('O equipamento foi alterado. Reabra a movimentação para usar os dados atuais.');
    }
    tx.set(ref, { ...equipment, tenantDomain });
    tx.set(doc(db, 'inventory_movements', movement.id), { ...movement, tenantDomain });
    tx.set(doc(db, 'audit_logs', audit.id), { ...audit, tenantDomain });
  });
}

/**
 * Escuta os termos de entrega e responsabilidade no Firestore
 */
export function subscribeToDeliveryTerms(
  tenantDomain: string,
  userRole: UserRole,
  userEmail: string,
  onUpdate: (terms: DeliveryTerm[]) => void,
  onError?: (err: any) => void
) {
  const constraints = [where('tenantDomain', '==', tenantDomain.toLowerCase())];
  if (userRole === 'user') {
    constraints.push(where('recipientEmail', '==', userEmail.toLowerCase().trim()));
  }
  const q = query(collection(db, 'delivery_terms'), ...constraints);
  return onSnapshot(
    q,
    (snapshot) => onUpdate(snapshot.docs.map((d) => d.data() as DeliveryTerm).sort((a,b) => b.createdAt.localeCompare(a.createdAt))),
    (err) => {
      console.warn('Fallback no listener de termos de entrega:', err);
      if (onError) onError(err);
    }
  );
}

/**
 * Salva ou atualiza um termo de entrega no Cloud Firestore
 */
export async function saveCloudDeliveryTerm(term: DeliveryTerm): Promise<void> {
  try {
    await setDoc(doc(db, 'delivery_terms', term.id), withTenant(term, term.recipientEmail?.split('@')[1]));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `delivery_terms/${term.id}`);
  }
}

/**
 * Remove um termo de entrega no Cloud Firestore
 */
export async function deleteCloudDeliveryTerm(termId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'delivery_terms', termId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `delivery_terms/${termId}`);
  }
}


