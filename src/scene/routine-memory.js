const storageKey = '3d-ai-office.routine.v1';

export function createRoutineMemory() {
  const records = new Map();
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      for (const [id, record] of Object.entries(stored)) {
        const activities = Array.isArray(record?.activities)
          ? record.activities.filter((activity) => typeof activity === 'string').slice(0, 2) : [];
        const partner = typeof record?.partner === 'string' ? record.partner : undefined;
        records.set(id, { activities, partner });
      }
    }
  } catch {
    // The routine can still keep its memory for this session.
  }

  function update(id, change) {
    records.set(id, { ...records.get(id), ...change });
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(records)));
    } catch {
      // Keep the session running when storage is unavailable.
    }
  }

  return {
    read: (id) => records.get(id),
    rememberActivities(id, activities) {
      update(id, { activities });
      save();
    },
    rememberPartner(first, second) {
      update(first, { partner: second });
      update(second, { partner: first });
      save();
    },
  };
}
