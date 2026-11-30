// Stamps icon + version info onto the exe. Replaces electron-builder's own step,
// which needs symlink privileges on Windows that normal accounts don't have.
const path = require('path');
const fs = require('fs');
const rcedit = require('rcedit');
const pngToIco = require('png-to-ico');

exports.default = async function (context) {
  const { productFilename, info } = context.packager.appInfo;
  const exe = path.join(context.appOutDir, `${productFilename}.exe`);
  const ico = path.join(__dirname, 'icon.ico');
  fs.writeFileSync(ico, await pngToIco(path.join(__dirname, 'icon256.png')));
  const version = context.packager.appInfo.version;
  await rcedit(exe, {
    icon: ico,
    'file-version': version,
    'product-version': version,
    'version-string': {
      ProductName: 'Chess 2',
      FileDescription: 'Chess 2',
      CompanyName: 'Chess 2',
      OriginalFilename: `${productFilename}.exe`,
    },
  });
};
