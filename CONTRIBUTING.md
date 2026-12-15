Thanks for your interest in contributing to Bamboo CSS 💖. These guidelines should help you prepare your contribution.

## Setup the Project

Install Node.js and the pnpm version named in the root `package.json`, plus Rust through rustup. The native extractor's
`packages/native-extractor/rust-toolchain.toml` pins the Rust toolchain; rustup installs it when the package builds.
`cargo --version` should work before you run `pnpm install`, whose prepare step builds the Rust/Oxc extractor as well as
the TypeScript packages. Consumers of published Bamboo packages use bundled binaries and do not need Rust.

1. Fork the repo (click the <kbd>Fork</kbd> button at the top right of [this page](https://github.com/gajus/bamboocss))

2. Clone your fork locally

```sh
git clone https://github.com/<your_github_username>/bamboocss.git
cd bamboocss
```

3. Run `pnpm install` to install the dependencies and build the packages.

> If you run into any issues during this step, [open an issue](https://github.com/gajus/bamboocss/issues).

## Development

Bamboo CSS is a monorepo.

### Directory Structure

| Package                                       | Description                                              |
| --------------------------------------------- | -------------------------------------------------------- |
| [cli](packages/cli)                           | CLI package installed by the end user                    |
| [core](packages/core)                         | Core features of Bamboo (utility, recipes, etc)          |
| [config](packages/config)                     | Functions for reading and merging the bamboo config      |
| [generator](packages/generator)               | Codegen artifacts (js, css, types)                       |
| [is-valid-prop](packages/is-valid-prop)       | Checks whether a prop is a valid css prop                |
| [node](packages/node)                         | The Node.js API of Bamboo's features                     |
| [native-extractor](packages/native-extractor) | Rust/Oxc extraction, static evaluation and fold analysis |
| [token-dictionary](packages/token-dictionary) | Processes tokens and semantic tokens                     |
| [shared](packages/shared)                     | Shared TS                                                |

### Tooling

- [PNPM](https://pnpm.io/) to manage packages and dependencies
- [tsdown](https://tsdown.dev/) to bundle packages
- Rust/Cargo to build the native stylesheet extractor
- [Vitest](https://vitest.dev/) for testing, mostly using snapshots
- [Changeset](https://github.com/atlassian/changesets) for changes documentation, changelog generation, and release
  management.

### Commands

**`pnpm install`**: bootstraps the entire project, symlinks all dependencies for cross-component development and builds
all components.

**`pnpm dev`**: starts tsdown with watch mode for all packages.

**`pnpm build`**: run build for all packages.

**`pnpm test`**: run test for all packages.

**`pnpm release`**: publish changed packages.

## Think you found a bug?

Follow the issue template and include a minimal reproduction, ideally as a GitHub repo, CodeSandbox or StackBlitz.

## Proposing new or changed API?

Explain the proposal and include sample API code. Proposals that don't line up with our roadmap or lack a thoughtful
explanation will be closed.

## Making a Pull Request?

Pull requests need only the :+1: of two or more collaborators to be merged; when the PR author is a collaborator, that
counts as one.

### Commit Convention

Write commit messages as `category(scope or module): message`, using one of these categories:

- `feat / feature`: new code or new features
- `fix`: a bug fix (reference the issue, if there is one)
- `refactor`: a code change that is neither a fix nor a feature
- `docs`: new or changed documentation (README, usage docs for a library or the CLI)
- `build`: changes to the build or to dependencies, including new ones
- `test`: new or changed tests
- `ci`: continuous integration configuration (GitHub Actions, CI system)
- `chore`: anything that fits none of the above

For the full specification, see https://www.conventionalcommits.org/ or the
[Angular Commit Message Guidelines](https://github.com/angular/angular/blob/22b96b9/CONTRIBUTING.md#-commit-message-guidelines).

### Steps to PR

1. Fork the bamboo repository and clone your fork

2. Create a branch off `main`, named `[type/scope]`, for example `fix/accordion-hook` or `docs/menu-typo`. `type` is
   `docs`, `fix`, `feat`, `build` or any other conventional commit type; `scope` is a short id describing the work.

3. Make and commit your changes following the
   [commit convention](https://github.com/gajus/bamboocss/blob/main/CONTRIBUTING.md#commit-convention). As you develop,
   run `pnpm build` and `pnpm test <path>` (for example `pnpm test packages/core`) from the repository root to check
   your work.

4. Run `pnpm changeset` to describe your changes for the changelog.
   [Learn more about Changeset](https://github.com/atlassian/changesets/tree/master/packages/cli).

> For minor changes such as CI config or oxfmt, run `pnpm changeset add --empty` to generate an empty changeset file.

### Tests

All commits that fix bugs or add features need a test.

## Want to help improve the docs?

The docs site lives in [`website/content/docs`](./website/content/docs/).

## License

By contributing your code to the bamboo GitHub repository, you agree to license your contribution under the MIT license.
