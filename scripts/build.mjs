import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'student.html', 'educator.html', 'admin.html', 'manus-routes.json']) {
  await cp(file, `dist/${file}`);
}
await cp('assets', 'dist/assets', { recursive: true });
await writeFile('dist/.nojekyll', '');
console.log('Exported all four Arabic academy pages and local assets to dist.');
