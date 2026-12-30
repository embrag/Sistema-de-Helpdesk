import { ticketPatch, type TicketChange } from './features/tickets/changes';
import { updateTicketSafely } from './features/tickets/persistence';
import { saveEquipmentWithConfirmation } from './features/inventory/persistence';
import { useSheetSync } from './lib/useSheetSync';
import React, { useState, useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  buildUserProfile,
  logoutUser,
  testFirestoreConnection,
  subscribeToCloudTickets,
  createCloudTicket,
  subscribeToCloudComments,
  addCloudComment,
  saveCloudNotification,
  subscribeToTenantConfig,
  saveTenantConfig,
  subscribeToRoleAssignments,
  saveRoleAssignment,
  deleteRoleAssignment,
  fetchUserRoleAssignment,
  subscribeToCloudNotifications,
  markCloudNotificationAsRead,
  assignTicketSafely,
  recordAuditLog,
  subscribeToEquipment,
  saveCloudEquipment,
  subscribeToEquipmentMovements,
  saveCloudMovementAtomic,
  subscribeToDeliveryTerms,
  saveCloudDeliveryTerm,
} from './lib/firebase';
import {
  AuditLogEntry,
  CorporateConfig,
  HelpdeskNotification,
  Ticket,
  TicketComment,
  TicketPriority,
  TicketStatus,
  UserProfile,
  Equipment,
  EquipmentMovement,
  DeliveryTerm,
  GoogleAppsScriptSyncConfig,
} from './types';
import {
  addStoredComment,
  getStoredComments,
  getStoredConfig,
  getStoredTickets,
  saveCachedUser,
  saveStoredConfig,
  saveStoredTickets,
  saveStoredEquipment,
  saveStoredMovements,
  saveStoredDeliveryTerms,
  getStoredGasConfig,
  saveStoredGasConfig,
} from './lib/storage';
import {
  createNotification,
  playNotificationSound,
  queueAlerts,
  staffInbox,
} from './lib/notifications';
import { realtimeSync } from './lib/realtimeSync';
import { Sidebar, AppViewMode } from './components/Sidebar';
import { Header } from './components/Header';
import { LoginView } from './components/LoginView';
import { TicketList } from './components/TicketList';
import { TicketKanban } from './components/TicketKanban';
import { MyDeliveryTermsPanel } from './components/MyDeliveryTermsPanel';
import { DashboardStats } from './components/DashboardStats';
import { AuditLogsViewer } from './components/AuditLogsViewer';
import { TechInventoryView } from './components/inventory/TechInventoryView';
import { TicketDetailModal } from './components/TicketDetailModal';
import { NewTicketModal } from './components/NewTicketModal';
import { AdminSettingsModal } from './components/AdminSettingsModal';
import { UserManualModal } from './components/UserManualModal';
import { ToastAlert } from './components/ToastAlert';
import { EmailPreviewModal } from './components/EmailPreviewModal';
import { useTheme } from './context/ThemeContext';
import { logger } from './lib/monitoring';
import {
  ALLOWED_DOMAINS,
  STATIC_TENANT_BRANDS,
  brandForHostname,
  loginDomains,
  validateCorporateDomain,
  canViewTicket,
} from './lib/tenants';

const allowedLoginDomains = loginDomains();

