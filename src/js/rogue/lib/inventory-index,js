const cache = new WeakMap();
const owners = new WeakMap();

export function getInventoryIndex(owner) {
  const revision = owner._inventoryRevision || 0;
  const previous = cache.get(owner);

  if(previous &&
     previous.revision === revision &&
     previous.inventory === owner.inventory) {
    return previous;
  }

  const index = {
    revision,
    inventory: owner.inventory,
    hands: [],
    launchers: [],
    attacks: [],
    healing: [],
    byType: Object.create(null)
  };

  const seen = Object.create(null);

  (owner.inventory || []).forEach(item => {
    owners.set(item, owner);
    const type = item.getType();

    if(!index.byType[type]) {
      index.byType[type] = [];
    }

    index.byType[type].push(item);

    if(item.getParentType() === 'hands') {
      index.hands.push(item);
    }

    if(item.range) {
      index.launchers.push(item);
    }

    if(item.healRoll) {
      index.healing.push(item);
    }

    if(item.charges != null && item.charges <= 0) {
      return;
    }

    (item.attacks || []).forEach(attack => {
      const key = JSON.stringify([
        type,
        item.buc,
        item.enchantment,
        item.manaCost,
        item.charges != null,
        attack.getType(),
        attack.roll,
        attack.toHit,
        attack.range,
        attack.chance,
        attack.element
      ]);

      if(seen[key]) return;

      seen[key] = true;
      index.attacks.push(attack);
    });
  });

  cache.set(owner, index);

  return index;
}

export function getIndexedAmmo(owner, launcher) {
  const index = getInventoryIndex(owner);
  const ammo = [];

  launcher.range.ammo.forEach(type => {
    (index.byType[type] || []).forEach(item => {
      if(item.canUse(owner)) ammo.push(item);
    });
  });

  return ammo;
}

export function invalidateIndexedItem(item) {
  const owner = owners.get(item);

  if(owner &&
     owner.inventory &&
     owner.inventory.indexOf(item) !== -1) {
    owner.markInventoryChanged();
  }
}