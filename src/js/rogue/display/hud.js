const genderSymbols = {
  Male: '♂',
  Female: '♀'
};

const genderColors = {
  Male: '#66ccff',
  Female: '#ff88cc'
};

const alignmentSymbols = {
  Good: '☀',
  Neutral: '☯',
  Evil: '☾'
};

const alignmentColors = {
  Good: '#ffd700',
  Neutral: '#dddddd',
  Evil: '#bb88ff'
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

function flattenParts(parts) {
  return parts.map(part => part.text).join('');
}

function makeSymbolParts(player) {
  const gender = player.gender;
  const alignment = player.getAlign();

  return [
    {
      text: genderSymbols[gender] || '?',
      fg: genderColors[gender] || '#ffffff'
    },
    {
      text: ' ',
      fg: null
    },
    {
      text: alignmentSymbols[alignment] || '?',
      fg: alignmentColors[alignment] || '#ffffff'
    }
  ];
}

function buildIdentityCandidates(player, showTitle = false) {
  const name = player.name;
  const gender = player.gender;
  const alignment = player.getAlign();
  const race = player.race;
  const profession = player.profession;

  const raceCode = getCode(raceCodes, race);
  const professionCode = getCode(professionCodes, profession);

  const title = showTitle && player.professionInst
    ? player.professionInst.title
    : null;

  const symbolParts = makeSymbolParts(player);

  const candidates = [];

  if(title && title !== profession) {
    candidates.push([
      { text: `${name} `, fg: null },
      ...symbolParts,
      { text: ` ${gender} ${alignment} ${race} ${profession} (${title})`, fg: null }
    ]);
  }

  candidates.push(
    [
      { text: `${name} `, fg: null },
      ...symbolParts,
      { text: ` ${gender} ${alignment} ${race} ${profession}`, fg: null }
    ],
    [
      { text: `${name} `, fg: null },
      ...symbolParts,
      { text: ` ${race} ${profession}`, fg: null }
    ],
    [
      { text: `${name} `, fg: null },
      ...symbolParts,
      { text: ` ${raceCode}${professionCode}`, fg: null }
    ],
    [
      { text: `${name} `, fg: null },
      ...symbolParts
    ],
    [
      { text: name, fg: null }
    ]
  );

  return candidates;
}

export function getIdentityParts(player, width, showTitle = false) {
  if(width <= 0) return [];

  const candidates = buildIdentityCandidates(player, showTitle);

  const fitting = candidates.find(
    candidate => flattenParts(candidate).length <= width
  );

  if(fitting) return fitting;

  // At this point even the plain name does not fit.
  // Preserve the name rather than forcing metadata.
  return [{ text: shorten(player.name, width), fg: null }];
}

export function formatIdentity(player, width, showTitle = false) {
  return flattenParts(getIdentityParts(player, width, showTitle));
}

export function drawParts(display, x, y, parts, width) {
  if(width <= 0) return;

  let cursor = x;
  let remaining = width;

  for(let i = 0; i < parts.length && remaining > 0; i++) {
    const part = parts[i];
    const text = String(part.text || '');

    for(let j = 0; j < text.length && remaining > 0; j++) {
      display.draw(cursor, y, text[j], part.fg || undefined);
      cursor++;
      remaining--;
    }
  }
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
      return shorten(field, width);
    }
  }

  return result;
}