const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createRequire } = require("node:module");
const { Readable } = require("node:stream");
const { isSupported } = require("./check-node-version.cjs");

test("les versions de Node incompatibles sont refusees", () => {
  for (const version of ["20.19.0", "22.22.1", "23.0.0", "24.14.9", "25.0.0"]) {
    assert.equal(isSupported(version), false, version);
  }
  for (const version of ["22.22.2", "22.23.0", "24.15.0", "26.0.0"]) {
    assert.equal(isSupported(version), true, version);
  }
});

test("les archives electron-builder restent compatibles avec node-gyp", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "sirius-deps-"));
  const archive = path.join(directory, "app.tar");
  const source = path.join(directory, "source.txt");
  const destination = path.join(directory, "out");
  await fs.mkdir(path.join(destination, "app"), { recursive: true });
  t.after(async () => {
    await fs.rm(path.join(destination, "app", "source.txt"), { force: true });
    await fs.rmdir(path.join(destination, "app"));
    await fs.rmdir(destination);
    await fs.rm(source, { force: true });
    await fs.rm(archive, { force: true });
    await fs.rmdir(directory);
  });

  const builderRequire = createRequire(require.resolve("app-builder-lib/package.json"));
  const gypRequire = createRequire(require.resolve("node-gyp/package.json"));
  const gyp = gypRequire("node-gyp")();
  gyp.parseArgv(["node", "node-gyp", "rebuild"]);
  assert.equal(gyp.todo[0].name, "rebuild");
  assert.equal(typeof gyp.commands.rebuild, "function");
  await fs.writeFile(source, "archive ΣIRIUS");
  await builderRequire("tar").create(
    { file: archive, cwd: directory, portable: true, prefix: "app" },
    ["source.txt"],
  );
  const input = Readable.from([await fs.readFile(archive)]);
  await gypRequire("tar").extract({
    cwd: destination,
    input: input.iterator({ destroyOnReturn: false }),
  });
  assert.equal(await fs.readFile(path.join(destination, "app", "source.txt"), "utf8"), "archive ΣIRIUS");
});

test("les outils de build conservent les propriétés plist et les sélecteurs SVG", () => {
  const plist = require("plist");
  const data = { CFBundleName: "ΣIRIUS", flags: [true, false] };
  assert.deepEqual(plist.parse(plist.build(data)), data);

  const css = require("css-select");
  const document = require("htmlparser2").parseDocument('<svg><g class="visible"><path d="M0 0"/></g></svg>');
  assert.equal(css.selectAll("svg > g.visible path[d]", document).length, 1);
});
