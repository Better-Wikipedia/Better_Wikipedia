const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const icons = [
  ['brand-mark.svg', 'icon.png'],
  ['taskbar-mark-white.svg', 'icon-white.png'],
];

Promise.all(icons.map(async ([source, target]) => {
  const svg = fs.readFileSync(path.join(root, 'src', source));
  await sharp(svg).resize(512, 512).png().toFile(path.join(root, 'build', target));
}))
  .then(() => console.log('Taskbar icons written'))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
