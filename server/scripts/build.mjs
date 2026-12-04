import { build } from 'esbuild';

// Bundle the API (including the TypeScript @drvf/shared workspace) into a single ESM file.
// Third-party npm packages stay external and are resolved from node_modules at runtime.
await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  sourcemap: true,
  plugins: [
    {
      name: 'externalize-npm',
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (args) =>
          args.path.startsWith('@drvf/') ? undefined : { path: args.path, external: true },
        );
      },
    },
  ],
});

console.log('✔ Server bundled to dist/index.js');
