import test from 'node:test';
import assert from 'node:assert/strict';
import { saveEquipmentWithConfirmation } from '../src/features/inventory/persistence.ts';

const equipment = { id: 'equipment-1', internalCode: 'EQP-1' };

test('equipment state commits only after persistence succeeds', async () => {
  const events = [];
  await saveEquipmentWithConfirmation(
    equipment,
    async () => { events.push('persisted'); },
    saved => events.push(`committed:${saved.id}`)
  );
  assert.deepEqual(events, ['persisted', 'committed:equipment-1']);
});

test('failed equipment persistence does not commit local state', async () => {
  let committed = false;
  await assert.rejects(
    saveEquipmentWithConfirmation(
      equipment,
      async () => { throw new Error('offline'); },
      () => { committed = true; }
    ),
    /offline/
  );
  assert.equal(committed, false);
});
