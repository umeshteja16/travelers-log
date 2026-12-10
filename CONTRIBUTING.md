# Contributing to Traveler’s Log

1. Fork the repository on GitHub, clone your fork, and create a branch with `git switch -c fix/short-description`.
2. Follow the [local setup](README.md#start-a-local-journal) using Node.js 24, npm, disposable credentials, and sample notes.
3. Make a focused change. If it fixes a bug, describe how to reproduce it and cover the affected behavior with a test when practical.
4. Run the following checks from the project directory:

   ```sh
   npm ci
   npx next typegen
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```

5. Review `git diff` and `git status`, commit your change, and push the branch to your fork. Open a pull request against `main`. Describe what changed, why, and which checks you ran. For UI changes, include screenshots using sample data.

The maintainer reviews correctness, tests, privacy, and compatibility with existing notes and backups. Keep bug reports, screenshots, and test fixtures free of credentials, real journal entries, and personal attachments. The supported deployment serves one person. Multi-account authentication, ownership, and isolation are deferred.
