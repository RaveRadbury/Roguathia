
import * as Behaviors from '../behaviors/_all';
import { Attack } from '../../definitions/attack';

export class Bite extends Attack {}
export class Claw extends Attack {}
export class Touch extends Attack {}
export class Bearhug extends Attack {}

export class Poison extends Attack {
  hitString(owner, target, damage, extra) {
    let psn = ``;
    if(extra && !target.hasTrait('PoisonResistance')) {
      psn = ` ${target.name} got poisoned!`;
      target.addUniqueBehavior(Behaviors.Poisoned());
    }
    return `${owner.name} hit ${target.name} for ${damage} damage!${psn}`;
  }
  hitCallback(owner, target, damage) {
    const result = super.hitCallback(owner, target, damage);
    return this.percent == null ? true : result;
  }
}

export class ElectricTouch extends Attack {
  hitString(owner, target, damage, extra) {
    let zap = ``;
    if(extra) {
      zap = ` ${target.name} got zapped!`;
      target.addUniqueBehavior(Behaviors.Stunned());
    }
    return `${owner.name} hit ${target.name} for ${damage} damage!${zap}`;
  }
  hitCallback(owner, target, damage) {
    super.hitCallback(owner, target, damage);
    return true;
  }
}

export class Explode extends Attack {
  hitString(owner, target, damage) {
    return `${owner.name} explodes! ${target.name} took ${damage} damage.`;
  }

  canHit() { return true; }

  afterHitCallback(owner) {
    owner.die(owner);
  }
}

export class SeductiveTouch extends Attack {
  hitString(owner, target, damage, extra) {
    let sed = ``;
    if(extra) {
      sed = ` ${target.name} is seduced!`;
      target.addUniqueBehavior(Behaviors.Seduced());
    }
    return `${owner.name} hit ${target.name} for ${damage} damage!${sed}`;
  }
  hitCallback(owner, target, damage) {
    super.hitCallback(owner, target, damage);
    return true;
  }
}

export class TelepathicBlast extends Attack {
  hitString(owner, target, damage) {
    return `${target.name} got blasted by ${owner.name}'s psychic blast for ${damage} damage!`;
  }

  hitCallback(owner, target, damage) {
    super.hitCallback(owner, target, damage);
    return owner.hasTrait('Telepathy');
  }
}