# Bundled drawing kit

Anatomy: https://github.com/wheresryan22/anatomy.

Source copied from the locally supplied Anatomy checkout, revision `1482e8469b0a9e0d8cc18ea2740a01423d29ae80`. MIT license is preserved at `anatomy/LICENSE`.

Included: kit, reference documentation, original skill guide, the script inlining helper, and the dial-indicator build example. Excluded: generated figures, other examples, test suites, standalone browser/print helpers and community publishing script. Lumek's `GUIDE.md` is the integration entrypoint; the upstream guide references optional material not shipped here.

The bundle is local and versioned with Lumek: setup does not fetch code, run generated programs, or install browser dependencies. Local adaptations: full-viewport page backgrounds in the TypeScript and ESM page builders; the starter uses readable labels, explicit keyboard hints, illustrative units and stable manual selection. These changes are covered by Lumek's visualization tests.

Update it deliberately from a reviewed upstream revision and retain the license.
