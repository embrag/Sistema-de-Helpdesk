import type { Equipment } from '../../types';

export async function saveEquipmentWithConfirmation(
  equipment: Equipment,
  persist: (equipment: Equipment) => Promise<void>,
  commit: (equipment: Equipment) => void
): Promise<void> {
  await persist(equipment);
  commit(equipment);
}
