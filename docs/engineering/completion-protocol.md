# Engineering completion protocol
Owner direction: 25 November 2026. Applies to Identity; reusable by other products after approval.

## Inventory and analysis
1. Pin the full Git commit SHA. Enumerate tracked paths with `git ls-tree -r -z --full-tree HEAD`; include modes, object IDs and submodule pointers. Record excluded binary/generated/vendor files and reasons, never silently omit them.
2. Partition the inventory into bounded module/file chunks; split oversized files by line ranges with overlap. Each chunk records exact revision, paths, ranges, findings, symbols, dependencies and uncertainty. Persist checkpoints and resume unprocessed chunks. Track coverage by unique paths and ranges, not by model responses.
3. Reduce chunk evidence to module, subsystem and product assessments. Preserve traceable evidence IDs and contradictory findings; resolve cross-module callers, API contracts, schema and tests before concluding. A summary is not a substitute for underlying evidence.
4. At new revisions compare Git trees; invalidate changed evidence and affected reverse dependencies, including shared config, migrations and lockfiles. Preserve unaffected verified records; if impact is unknown, mark it unknown.
5. Search existing implementations, aliases, provider delegation, tests and prior PRs before declaring a gap. Only declare missing when the scoped inventory and relevant dependencies have been inspected and no implementation is located. Uninspected is never missing.

## Persistent feature ledger
For each approved requirement record stable ID, acceptance criteria, source paths/symbols, inspected revision, test commands and results, evidence links, dependencies, implementation status and independent qualification status. Implementation states: uninspected, partial, implemented, missing (evidence required), not applicable (reason). Qualification states: not run, failed, offline passed, live pending, live passed. Track date and revision for every result; do not equate merged PRs with independently verified test outcomes. Never store secrets or customer data.

## Change and completion gate
Before changing functional code, cite the requirement and concrete defect (reproduction, failed acceptance test, substantiated vulnerability, impacted dependency or approved scope change). If evidence is absent, investigate rather than rewrite. Reopen only the affected requirement and record why. Reuse proven existing implementations and retain the reference-first rules in AGENTS.md. Require relevant regression tests and existing offline CI; never label an unexecuted test passed. Do not bypass security controls.
Record engineering completion when applicable source requirements have implementation evidence and required engineering checks pass at the reviewed revision. External provider and customer-flow tests are a separate stage, explicitly pending until authorized. No paid services, deployments or live provider calls under this protocol.

## Checkpoint interpretation
Use the committed register and current status, not historical PR counts, to decide what work remains. An uninspected requirement is a review task, not evidence of a missing implementation or a reason to rewrite code.

## Issue #124 workflow

The [current requirement register](current-requirements.json) is authoritative
for IDs and backward mappings. Add new stable IDs with acceptance criteria and
an empty historical mapping. Preserve the original IDs in a consolidation's
mapping and explain the equivalence. The original Markdown inventory and the
135-item validator remain historical. The register imports checklist statuses
and historical paths as leads. The seven old holds return to investigation.
Optional capabilities default disabled.

Use Python 3 and Git from a complete clone of Identity:

```sh
python3 scripts/engineering-evidence.py validate
python3 scripts/engineering-evidence.py status
python3 scripts/engineering-evidence.py queue
python3 scripts/engineering-evidence.py search 'identity_record_owner_recovery_proof|proof_receipts' backend supabase
python3 scripts/engineering-evidence.py refresh <reviewed-commit>
```

The tracked [checkpoint](engineering-checkpoint.json) records the pinned
tree and active or invalidated reviews. Refresh from a committed revision.
The index includes file modes, blob IDs, directory trees, and gitlinks.
It records binary and symlink exclusions and surfaces submodule pointers
for separate inspection. Search runs against the pinned commit and emits
exact paths and line numbers. Read the adjoining chunks when a declaration or
call site crosses a chunk boundary. The index counts line ranges, not reviews.

