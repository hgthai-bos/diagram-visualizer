# Versioning and compatibility

Use semantic versions separately for the application in `package.json`, visual standard in `design-tokens.json` and each published team template in `templateVersion`. The integer `version` denotes the input schema generation. Keep an archived copy of the exact release, lockfile and template to reproduce a result.

| Level | Change |
| --- | --- |
| Major | Removed type or tool, changed technical meaning, incompatible graph, connector interpretation or established role reassignment |
| Minor | Backward-compatible tool option, reviewed type, profile, layout family or additional template capability |
| Patch | Fix preserving technical facts, supported shape and documented meaning |

Reject unsupported standard versions explicitly. Migrate a copy of a graph and compare identities, relationships, evidence and native layout before adoption. Legacy v1 accepts explicit geometry and colors. Existing unscoped v2 keeps authored IDs and order. New scoped graphs normalize ordering. Review legacy role overrides before applying the shared standard. Stored scenes never auto-migrate. Profile changes are saved revisions and can preserve intentional exceptions.
