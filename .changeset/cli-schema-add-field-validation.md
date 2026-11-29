---
"emdash": minor
---

Adds `--validation` and `--validation-file` to `emdash schema add-field` so repeater sub-fields, item limits, selection options, reference targets, and MIME allowlists can be configured from the command line, and updates `--type` help text to list all supported field types including `repeater`.

Pass a JSON object matching the REST schema `validation` property either inline or from a file:

```sh
npx emdash schema add-field posts tldr_bullets --type repeater --label "TLDR" \
  --validation '{"subFields":[{"slug":"text","label":"Bullet","type":"text","required":false}]}'
npx emdash schema add-field posts links --type repeater --validation-file ./links-validation.json
```

When the server rejects a validation payload, `emdash schema add-field` includes the failing issue paths in its error output.