export default function App() {
  const { theme } = useTheme();
  const [config, setConfig] = useState<CorporateConfig>(() => getStoredConfig());
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [ticketRows, setTickets] = useState<Ticket[]>([]);
  const [ticketError, setTicketError] = useState(false);
  const tickets = ticketRows.filter(t => canViewTicket(currentUser, t));
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [movements, setMovements] = useState<EquipmentMovement[]>([]);
  const [deliveryTerms, setDeliveryTerms] = useState<DeliveryTerm[]>([]);
  const sheetSync = useSheetSync(currentUser);
  const [gasConfig, setGasConfig] = useState<GoogleAppsScriptSyncConfig>(() => getStoredGasConfig());
  const [receipt, setReceipt] = useState('');
  useEffect(() => {
    if (!receipt) return;
    const timer = setTimeout(() => setReceipt(''), 5000);
    return () => clearTimeout(timer);
  }, [receipt]);
  const [notificationError, setNotificationError] = useState(false);
  const [notifications, setNotifications] = useState<HelpdeskNotification[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const selectedTicket = tickets.find(t => t.id === selectedTicketId);
  const [currentComments, setCurrentComments] = useState<TicketComment[]>([]);
  const [isNewTicketOpen, setIsNewTicketOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualInitialMode, setManualInitialMode] = useState<'user' | 'admin'>('user');
  const [viewMode, setViewMode] = useState<AppViewMode>('list');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Floating notifications & modal preview
  const [activeToast, setActiveToast] = useState<HelpdeskNotification | null>(null);
  const [previewEmailNotif, setPreviewEmailNotif] = useState<HelpdeskNotification | null>(null);

  // Verify Firestore connection on mount
  useEffect(() => {
    testFirestoreConnection().catch((err) => {
      logger.error('Falha de checagem no Firestore', err);
    });
  }, []);

  // Config/branding da empresa do usuário (/tenants/{dominio}) e,
  // para admin, papéis da empresa (/roles filtrado por tenantDomain).
  useEffect(() => {
    if (!currentUser) return;
    const domain = currentUser.corporateDomain.toLowerCase();
    const unsubTenant = subscribeToTenantConfig(domain, (tenant) => {
      setConfig((prev) => {
        const merged: CorporateConfig = {
          ...prev,
          primaryDomain: domain,
          allowedDomains: [...ALLOWED_DOMAINS],
          emailNotificationsEnabled:
            tenant?.emailNotificationsEnabled ?? prev.emailNotificationsEnabled,
          slaHours: tenant?.slaHours ?? prev.slaHours,
          domainBrands: {
            ...STATIC_TENANT_BRANDS,
            ...prev.domainBrands,
            ...(tenant
              ? {
                  [domain]: {
                    name: tenant.name || STATIC_TENANT_BRANDS[domain]?.name || domain,
                    logoUrl: tenant.logoUrl,
                    logoUrlLight: tenant.logoUrlLight,
                    logoUrlDark: tenant.logoUrlDark,
                  },
                }
              : {}),
          },
        };
        saveStoredConfig(merged);
        return merged;
      });
    });
    const unsubRoles =
      currentUser.role === 'admin'
        ? subscribeToRoleAssignments(domain, (assignments) => {
            setConfig((prev) => ({ ...prev, roleAssignments: assignments }));
          })
        : undefined;
    return () => {
      unsubTenant();
      if (unsubRoles) unsubRoles();
    };
  }, [currentUser?.email, currentUser?.role, currentUser?.corporateDomain]);

  useEffect(() => {
    setTickets([]);
    setEquipments([]);
    setMovements([]);
    setDeliveryTerms([]);
    setReceipt('');
    setNotifications([]);
    setSelectedTicketId(null);
    setCurrentComments([]);
    setActiveToast(null);
    setPreviewEmailNotif(null);
    setIsNewTicketOpen(false);
    setViewMode('list');
  }, [currentUser?.email, currentUser?.role]);

  // Cross-tab real-time event sync via BroadcastChannel
  useEffect(() => {
    const unsubscribeSync = realtimeSync.subscribe((event) => {
      // Chamados e comentários chegam pelo Firestore com permissões da sessão.
      if (event.type === 'EQUIPMENT_CREATED') {
        setEquipments((prev) => {
          const exists = prev.some((e) => e.id === event.equipment.id);
          if (exists) return prev;
          const updated = [event.equipment, ...prev];
          saveStoredEquipment(updated);
          return updated;
        });
      } else if (event.type === 'EQUIPMENT_UPDATED') {
        setEquipments((prev) => {
          const updated = prev.map((e) => (e.id === event.equipment.id ? event.equipment : e));
          saveStoredEquipment(updated);
          return updated;
        });
      } else if (event.type === 'EQUIPMENT_DELETED') {
        setEquipments((prev) => {
          const updated = prev.filter((e) => e.id !== event.equipmentId);
          saveStoredEquipment(updated);
          return updated;
        });
      } else if (event.type === 'EQUIPMENT_MOVEMENT_RECORDED') {
        setMovements((prev) => {
          const exists = prev.some((m) => m.id === event.movement.id);
          if (exists) return prev;
          const updated = [event.movement, ...prev];
          saveStoredMovements(updated);
          return updated;
        });
      } else if (event.type === 'DELIVERY_TERM_SAVED') {
        setDeliveryTerms((prev) => {
          const idx = prev.findIndex((t) => t.id === event.term.id);
          let updated: DeliveryTerm[];
          if (idx >= 0) {
            updated = [...prev];
            updated[idx] = event.term;
          } else {
            updated = [event.term, ...prev];
          }
          saveStoredDeliveryTerms(updated);
          return updated;
        });
      }
    });

    return () => unsubscribeSync();
  }, []);

  // Firebase Auth State
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser && firebaseUser.email) {
          const isCorp = validateCorporateDomain(firebaseUser.email, allowedLoginDomains);
          if (isCorp) {
            const assignment = await fetchUserRoleAssignment(firebaseUser.email);
            if (auth.currentUser?.uid !== firebaseUser.uid) return;
            const profile = buildUserProfile(firebaseUser, allowedLoginDomains, assignment);
            setCurrentUser(profile);
            saveCachedUser(profile);
          } else {
            setCurrentUser(null);
            saveCachedUser(null);
            await logoutUser();
          }
        } else if (!import.meta.env.DEV) {
          // Sem sessão Firebase não há usuário (cache só vale p/ demo local).
          setCurrentUser(null);
          saveCachedUser(null);
        }
      } catch (err) {
        logger.error('Erro na verificação de autenticação', err);
      } finally {
        setAuthLoading(false);
      }
    });

    return unsubscribe;
  }, []);

  // Real-time Cloud Firestore ticket listener scoped by user role
  useEffect(() => {
    if (!currentUser) return;

    setTicketError(false);
    if (import.meta.env.DEV && !auth.currentUser) {
      setTickets(getStoredTickets());
      return;
    }
    setNotificationError(false);
    const email = currentUser.email;
    const clearedKey = 'notifications-cleared:' + email;
    const openings = new Map<string, HelpdeskNotification>();
    const pending = new Set<string>();
    let rows: HelpdeskNotification[] = [];
    let synced = false;
    let seen: Set<string> | undefined;
    let active = true;

    function refreshInbox() {
      if (!active || !currentUser) return;
      const { inbox, missing } = staffInbox(rows, [...openings.values()], currentUser,
        localStorage.getItem(clearedKey) || '');
      setNotifications(inbox);
      // Aguarde o servidor para não sobrescrever leituras feitas em outro dispositivo.
      if (!synced) return;
      for (const n of missing) {
        if (pending.has(n.id)) continue;
        pending.add(n.id);
        saveCloudNotification(n).catch(error => {
          if (!active) return;
          setNotificationError(true);
          logger.warn('Falha ao registrar aviso de abertura', { error: String(error) });
        });
      }
      const incoming = inbox.find(n => !n.read && (n.type === 'created'
        ? !localStorage.getItem('shown:' + n.id)
        : seen && !seen.has(n.id)));
      for (const n of inbox) {
        if (n.type === 'created' && !seen?.has(n.id)) localStorage.setItem('shown:' + n.id, '1');
      }
      seen = new Set(inbox.map(n => n.id));
      if (incoming) {
        setActiveToast(incoming);
        playNotificationSound();
      }
    }

    const stopTickets = subscribeToCloudTickets(
      currentUser.role, email, currentUser.corporateDomain,
      (cloudTickets) => {
        if (!active) return;
        setTickets(cloudTickets);
        setSelectedTicketId(id => id && cloudTickets.some(t => t.id === id) ? id : null);
        for (const n of queueAlerts(cloudTickets, currentUser)) {
          if (!openings.has(n.id)) {
            n.read = !!localStorage.getItem(email + ':queue-' + n.ticketId);
            openings.set(n.id, n);
          }
        }
        refreshInbox();
      },
      (err) => {
        setTickets([]);
        setTicketError(true);
        logger.warn('Falha ao carregar chamados', err);
      }
    );
    const stopInbox = subscribeToCloudNotifications(
      email, currentUser.corporateDomain,
      (snapshot, fromCache) => {
        rows = snapshot;
        synced = !fromCache;
        refreshInbox();
      },
      () => setNotificationError(true)
    );
    return () => {
      active = false;
      stopTickets();
      stopInbox();
    };
  }, [currentUser?.role, currentUser?.email, currentUser?.corporateDomain]);

  // Estoque/movimentações: só staff. Termos: staff vê os da empresa;
  // colaborador vê apenas os termos em que é destinatário.
  useEffect(() => {
    if (!currentUser) return;
    const isStaff = currentUser.role === 'admin' || currentUser.role === 'agent';
    const unsubscribers: Array<() => void> = [];

    if (isStaff) {
      unsubscribers.push(
        subscribeToEquipment(
          currentUser.corporateDomain,
          (cloudEquipments) => {
            setEquipments(cloudEquipments);
            saveStoredEquipment(cloudEquipments);
          },
          (err) => logger.warn('Fallback para cache de estoque:', err)
        ),
        subscribeToEquipmentMovements(
          null,
          currentUser.corporateDomain,
          (cloudMovements) => {
            setMovements(cloudMovements);
            saveStoredMovements(cloudMovements);
          },
          (err) => logger.warn('Fallback para cache de movimentações:', err)
        )
      );
    }

    unsubscribers.push(
      subscribeToDeliveryTerms(
        currentUser.corporateDomain,
        currentUser.role,
        currentUser.email,
        (cloudTerms) => {
          setDeliveryTerms(cloudTerms);
          saveStoredDeliveryTerms(cloudTerms);
        },
        (err) => logger.warn('Fallback para cache de termos:', err)
      )
    );

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [currentUser?.role, currentUser?.email, currentUser?.corporateDomain]);

  // Real-time Cloud Firestore comments listener when a ticket is selected
  useEffect(() => {
    if (!selectedTicket) {
      setCurrentComments([]);
      return;
    }

    if (import.meta.env.DEV && !auth.currentUser) {
      const isStaff = currentUser?.role === 'admin' || currentUser?.role === 'agent';
      setCurrentComments(getStoredComments(selectedTicket.id).filter(c => isStaff || !c.isInternalNote));
      return;
    }
    setCurrentComments([]);
    return subscribeToCloudComments(
      selectedTicket.id,
      currentUser?.role || 'user',
      setCurrentComments
    );
  }, [selectedTicket?.id, currentUser?.role, currentUser?.uid]);

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch (e) {
      logger.warn('Logout fallback', { error: String(e) });
    }
    setCurrentUser(null);
    saveCachedUser(null);
    setSelectedTicketId(null);
  };

  const handleMockLogin = (role: 'admin' | 'user' | 'agent', email: string, name: string) => {
    const domain = email.split('@')[1] || config.primaryDomain;
    const isCorp = validateCorporateDomain(email, allowedLoginDomains);
    if (!isCorp) {
      alert(`O e-mail ${email} não pertence ao domínio corporativo ${allowedLoginDomains.join(', ')}.`);
      return;
    }

    const finalRole = role; // demo local apenas (DEV)

    const profile: UserProfile = {
      uid: `usr-${Date.now()}`,
      name,
      email,
      role: finalRole,
      department:
        finalRole === 'admin' || finalRole === 'agent'
          ? 'Tecnologia da Informação'
          : 'Financeiro & Controladoria',
      isCorporateVerified: true,
      corporateDomain: domain,
    };
    setCurrentUser(profile);
    saveCachedUser(profile);
  };

  const handleSelectTicketById = (ticketId: string) => {
    const found = tickets.find((t) => t.id === ticketId);
    if (found) {
      setSelectedTicketId(found.id);
    }
  };

  // Notifications
  const deliverNotification = (notification: HelpdeskNotification) => {
    saveCloudNotification(notification).catch(error => {
      logger.warn('Falha ao enviar notificação', { error: String(error) });
      alert('Alteração salva, mas não foi possível enviar a notificação.');
    });
  };

  const handleMarkNotificationAsRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
    void markCloudNotificationAsRead(id);
  };

  const handleMarkAllNotificationsAsRead = () => {
    notifications.filter(n => !n.read).forEach(n => handleMarkNotificationAsRead(n.id));
  };

  const handleClearAllNotifications = () => {
    if (currentUser && notifications.length) {
      localStorage.setItem('notifications-cleared:' + currentUser.email, notifications[0].createdAt);
    }
    setNotifications([]);
  };

  // 1. Ticket Created Action
  const handleCreateTicket = async (newTicket: Ticket) => {
    const tenantTicket = {
      ...newTicket,
      tenantDomain: currentUser?.corporateDomain || newTicket.tenantDomain,
    } as Ticket;
    if (import.meta.env.DEV && !auth.currentUser) {
      const updated = [tenantTicket, ...tickets];
      setTickets(updated);
      saveStoredTickets(updated);
    } else {
      try {
        await createCloudTicket(tenantTicket);
      } catch (error) {
        logger.warn('Falha ao salvar chamado', { error: String(error) });
        return false;
      }
    }

    if (currentUser) {
      recordAuditLog({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action: 'ticket_created',
        ticketId: newTicket.id,
        ticketCode: newTicket.code,
        performedByUid: currentUser.uid,
        performedByEmail: currentUser.email,
        performedByName: currentUser.name,
        performedByRole: currentUser.role,
        details: `Chamado ${tenantTicket.code} criado com prioridade ${tenantTicket.priority.toUpperCase()}`,
        timestamp: new Date().toISOString(),
        metadata: { category: newTicket.category, department: newTicket.department },
      });
    }

    setReceipt(tenantTicket.code);
    return true;
  };

  async function changeTicket(expected: Ticket, change: TicketChange) {
    try {
      if (import.meta.env.DEV && !auth.currentUser) {
        const patch = ticketPatch(expected, expected, change, new Date().toISOString());
        if (!patch) return null;
        const next = { ...expected, ...patch };
        const updated = tickets.map(t => t.id === next.id ? next : t);
        saveStoredTickets(updated);
        setTickets(updated);
        return next;
      }
      // Em produção apenas o listener autorizado substitui a lista.
      return await updateTicketSafely(expected, change);
    } catch {
      alert('Não foi possível confirmar a alteração. Confira os dados atuais do chamado e tente novamente.');
      return null;
    }
  }

  const handleUpdateStatus = async (ticketId: string, status: TicketStatus) => {
    const ticket = tickets.find(t => t.id === ticketId);
    if (!currentUser || !ticket || ticket.status === status) return;
    const oldStatus = ticket.status;
    const affectedTicket = await changeTicket(ticket, { status });
    if (affectedTicket) {
      recordAuditLog({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action: 'status_changed',
        ticketId,
        ticketCode: affectedTicket.code,
        performedByUid: currentUser.uid,
        performedByEmail: currentUser.email,
        performedByName: currentUser.name,
        performedByRole: currentUser.role,
        details: `Status alterado de "${oldStatus}" para "${status}"`,
        previousValue: oldStatus,
        newValue: status,
        timestamp: new Date().toISOString(),
        metadata: { fromStatus: oldStatus, toStatus: status },
      });

      const notif = createNotification(
        'status_updated',
        affectedTicket,
        currentUser,
        `O status do chamado foi alterado para "${status.replace('_', ' ').toUpperCase()}".`,
        config.emailNotificationsEnabled
      );
      if (notif) deliverNotification(notif);
    }
  };

  // 3. Ticket Assigned Action (Atomic Transaction)
  const handleAssignToMe = async (ticketId: string) => {
    if (!currentUser) return;

    try {
      const result = await assignTicketSafely(ticketId, currentUser);

      if (!result.success) {
        alert(result.message);
        return;
      }

      const refreshed = result.ticket;
      recordAuditLog({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action: 'assigned',
        ticketId,
        ticketCode: refreshed?.code,
        performedByUid: currentUser.uid,
        performedByEmail: currentUser.email,
        performedByName: currentUser.name,
        performedByRole: currentUser.role,
        details: `Técnico ${currentUser.name} assumiu o chamado`,
        timestamp: new Date().toISOString(),
      });

      if (refreshed) {
        const notif = createNotification(
          'assigned',
          refreshed,
          currentUser,
          `O técnico ${currentUser.name} assumiu o atendimento do chamado.`,
          config.emailNotificationsEnabled
        );
        if (notif) deliverNotification(notif);
      }
    } catch (err) {
      logger.error('Erro na atribuição atômica', err);
      alert('Falha ao assumir o chamado. Tente novamente.');
    }
  };

  const handleUpdatePriority = async (ticketId: string, priority: TicketPriority) => {
    const ticket = tickets.find(t => t.id === ticketId);
    if (!currentUser || !ticket || currentUser.role === 'user' || ticket.priority === priority) return;
    const oldPriority = ticket.priority;
    const hours = config.slaHours[priority] || 24;
    const affected = await changeTicket(ticket, { priority, hours });
    if (affected) {
      recordAuditLog({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action: 'priority_changed',
        ticketId,
        ticketCode: affected.code,
        performedByUid: currentUser.uid,
        performedByEmail: currentUser.email,
        performedByName: currentUser.name,
        performedByRole: currentUser.role,
        details: `Prioridade alterada de "${oldPriority}" para "${priority}"`,
        previousValue: oldPriority,
        newValue: priority,
        timestamp: new Date().toISOString(),
        metadata: { fromPriority: oldPriority, toPriority: priority },
      });
    }
  };

  // 5. Add Comment Action
  const handleAddComment = async (content: string, isInternal: boolean) => {
    if (!selectedTicket || !currentUser) return false;

    const newComment: TicketComment = {
      tenantDomain: currentUser.corporateDomain,
      id: `com-${crypto.randomUUID()}`,
      ticketId: selectedTicket.id,
      authorUid: currentUser.uid,
      authorName: currentUser.name,
      authorEmail: currentUser.email,
      authorPhoto: currentUser.photoURL,
      authorRole: currentUser.role,
      content,
      isInternalNote: isInternal,
      createdAt: new Date().toISOString(),
    };

    let refreshed: Ticket;
    if (import.meta.env.DEV && !auth.currentUser) {
      const publicStaffReply = currentUser.role !== 'user' && !isInternal;
      refreshed = {
        ...selectedTicket,
        commentsCount: (selectedTicket.commentsCount || 0) + 1,
        firstResponseAt: selectedTicket.firstResponseAt || (publicStaffReply ? newComment.createdAt : undefined),
        updatedAt: newComment.createdAt,
      };
      addStoredComment(newComment);
      setCurrentComments(prev => [...prev, newComment]);
      const updated = tickets.map(t => t.id === refreshed.id ? refreshed : t);
      setTickets(updated);
      saveStoredTickets(updated);
      return true;
    } else {
      try {
        refreshed = await addCloudComment(newComment);
      } catch {
        logger.warn('Falha ao salvar resposta');
        return false;
      }
    }

    recordAuditLog({
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action: 'comment_added',
      ticketId: selectedTicket.id,
      ticketCode: selectedTicket.code,
      performedByUid: currentUser.uid,
      performedByEmail: currentUser.email,
      performedByName: currentUser.name,
      performedByRole: currentUser.role,
      details: isInternal
        ? 'Nota interna confidencial adicionada'
        : `Resposta pública enviada: "${content.slice(0, 60)}..."`,
      timestamp: new Date().toISOString(),
    });

    if (!isInternal) {
      const notif = createNotification(
        'new_comment',
        refreshed,
        currentUser,
        `${currentUser.name} enviou uma nova resposta: "${content.slice(0, 80)}${content.length > 80 ? '...' : ''}"`,
        config.emailNotificationsEnabled
      );
      if (notif) deliverNotification(notif);
    }
    return true;
  };

  const handleSaveConfig = async (newConfig: CorporateConfig) => {
    if (!currentUser) return;
    const domain = currentUser.corporateDomain.toLowerCase();
    const brand = newConfig.domainBrands?.[domain];
    const merged: CorporateConfig = {
      ...newConfig,
      primaryDomain: domain,
      allowedDomains: [...ALLOWED_DOMAINS],
    };
    setConfig(merged);
    saveStoredConfig(merged);

    try {
      await saveTenantConfig(domain, {
        name: brand?.name || STATIC_TENANT_BRANDS[domain]?.name || domain,
        logoUrl: brand?.logoUrl,
        logoUrlLight: brand?.logoUrlLight,
        logoUrlDark: brand?.logoUrlDark,
        emailNotificationsEnabled: newConfig.emailNotificationsEnabled,
        slaHours: newConfig.slaHours,
      });

      // Papéis: grava/apaga somente os da empresa do admin.
      const previous = config.roleAssignments || [];
      const next = (newConfig.roleAssignments || []).filter(
        (a) => a.email.toLowerCase().split('@')[1] === domain
      );
      await Promise.all([
        ...next.map((a) =>
          saveRoleAssignment({ ...a, tenantDomain: domain, assignedByEmail: currentUser.email })
        ),
        ...previous
          .filter(
            (a) =>
              a.email.toLowerCase().split('@')[1] === domain &&
              !next.some((n) => n.email.toLowerCase() === a.email.toLowerCase())
          )
          .map((a) => deleteRoleAssignment(a.email)),
      ]);
    } catch (e) {
      logger.warn('Sync cloud config/roles', { error: String(e) });
      alert('Não foi possível salvar todas as configurações no Firestore. Verifique suas permissões.');
    }
  };

  // Inventory Handlers (Restricted to Admin)
  const handleSaveEquipment = async (equipment: Equipment, isNew: boolean) => {
    const tenantEquipment = {
      ...equipments.find(e => e.id === equipment.id),
      ...equipment,
      tenantDomain: currentUser?.corporateDomain || equipment.tenantDomain,
    };
    await saveEquipmentWithConfirmation(tenantEquipment, persistEquipment, saved => {
      setEquipments(current => {
        const updated = current.some(item => item.id === saved.id)
          ? current.map(item => item.id === saved.id ? saved : item)
          : [saved, ...current];
        saveStoredEquipment(updated);
        return updated;
      });

      realtimeSync.broadcast({
        type: isNew ? 'EQUIPMENT_CREATED' : 'EQUIPMENT_UPDATED',
        equipment: saved,
      });
    });

    if (currentUser) {
      recordAuditLog({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action: isNew ? 'equipment_created' : 'equipment_updated',
        performedByUid: currentUser.uid,
        performedByEmail: currentUser.email,
        performedByName: currentUser.name,
        performedByRole: currentUser.role,
        details: `${isNew ? 'Cadastro de equipamento' : 'Edição de equipamento'}: ${equipment.internalCode} - ${equipment.name}`,
        timestamp: new Date().toISOString(),
        metadata: {
          internalCode: equipment.internalCode,
          category: equipment.category,
          status: equipment.status,
        },
      });
    }
  };

  const handleSaveMovement = async (
    movement: EquipmentMovement,
    updatedEquipment: Equipment,
    expected: Equipment
  ) => {
    if (currentUser?.role !== 'admin') throw new Error('Entre como administrador para movimentar o equipamento.');
    const tenantDomain = currentUser.corporateDomain;
    movement = { ...movement, tenantDomain };
    updatedEquipment = { ...updatedEquipment, tenantDomain };
    const audit: AuditLogEntry = {
      id: `aud-${movement.id}`,
      tenantDomain,
      action: 'equipment_moved',
      performedByUid: currentUser.uid,
      performedByEmail: currentUser.email,
      performedByName: currentUser.name,
      performedByRole: currentUser.role,
      details: `Movimentação de equipamento (${movement.type}): ${updatedEquipment.internalCode} - ${updatedEquipment.name}. Nova localização: ${movement.newLocation}. Novo status: ${movement.newStatus}`,
      timestamp: movement.timestamp,
      metadata: {
        equipmentId: updatedEquipment.id,
        type: movement.type,
        newStatus: movement.newStatus,
        assignedTo: movement.newAssignedTo,
        location: movement.newLocation,
      },
    };

    // As assinaturas do Firestore atualizam a lista e o cache em todas as abas.
    if (!import.meta.env.DEV || auth.currentUser) {
      await saveCloudMovementAtomic(updatedEquipment, movement, audit, expected);
      return;
    }

    // Modo local de desenvolvimento sem sessão Firebase.
    const updatedEquipments = equipments.map((e) =>
      e.id === updatedEquipment.id ? updatedEquipment : e
    );
    setEquipments(updatedEquipments);
    saveStoredEquipment(updatedEquipments);

    const updatedMovements = [movement, ...movements];
    setMovements(updatedMovements);
    saveStoredMovements(updatedMovements);

    realtimeSync.broadcast({ type: 'EQUIPMENT_UPDATED', equipment: updatedEquipment });
    realtimeSync.broadcast({ type: 'EQUIPMENT_MOVEMENT_RECORDED', movement });

  };

  const handleUpdateEquipmentPhotos = async (equipmentId: string, newPhotos: string[]) => {
    const found = equipments.find((e) => e.id === equipmentId);
    if (!found) return;

    const updated: Equipment = {
      ...found,
      photos: newPhotos,
      updatedAt: new Date().toISOString(),
    };

    await saveEquipmentWithConfirmation(updated, persistEquipment, saved => {
      setEquipments(current => {
        const updatedList = current.map(equipment => equipment.id === saved.id ? saved : equipment);
        saveStoredEquipment(updatedList);
        return updatedList;
      });

      realtimeSync.broadcast({ type: 'EQUIPMENT_UPDATED', equipment: saved });
    });
  };

  const handleSaveDeliveryTerm = async (term: DeliveryTerm) => {
    const previous = deliveryTerms.find(t => t.id === term.id);
    if (previous?.sourcePdfId) throw Error('O documento original está protegido.');
    term = {
      ...previous,
      ...term,
      tenantDomain: currentUser?.corporateDomain || term.tenantDomain,
    };
    const existing = deliveryTerms;
    const idx = existing.findIndex((t) => t.id === term.id);
    let updated: DeliveryTerm[];
    if (idx >= 0) {
      updated = [...existing];
      updated[idx] = term;
    } else {
      updated = [term, ...existing];
    }

    await saveCloudDeliveryTerm(term);
    setDeliveryTerms(updated);
    saveStoredDeliveryTerms(updated);

    realtimeSync.broadcast({ type: 'DELIVERY_TERM_SAVED', term });


    if (currentUser) {
      recordAuditLog({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action: term.status === 'assinado' ? 'delivery_term_signed' : 'delivery_term_created',
        performedByUid: currentUser.uid,
        performedByEmail: currentUser.email,
        performedByName: currentUser.name,
        performedByRole: currentUser.role,
        details: `Termo de Entrega (${term.protocol}) ${
          term.status === 'assinado' ? 'assinado digitalmente por' : 'gerado para'
        }: ${term.recipientName} (${term.equipmentCode} - ${term.equipmentName})`,
        timestamp: new Date().toISOString(),
        metadata: {
          termId: term.id,
          protocol: term.protocol,
          recipientEmail: term.recipientEmail,
          status: term.status,
          equipmentId: term.equipmentId,
        },
      });
    }
  };

  const handleSaveGasConfig = (newConfig: GoogleAppsScriptSyncConfig) => {
    setGasConfig(newConfig);
    saveStoredGasConfig(newConfig);
  };

  const persistEquipment = async (equipment: Equipment) => {
    if (!import.meta.env.DEV || auth.currentUser) await saveCloudEquipment(equipment);
  };

  const handleImportEquipments = async (importedList: Partial<Equipment>[]): Promise<number> => {
    const nowIso = new Date().toISOString();
    const itemsToSave: Equipment[] = [];
    const createdIds = new Set<string>();

    importedList.forEach((item, index) => {
      const code = item.internalCode || `EQP-${Date.now() + index}`;
      const existing = equipments.find(
        (e) => e.internalCode.toLowerCase() === code.toLowerCase()
      );

      if (existing) {
        const merged: Equipment = {
          ...existing,
          ...item,
          tenantDomain: currentUser?.corporateDomain || existing.tenantDomain,
          id: existing.id,
          updatedAt: nowIso,
        };
        itemsToSave.push(merged);
      } else {
        const full: Equipment = {
          tenantDomain: currentUser?.corporateDomain,
          id: `eqp-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
          internalCode: code,
          assetTag: item.assetTag || '',
          name: item.name || `${item.brand || 'Equipamento'} ${item.model || ''}`.trim(),
          category: item.category || 'notebook',
          brand: item.brand || 'Embrag',
          model: item.model || 'Corporativo',
          serialNumber: item.serialNumber || '',
          status: item.status || 'disponivel',
          condition: item.condition || 'bom',
          branch: item.branch || 'Matriz - São Paulo',
          department: item.department || 'Operações',
          location: item.location || 'Estoque TI',
          assignedTo: item.assignedTo || null,
          entryDate: item.entryDate || nowIso.split('T')[0],
          notes: item.notes || '',
          photos: item.photos || [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        itemsToSave.push(full);
        createdIds.add(full.id);
      }
    });

    const confirmed: Equipment[] = [];
    const results = await Promise.allSettled(itemsToSave.map((equipment) =>
      saveEquipmentWithConfirmation(equipment, persistEquipment, saved => confirmed.push(saved))
    ));
    const failedCount = results.filter(result => result.status === 'rejected').length;

    if (confirmed.length > 0) {
      const confirmedById = new Map(confirmed.map(equipment => [equipment.id, equipment]));
      setEquipments(current => {
        const currentIds = new Set(current.map(equipment => equipment.id));
        const updated = [
          ...confirmed.filter(equipment => !currentIds.has(equipment.id)),
          ...current.map(equipment => confirmedById.get(equipment.id) ?? equipment),
        ];
        saveStoredEquipment(updated);
        return updated;
      });

      for (const equipment of confirmed) {
        realtimeSync.broadcast({
          type: createdIds.has(equipment.id) ? 'EQUIPMENT_CREATED' : 'EQUIPMENT_UPDATED',
          equipment,
        });
      }
    }

    if (currentUser) {
      recordAuditLog({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action: 'gas_sync_performed',
        performedByUid: currentUser.uid,
        performedByEmail: currentUser.email,
        performedByName: currentUser.name,
        performedByRole: currentUser.role,
        details: `Sincronização / Importação de estoque via Google Apps Script: ${confirmed.length} aparelhos confirmados.`,
        timestamp: new Date().toISOString(),
      });
    }

    if (failedCount > 0) {
      throw new Error(
        `Importação parcial: ${confirmed.length} equipamento(s) foram salvos e ${failedCount} falharam. Revise e tente novamente.`
      );
    }

    return confirmed.length;
  };

  // Neutral Initial Loading State (Verifying Auth Session)
  if (authLoading) {
    return (
      <div
        className={`min-h-screen flex flex-col items-center justify-center font-sans transition-colors select-none ${
          theme === 'dark' ? 'bg-[#090d16] text-slate-100' : 'bg-slate-50 text-slate-900'
        }`}
      >
        <div className="w-9 h-9 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs font-semibold text-slate-400 tracking-wide uppercase">
          Helpdesk • Verificando sessão corporativa...
        </p>
      </div>
    );
  }

  // Public Layout: Unauthenticated State (Strictly Separated from Internal UI)
  if (!currentUser) {
    const loginBrand = brandForHostname();
    return (
      <LoginView
        allowedDomains={allowedLoginDomains}
        companyName={loginBrand.name}
        logoUrl={loginBrand.logoUrl}
        logoUrlLight={loginBrand.logoUrlLight}
        logoUrlDark={loginBrand.logoUrlDark}
        onLoginSuccess={(user) => {
          if (auth.currentUser?.uid !== user.uid || !validateCorporateDomain(user.email, allowedLoginDomains)) return;
          setCurrentUser(user);
          saveCachedUser(user);
        }}
        mockLogin={handleMockLogin}
      />
    );
  }

  const openTicketsCount = tickets.filter(
    (t) => t.status === 'novo' || t.status === 'em_atendimento' || t.status === 'aguardando_usuario'
  ).length;

  // Private Layout: Authenticated State
  return (
    <div
      className={`min-h-screen flex font-sans transition-colors duration-150 ${
        theme === 'dark' ? 'bg-[#090d16] text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Desktop & Mobile Collapsible Sidebar */}
      <Sidebar
        currentView={viewMode}
        companyName={
          config.domainBrands?.[currentUser.corporateDomain]?.name ||
          STATIC_TENANT_BRANDS[currentUser.corporateDomain]?.name ||
          currentUser.corporateDomain
        }
        logoUrl={
          config.domainBrands?.[currentUser.corporateDomain]?.logoUrl ||
          STATIC_TENANT_BRANDS[currentUser.corporateDomain]?.logoUrl
        }
        logoUrlLight={
          config.domainBrands?.[currentUser.corporateDomain]?.logoUrlLight ||
          STATIC_TENANT_BRANDS[currentUser.corporateDomain]?.logoUrlLight
        }
        logoUrlDark={
          config.domainBrands?.[currentUser.corporateDomain]?.logoUrlDark ||
          STATIC_TENANT_BRANDS[currentUser.corporateDomain]?.logoUrlDark
        }
        onViewChange={(v) => setViewMode(v)}
        currentUser={currentUser}
        onOpenNewTicket={() => setIsNewTicketOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        openTicketsCount={openTicketsCount}
        onOpenManual={(mode = 'user') => {
          setManualInitialMode(mode);
          setManualModalOpen(true);
        }}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Compact Top Header */}
        <Header
          currentView={viewMode}
          user={currentUser}
          onLogout={handleLogout}
          onOpenNewTicket={() => setIsNewTicketOpen(true)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          notifications={notifications.filter(n => n.recipientEmail === currentUser.email && n.tenantDomain === currentUser.corporateDomain)}
          onMarkAsRead={handleMarkNotificationAsRead}
          onMarkAllAsRead={handleMarkAllNotificationsAsRead}
          onClearAllNotifications={handleClearAllNotifications}
          onSelectTicketById={handleSelectTicketById}
          onPreviewEmail={(notif) => setPreviewEmailNotif(notif)}
          allowedDomains={allowedLoginDomains}
        />

        {/* Dynamic Page Container: Responsive and full width for modern Kanban */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 w-full max-w-[1700px] mx-auto">
          {sheetSync.error && <p role="alert" className="p-3 text-rose-500">Sincronização pausada. {sheetSync.error}</p>}
          {notificationError && <p role="alert" className="p-3 text-rose-500">Não foi possível carregar as notificações. Atualize a página para tentar novamente.</p>}
          {ticketError && <p role="alert" className="p-3 text-rose-500">Não foi possível carregar os chamados. Atualize a página para tentar novamente.</p>}
          {viewMode === 'list' && (
            <>
            <MyDeliveryTermsPanel
              key={currentUser.email}
              terms={deliveryTerms}
              currentUser={currentUser}
              brand={config.domainBrands?.[currentUser.corporateDomain]}
              onSaveTerm={handleSaveDeliveryTerm}
            />
            <TicketList
              tickets={tickets}
              currentUser={currentUser}
              onSelectTicket={(ticket) => setSelectedTicketId(ticket.id)}
              onOpenNewTicket={() => setIsNewTicketOpen(true)}
            />
            </>
          )}

          {viewMode === 'kanban' && (
            <TicketKanban
              tickets={tickets}
              currentUser={currentUser}
              onSelectTicket={(ticket) => setSelectedTicketId(ticket.id)}
              onUpdateStatus={handleUpdateStatus}
            />
          )}

          {viewMode === 'stats' && <DashboardStats tickets={tickets} />}

          {viewMode === 'audit' && <AuditLogsViewer currentUser={currentUser} />}

          {viewMode === 'inventory' && (
            currentUser.role === 'admin' ? (
              <TechInventoryView
                equipments={equipments}
                movements={movements}
                deliveryTerms={deliveryTerms}
                brand={config.domainBrands?.[currentUser.corporateDomain]}
                sheetSync={sheetSync}
                gasConfig={gasConfig}
                currentUser={currentUser}
                onSaveEquipment={handleSaveEquipment}
                onSaveMovement={handleSaveMovement}
                onUpdateEquipmentPhotos={handleUpdateEquipmentPhotos}
                onSaveDeliveryTerm={handleSaveDeliveryTerm}
                onSaveGasConfig={handleSaveGasConfig}
                onImportEquipments={handleImportEquipments}
              />
            ) : (
              <div className="p-8 text-center text-rose-500 font-bold bg-rose-500/10 border border-rose-500/20 rounded-2xl">
                Acesso Negado: O Estoque Tecnológico é restrito exclusivamente aos Administradores do Helpdesk.
              </div>
            )
          )}
        </main>
      </div>

      {/* Ticket Details Modal */}
      {selectedTicket && canViewTicket(currentUser, selectedTicket) && (
        <TicketDetailModal
          key={selectedTicket.id}
          ticket={selectedTicket}
          comments={currentComments}
          currentUser={currentUser}
          onClose={() => setSelectedTicketId(null)}
          onAddComment={handleAddComment}
          onUpdateStatus={handleUpdateStatus}
          onUpdatePriority={handleUpdatePriority}
          onAssignToMe={handleAssignToMe}
        />
      )}

      {/* New Ticket Modal */}
      {isNewTicketOpen && (
        <NewTicketModal
          currentUser={currentUser}
          config={config}
          onClose={() => setIsNewTicketOpen(false)}
          onCreateTicket={handleCreateTicket}
        />
      )}

      {/* Admin Settings Modal */}
      {isSettingsOpen && currentUser.role === 'admin' && (
        <AdminSettingsModal
          config={config}
          currentDomain={currentUser.corporateDomain}
          currentUserEmail={currentUser.email}
          onClose={() => setIsSettingsOpen(false)}
          onSaveConfig={handleSaveConfig}
        />
      )}

      {receipt && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white shadow-lg">
          Chamado {receipt} aberto com sucesso.
        </div>
      )}
      {/* Real-time Floating Toast Alert */}
      <ToastAlert
        notification={activeToast}
        onDismiss={() => setActiveToast(null)}
        onOpenTicket={(ticketId) => handleSelectTicketById(ticketId)}
        onPreviewEmail={(notif) => setPreviewEmailNotif(notif)}
      />

      {/* Corporate Email Preview Modal */}
      {previewEmailNotif && (
        <EmailPreviewModal
          notification={previewEmailNotif}
          onClose={() => setPreviewEmailNotif(null)}
          onOpenTicket={(ticketId) => handleSelectTicketById(ticketId)}
        />
      )}

      {/* Illustrated User & Admin Manuals Modal */}
      <UserManualModal
        isOpen={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        currentUser={currentUser}
        initialMode={manualInitialMode}
      />
    </div>
  );
}
