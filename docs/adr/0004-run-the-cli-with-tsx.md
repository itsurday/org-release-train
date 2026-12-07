# 0004. Run the CLI with tsx

Status: accepted (2026-12-07)

## Context

`npm run train -- <command>` can run compiled `dist/` files or run the TypeScript sources directly.
The CLI is a local tool that is not published as a package.

## Decision

`train` runs `tsx src/cli.ts`. `build` still compiles to `dist/` with `tsc`, and `lint` runs ESLint
and a type check, because tsx removes types without checking them.

## Consequences

- No stale build output between a code change and a run.
- The CLI needs the development dependencies (`npm ci`).
- Type errors appear in `lint` and `build`, not when a command starts.
