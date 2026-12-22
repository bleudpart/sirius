function isSupported(version) {
  const [major, minor, patch] = version.split(".").map(Number);
  return (major === 22 && (minor > 22 || (minor === 22 && patch >= 2)))
    || (major === 24 && minor >= 15)
    || major >= 26;
}

if (require.main === module && !isSupported(process.versions.node)) {
  console.error(`Node.js ${process.versions.node} n'est pas compatible. Utilisez Node 22.22.2 minimum, 24.15 minimum ou 26 et suivants.`);
  process.exitCode = 1;
}

module.exports = { isSupported };
