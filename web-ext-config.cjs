// Settings for Mozilla's web-ext tool (lint, build, sign) when run from the repo root.
module.exports = {
  ignoreFiles: [
    'README.md', 'CHANGELOG.md', 'release-notes.md', 'LICENSE', 'web-ext-config.cjs', '.gitignore', '.github', '.github/**',
    'tests', 'tests/**', 'sheet', 'sheet/**', 'scripts', 'scripts/**', 'site', 'site/**',
    'dist', 'dist/**', 'mod', 'mod/**', 'build', 'build/**', 'docs', 'docs/**', 'changes', 'changes/**', 'AGENTS.md', 'CLAUDE.md', 'site-dist', 'site-dist/**', 'web-ext-artifacts', 'web-ext-artifacts/**',
    'node_modules', 'node_modules/**', '*.zip', '**/*.zip', '*.xpi', '*.pem'
  ],
  build: { overwriteDest: true }
};
