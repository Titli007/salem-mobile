const fs = require('fs');
const path = require('path');

const BOOTSPLASH_DIR = path.join(__dirname, '..', 'assets', 'bootsplash');
const ANDROID_DIR = path.join(BOOTSPLASH_DIR, 'android');

const mappings = [
  { src: 'logo.png', dest: 'logo.png' },
  { src: 'logo.png', dest: 'drawable-mdpi/bootsplash_logo.png' },
  { src: 'logo@1,5x.png', dest: 'drawable-hdpi/bootsplash_logo.png' },
  { src: 'logo@2x.png', dest: 'drawable-xhdpi/bootsplash_logo.png' },
  { src: 'logo@3x.png', dest: 'drawable-xxhdpi/bootsplash_logo.png' },
  { src: 'logo@4x.png', dest: 'drawable-xxxhdpi/bootsplash_logo.png' },
];

mappings.forEach(({ src, dest }) => {
  const srcPath = path.join(BOOTSPLASH_DIR, src);
  const destPath = path.join(ANDROID_DIR, dest);
  
  if (fs.existsSync(srcPath)) {
    const destDir = path.dirname(destPath);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    console.log(`Copying ${src} to ${dest}`);
    fs.copyFileSync(srcPath, destPath);
  } else {
    console.warn(`Source not found: ${srcPath}`);
  }
});
