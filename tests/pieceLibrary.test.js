const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'public', 'library');
const themes = JSON.parse(fs.readFileSync(path.join(dir, 'pieces.json'), 'utf8'));
const ids = themes.flatMap(t => t.pieces.map(([id]) => id));

describe('Picture library', () => {
  it('lists every picture once', () => {
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has a white and a black file for every picture, and nothing else', () => {
    const wanted = ids.flatMap(id => [`${id}-black.webp`, `${id}-white.webp`]).sort();
    expect(fs.readdirSync(dir).filter(f => f !== 'pieces.json').sort()).toEqual(wanted);
  });

  // The rules look for names such as "King.png" in a piece's picture, so a library picture must never match one
  it('uses lower-case file names', () => {
    ids.forEach(id => expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/));
  });
});
