
const genderSymbols = {
  Male: '♂',
  Female: '♀'
};

const alignmentSymbols = {
  Good: '☀',
  Neutral: '☯',
  Evil: '☾'
};

const raceCodes = {
  Canine: 'Ca',
  Demon: 'De',
  Elemental: 'Em',
  Elf: 'El',
  Gnome: 'Gn',
  Human: 'Hu',
  Insect: 'In',
  Jelly: 'Je',
  Kobold: 'Ko',
  Lizard: 'Li',
  Lizardman: 'Lm',
  Manticore: 'Ma',
  Orc: 'Or',
  Pudding: 'Pu',
  Psionic: 'Ps',
  Rat: 'Ra',
  Snake: 'Sn',
  Spider: 'Sp',
  Spore: 'Sr'
};

const professionCodes = {
  Archaeologist: 'Ar',
  Barbarian: 'Ba',
  Caveman: 'Ca',
  Developer: 'De',
  Healer: 'He',
  Knight: 'Kn',
  Monk: 'Mk',
  Monster: 'Mo',
  Priest: 'Pr',
  Ranger: 'Ra',
  Rogue: 'Ro',
  Tourist: 'To',
  Valkyrie: 'Va',
  Wizard: 'Wi'
};

function getCode(codes, value) {
  return codes[value] || String(value || '??').substring(0, 2);
}

function shorten(text, width) {
  if(width <= 0) return '';
  if(text.length <= width) return text;
  if(width === 1) return text[0];

  return text.substring(0, width - 1) + '…';
}

export function formatIdentity(player, width, showTitle = false) {
  const name = player.name;
  const gender = player.gender;
  const alignment = player.getAlign();
  const race = player.race;
  const profession = player.profession;

  const genderSymbol = genderSymbols[gender] || '?';
  const alignSymbol = alignmentSymbols[alignment] || '?';

  const symbols = `${genderSymbol}${alignSymbol}`;

  const raceCode = getCode(raceCodes, race);
  const professionCode = getCode(professionCodes, profession);

  const codes = `${raceCode}${professionCode}`;

  const full = `${name} ${genderSymbol} ${gender} ${alignSymbol} ${alignment} ${race} ${profession}`;

  const title = showTitle && player.professionInst
    ? player.professionInst.title
    : null;

  const candidates = [];

  if(title && title !== profession) {
    candidates.push(`${full} (${title})`);
  }

  candidates.push(
    full,
    `${name} ${symbols} ${race} ${profession}`,
    `${name} ${symbols} ${raceCode}${profession}`,
    `${name} ${symbols} ${race}${professionCode}`,
    `${name} ${symbols} ${codes}`
  );

  const fitting = candidates.find(
    candidate => candidate.length <= width
  );

  if(fitting) return fitting;

  // Reserve room for compact identity metadata.
  // Only shorten the name when compression has
  // exhausted the other representations.
  const suffix = ` ${symbols} ${codes}`;
  const nameWidth = width - suffix.length;

  if(nameWidth >= 5) {
    return shorten(name, nameWidth) + suffix;
  }

  // Extremely narrow viewports.
  const symbolSuffix = ` ${symbols}`;

  if(name.length + symbolSuffix.length <= width) {
    return name + symbolSuffix;
  }

  return shorten(name, width);
}

export function fitFields(width, fields) {
  if(width <= 0) return '';

  let result = '';

  for(let i = 0; i < fields.length; i++) {
    const field = fields[i];

    if(!field) continue;

    const candidate = result
      ? `${result} ${field}`
      : field;

    if(candidate.length <= width) {
      result = candidate;
    } else if(i === 0) {
      // Preserve as much of the highest-priority
      // field as possible in extreme conditions.
      return shorten(field, width);
    }
  }

  return result;
}
