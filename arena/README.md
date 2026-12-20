# Arena output

`answers.json` uses a local fallback schema, `dealdesk-local-v1`: `{schema, track:1, answers:[{id, kind, decision, terms{brand,fee,deliverable,due,usage,exclusivity}, flags, reason, draft, approved:false}]}`. `inputs.json` holds the matching `{id, subject, body}` inputs.

**Official compatibility: unverified.** No official Arena kit or schema was available to the build; if one is published, the exporter should be adapted and this output kept as `local-answers.json`.

Groups: DD01–DD08 are development cases (not independent). AD01–AD12 are an independent evaluation set from one Adaption generation job (24 exported, 4 excluded for format, first 12 valid used; labels by AI, frozen before predictions).
