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

## Enable CodeRabbit after the first push

The repository owner signs in to CodeRabbit with GitHub, installs or configures its GitHub App, and selects this repository under repository access. For the upstream project, select `umeshteja16/travelers-log`. A personal copy needs its own installation access. [CodeRabbit quickstart](https://docs.coderabbit.ai/getting-started/quickstart)

The root [CodeRabbit configuration](.coderabbit.yaml) enables automatic reviews on ready-for-review pull requests and gives reviewers journal-specific guidance. Open a small non-draft PR into `main` and check for the CodeRabbit review alongside the GitHub Actions checks. If it is missing, check the GitHub App’s repository access and the review settings in CodeRabbit. Contributors can respond to findings in the PR and push fixes to the same branch. The maintainer decides what to merge. [Configuration reference](https://docs.coderabbit.ai/reference/configuration)