Add a review under its requirement ID. Use the full reviewed commit, reviewer,
review date, implementation state, rationale, and repository-relative scope
globs. Record all transitive dependencies and callers in the scope. The tool
also conservatively invalidates reviews for shared lockfiles, selected
configuration, workflows, migrations, and vendored code. The six known
package manifests and locks under `backend/`, `web/` and `flutter/` are
independent inputs in the pinned validation workflow. Their changes reopen
reviews that cite or depend on that component, plus reviews with unclassified
or ambiguous scope. Declare cross-component paths even when they enter through
an adapter or a test. Unknown or nested lockfiles and aggregate helpers still
reopen conservatively. Add each inspected
range as `[path, firstLine, lastLine]` from the index. Cite exact paths,
ranges, and named symbols in `source`, `dependencies`, `integration`, and
`tests`. Record any `contradictions` and their resolutions. Re-run validation
before committing. Inspect the invalidation list after refresh and resume from
remaining uninspected rows. Keep unchanged reviews at their original revision.

A partial review needs a concrete source gap. Confirmed absence requires a
completed scoped search, aliases, provider and prior PR searches, and a
reason for each exclusion. Provider delegation needs a source and a concrete
integration or configuration citation. A review may record multiple
qualification results with command, exit code, revision, date, and evidence.
Keep targeted development results separate from offline and external
qualification. The validator checks the structure, coverage, and Git
provenance. Reviewers establish whether the cited evidence actually proves
the requirement and whether the declared dependency scope is complete.

Use the machine-readable status output for the engineering backlog,
uninspected queue, and qualification pipeline. For current qualification use
`current_qualification`: if tracked paths affected a review, it reports
`refresh required` and the changed paths, rather than passing through old
test results as current. The separate `qualification` field preserves
historical evidence for audit and existing readers. Refresh required means
evidence is stale, not that a test failed. Record targeted checks in
execution order. The engineering gate reports unresolved implementation
states and missing or failing targeted checks independently of TestLab.
A passing rerun clears a targeted failure for the same command or stable
check ID. The status includes both the checkpoint revision and current Git
HEAD. If committed changes intersect a review's scope, it reports the exact
changed paths and keeps that requirement open until refresh. Unrelated
changes leave its evidence intact. This look-ahead does not edit or erase
reviews. Reconcile from the existing evidence before rewriting anything.
Actual TestLab and outside qualification remain separate from this source gate. The queue resolves historical paths against the pinned tree and
keeps unresolved references visible. Historical paths remain search leads. A product can reuse the
index and review model with its own historical mapping. TestLab consumes
qualification separately from source closure. Audit follows TestLab.

### Independent package input evidence

Examined GitHub's MIT-licensed `actions/setup-node` at
`49933ea5288caeca8642d1e84afbd3f7d6820020`, `src/cache-restore.ts`
(SHA-256 `e1e993651bbc7b4153e451b35eb6fbcfeba7c005ed7426cb2c83bcadaeebf389`)
and LICENSE (SHA-256
`7d070f6b64d9bcc530fe99cc21eaaa4b3c364e0b2d367d7735671fa202a03b32`).
The commercially operated GitHub Actions dependency-cache implementation
supports an explicit package dependency path, rather than conflating independent
package locks. No upstream code was copied. Identity's actual validation has
separate backend, web, SDK and Flutter jobs. In the reviewed source, the named
disposable database/auth scripts do not install or read Flutter packages.
The aggregate local and TestLab web scripts do, and remain conservatively
classified. The same rule runs in status, refresh and historical validation.

### Refresh work is not build work

The status output retains `implementation` as the pinned historical view
for existing consumers. Use `current_implementation` for a revision-aware
classification at the reported HEAD. A review whose dependencies changed
appears under `refresh required`, with exact changed paths in
`reviews_needing_refresh` and the `queue` command. Stale partial or
confirmed-missing findings do not enter the current `engineering_backlog`.
The completion gate still blocks on every impacted review until it is
properly refreshed; this is not a way to discard or waive evidence.
Qualification records remain tied to their recorded revision.

