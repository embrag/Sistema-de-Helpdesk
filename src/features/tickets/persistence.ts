import { doc, runTransaction } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import type { Ticket } from '../../types';
import { ticketPatch, type TicketChange } from './changes';

export async function updateTicketSafely(expected: Ticket, change: TicketChange): Promise<Ticket | null> {
  const user = auth.currentUser;
  if (!user?.email || user.email.toLowerCase().split('@')[1] !== expected.tenantDomain) {
    throw new Error('Sessão ou empresa divergente. Entre novamente.');
  }
  const ref = doc(db, 'tickets', expected.id);
  return runTransaction(db, async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists()) throw new Error('Chamado não encontrado.');
    if (auth.currentUser?.uid !== user.uid) throw new Error('A sessão mudou. Entre novamente.');
    const current = snapshot.data() as Ticket;
    const patch = ticketPatch(current, expected, change, new Date().toISOString());
    if (!patch) return null;
    tx.update(ref, patch);
    return { ...current, ...patch };
  });
}
