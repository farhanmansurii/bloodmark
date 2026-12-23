# The JSON format is the promise, not the engine

The engine is written in Blood 0.0.19, a language that promises no backward compatibility before 1.0. We keep it because it gives one small engine for the command line and the browser, but we pin that version and treat only the JSON format as stable. Any other engine that reads the same JSON and passes the same tests can replace it.

## Consequences

- A change that breaks the JSON format needs a new `version`. A change inside the engine does not.
- Templates, the editor and the TypeScript packages must not depend on how the engine works inside.
