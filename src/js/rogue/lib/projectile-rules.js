export function isPhysicalProjectile(item) {
  return !!(
    item &&
    item.charges != null &&
    (item.attacks || []).some(attack =>
      attack.getType() === 'shot'
    )
  );
}

export function compatibleLauncher(item, launcher) {
  return !!(
    item &&
    launcher &&
    launcher.range &&
    launcher.range.ammo.indexOf(item.getType()) !== -1
  );
}

export function canFireProjectile(owner, attack, launcher = null) {
  const item = attack._itemRef;

  if(attack.getType() !== 'shot' || !item) {
    return true;
  }

  if(launcher) {
    return compatibleLauncher(item, launcher) &&
      owner.isEquipped(launcher);
  }

  return !item.requiresLauncher;
}

export function attackRange(attack, launcher = null) {
  const item = attack._itemRef;

  if(!launcher &&
     attack.getType() === 'shot' &&
     item &&
     item.handRange != null) {
    return item.handRange;
  }

  return attack.range;
}

export function attackRoll(attack, launcher = null) {
  const item = attack._itemRef;

  if(!launcher &&
     attack.getType() === 'shot' &&
     item &&
     item.handRoll != null) {
    return item.handRoll;
  }

  return attack.roll;
}