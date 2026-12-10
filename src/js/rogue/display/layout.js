const STORAGE_KEY = 'roguathia.partyLayout';
const layouts = ['1x4', '2x2', '4x1'];

let arrangement = '2x2';

try {
  const saved = window.localStorage.getItem(STORAGE_KEY);

  if(layouts.indexOf(saved) !== -1) {
    arrangement = saved;
  }
} catch(error) {}

export function getLayout() {
  return arrangement;
}

export function setLayout(value) {
  if(layouts.indexOf(value) === -1) return false;

  arrangement = value;

  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch(error) {}

  return true;
}

export function getGrid(count) {
  count = Math.max(1, Math.min(4, count || 1));

  const columns = Math.min(
    count,
    parseInt(arrangement, 10)
  );

  return {
    columns,
    rows: Math.ceil(count / columns)
  };
}

export function getPanes(width, height, count) {
  const { columns, rows } = getGrid(count);

  // Reserve one character cell for each separator.
  const usableWidth = width - columns + 1;
  const usableHeight = height - rows + 1;

  const panes = [];
  const vertical = [];
  const horizontal = [];

  for(let i = 0; i < count; i++) {
    const column = i % columns;
    const row = Math.floor(i / columns);

    const x = Math.floor(
      column * usableWidth / columns
    ) + column;

    const y = Math.floor(
      row * usableHeight / rows
    ) + row;

    const right = Math.floor(
      (column + 1) * usableWidth / columns
    ) + column;

    const bottom = Math.floor(
      (row + 1) * usableHeight / rows
    ) + row;

    panes.push({
      x,
      y,
      width: right - x,
      height: bottom - y
    });
  }

  for(let i = 1; i < columns; i++) {
    vertical.push(
      Math.floor(i * usableWidth / columns) + i - 1
    );
  }

  for(let i = 1; i < rows; i++) {
    horizontal.push(
      Math.floor(i * usableHeight / rows) + i - 1
    );
  }

  return { panes, vertical, horizontal };
}

export function drawDividers(display, geometry) {
  const { width, height } = display.getOptions();

  geometry.vertical.forEach(x => {
    for(let y = 0; y < height; y++) {
      display.draw(x, y, '‖');
    }
  });

  geometry.horizontal.forEach(y => {
    for(let x = 0; x < width; x++) {
      display.draw(x, y, '=');
    }
  });
}

// Draw a single line without wrapping into another pane.
export function drawLine(display, x, y, text, width, fg) {
  const line = String(text == null ? '' : text)
    .substring(0, Math.max(0, width));

  for(let i = 0; i < line.length; i++) {
    display.draw(x + i, y, line[i], fg);
  }
}

export function drawCenteredLine(display, x, y, text, width) {
  const line = String(text == null ? '' : text)
    .trim()
    .substring(0, Math.max(0, width));

  const offset = Math.max(0,
    Math.floor(width / 2) - Math.floor(line.length / 2)
  );

  drawLine(display, x + offset, y, line, width - offset);
}