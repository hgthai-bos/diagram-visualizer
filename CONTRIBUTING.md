# Contributing

Propose one change with a technical motivation, evidence, before and after graphs, compatibility assessment and affected examples. Use synthetic data. Do not copy team architecture, saved scenes or credentials into a proposal.

| Change | Review requirements |
| --- | --- |
| New type or alias | Define its distinct technical meaning, canonical key, label, aliases, native shape and existing semantic role. Include English and Vietnamese equivalence tests and negative tests for ambiguous aliases. |
| Palette or state | Change the token source only. Show both profiles, legibility and a state label that survives grayscale. Record migration effects. |
| Connector | Document semantics, direction, line style, required label, verification and inference rules. Add topology, binding and rendering checks. |
| Template | Provide a separate template version, scope, abstraction, synthetic facts and expected graph. Keep proprietary variants in a private store with authorized evidence. |

Run the tests in the [developer guide](docs/DEVELOPER-GUIDE.md). Review the staged files for private data and include license changes in the dependency notes. Distribute the reviewed Git source. Keep personal diagrams, runtime downloads and editor builds local.
