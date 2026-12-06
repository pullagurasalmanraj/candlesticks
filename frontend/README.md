# React + Vite

## Dashboard tests and coverage

Run `npm ci` followed by `npm test` for the component and integration tests.
Run `npm run test:coverage` to also write `coverage/lcov.info` and
`coverage/coverage-summary.json`. LCOV source paths are relative to the repository
root so the report can be downloaded and imported by the SonarQube agent.

Azure Pipelines generates and publishes this report whenever SonarQube runs,
including scans triggered by changes outside the frontend. Tests and generated
coverage reports are classified separately from application sources. The existing
SonarQube Quality Gate continues to enforce coverage on new code.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
