import { execFileSync } from 'node:child_process';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { releasePackages } from './packages.mjs';

// The checked-in starter locks published packages. A packed starter must name the
// release that contains it, whose integrity cannot exist yet: omit those lock
// entries so the application's first npm install records them.
export async function stageStarter(root, destination, version) {
  const starter = resolve(destination, 'starter');
  const source = resolve(root, 'examples/starter');
  // Match the download without packing local builds, editor files or .env.
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: source, encoding: 'utf8' });
  for (const file of tracked.split('\0').filter(Boolean)) {
    await cp(resolve(source, file), resolve(starter, file === '.gitignore' ? 'gitignore' : file));
  }
  const files = ['package.json', 'package-lock.json'].map(file => resolve(starter, file));
  const [manifest, lock] = await Promise.all(files.map(async file => JSON.parse(await readFile(file, 'utf8'))));
  for (const { name } of releasePackages) {
    delete lock.packages[`node_modules/${name}`];
    for (const { dependencies } of [manifest, lock.packages['']]) {
      if (dependencies[name]) { dependencies[name] = version; }
    }
  }
  await writeFile(files[0], `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(files[1], `${JSON.stringify(lock, null, 2)}\n`);
}