This separation uses the reviewed GitHub setup-node commit
`49933ea5288caeca8642d1e84afbd3f7d6820020` (MIT), exact
`src/cache-restore.ts` blob `af12ad83c205c6a94ec01c302e2e4e7b4fd08280`
as a precedent for distinguishing a valid input-keyed result from
retained historical data. No upstream source was copied. Identity only
changes the queue and reporting; no invalidation or gate rules are relaxed.

For a small review, `python3 scripts/engineering-evidence.py queue ID-070`
returns just that requirement when it needs inspection. It does not
refresh the checkpoint. `python3 scripts/engineering-evidence.py --at HEAD search
'identity_owner_replacement_status' supabase/migrations` searches the resolved
HEAD commit, with its full SHA in the grep output. If `--at` is omitted,
search stays pinned to the existing evidence checkpoint. Use the scoped
queue and exact search together before deciding a stale finding is missing.
Neither command changes implementation status, historical evidence, or the
engineering completion gate.

The queue also reports the working closeout row committed at the selected
revision. For example, run
`python3 scripts/engineering-evidence.py queue ID-048 --at HEAD` to see
the exact checklist revision, row location and current lead beside the
historical review and affected paths. A specific ID can be looked up
even when its review is current. No uncommitted checklist text is used,
and the row is not interpreted as an automated qualification result.

### Commit a focused review without rewriting the historical index

The historical checkpoint is nearly 10 MB. Advancing one verified
requirement should not require rewriting it or invalidating/re-labelling
unrelated reviews. Put a single complete review record at
`docs/engineering/focused-reviews/<requirement-ID>.json`. The filename
must be a registered ID. Use the existing review fields described above,
including exact Git SHA, scope, inspected chunks, citations, review status
and independently attributable qualification. This is an alternative
storage location, not a lower standard or an instructions file.

`validate`, `status` and `queue` read these records from the selected
committed Git tree, not the worktree. Each record must pin an ancestor of
that tree and cannot predate a prior reviewed revision. It passes the
same structural and exact Git source validation as a legacy review.
The gate still reopens it on any affected path. Wrong IDs, symbolic
links, invalid citations, a non-ancestor revision and unsupported
qualification claims stop validation. The legacy review and historical
qualification remain unchanged; `current_implementation`,
`current_qualification` and the queue use the applicable focused evidence.
`focused_review_revisions` and the queue identify exactly which records
are active. To try the exact record before publishing, commit it in a
local disposable branch and run the existing validation commands there.

The pinned MIT GitHub Actions setup-node reference
`49933ea5288caeca8642d1e84afbd3f7d6820020`, `src/cache-restore.ts`
blob `af12ad83c205c6a94ec01c302e2e4e7b4fd08280`, keys a cache from
declared input files. Identity similarly ties an increment to its reviewed
input revision instead of automatically reusing an older result. No code
was copied. Synthetic Git tests exercise committed vs working-tree
evidence, an unrelated change, scoped drift, invalid citations and
unrelated Git histories. This workflow does not mark any requirement
complete by itself.

Focused positive/delegated reviews now open only their exact cited and
inspected Git objects, batched by reviewed commit. Exact filenames are
passed to Git as literals; special characters do not broaden lookup.
A confirmed-missing claim still checks the whole relevant tree, including
uncited files. Global drift rules and evidence validation are unchanged.
In the existing 16-review fixture, two identical status runs took
2.83–2.91 seconds before and 1.64–1.76 seconds after; complete status
JSON including the gate was identical. This is a local observation, not a
performance guarantee. The same MIT setup-node revision and
`src/cache-restore.ts` above was reinspected for its declared input
selection; no source was copied.
