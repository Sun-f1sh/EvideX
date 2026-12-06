# EvideX verification engine — evidence audit (Phase 1)

Date: 2026-12-05

Scope: the verification engine, alert matching, ingestion normalisation, stored findings, history
and report rendering. No UI redesign, authentication change or unrelated feature was made.

## 1. Architecture found

Submission path:

```
POST /api/verify
  → requirePermission("verification.create"), rate limit, Zod verificationSchema
  → executeVerification()                      lib/verification/service.ts
      → loadEngineMedicines()                  active medicines + active batches
      → loadEngineAlerts()                     all regulatory_alerts
      → verifyMedicine()                       lib/verification/engine.ts
          → scoreCandidate() / qualifies()     weighted fuzzy ranking
          → alertApplies()                     name/ID/batch relevance
          → classification + summary
      → INSERT verification_requests / verification_findings / verification_sources
      → INSERT reports, audit log
```

`GET /api/history/:id` and the report pages called `verificationDetail()`, which re-queried every
active alert for `matched_medicine_id` when rendering, rather than using the alerts actually applied
at verification time.

## 2. Weaknesses found

1. **A weighted sum decided the classification.** Name carried 0.34 weight and only needed a loose
   similarity (0.55); an exact batch added a +0.12 bonus. A high name similarity could therefore
   qualify a candidate whose batch or manufacturer contradicted it, and the outcome could still be
   `no_alert_found`.
2. **Alert relevance used a token score.** `alertApplies()` accepted `nameSimilarity >= 0.82`
   against a whole FDA product description. A single shared word was enough. The legacy database
   contains a concrete false positive: Zincovit matched an FDA recall for *Karina Daily Moisturizer
   … Zinc Oxide* because the token “Zinc” scored highly.
3. **Simulated alerts changed classifications.** Any non-official alert was counted as
   `unofficialAlerts` and forced `potential_concern`. Simulated records were treated as evidence.
4. **No traceability gate.** An `official_source` row missing an identifier, URL or publication date
   still counted as official. Four simulated alerts have no source URL; nothing distinguished them
   structurally at classification time.
5. **Batch matching was fuzzy and cross-product.** An exact batch alone could qualify a candidate
   without a product/manufacturer check, and a batch score of 0.9 was enough for an alert.
6. **A missing batch produced a clean-looking outcome.** With an exact medicine name, a batch not
   present in reference data still produced `no_alert_found`, implying more than the evidence
   supported.
7. **Numeric confidence was uncalibrated.** `confidence` combined source weight, match score and
   completeness into 0–100. It was displayed as “Evidence confidence”, inviting a reading as the
   probability of authenticity.
8. **Alert linkage was reconstructed on read.** History/report pages displayed active alerts linked
   to the matched medicine, not the alerts applied when the check ran.
9. **Source categories were conflated.** FDA label records were stored as `record_type = official`
   in the same table used for reference matching; all 400 enforcement rows were `alert_type =
   recall`; no distinction existed between product, batch and manufacturer scope.
10. **Ingestion could persist an openFDA API key** in `source_url` because stored URLs were built
    with the same helper used for requests.

## 3. Changes

### Evidence boundaries (`lib/verification/evidence.ts`, new)

- `alertTraceability()` requires: `official_source`, a named non-simulated authority, an external
  identifier, a publication date, a valid HTTPS source URL, an official/enforcement data source, and
  records whether the retrieval date was captured. Anything else is reported as untraceable and is
  never applied.
- `productRelation()` compares the product phrase, not a bag of tokens. It uses normalised exact
  equality, the leading product phrase, or whole-word phrase containment; a shared generic token is
  not a match.
- `assessAlertRelevance()` handles product, batch, manufacturer and unknown scope separately, uses
  exact batch equality, and rejects an alert whose named firm or strength/form contradicts an
  explicitly submitted value.
- `isDemonstrationAlert()` / `isAlertScope` helpers keep simulated data and scope explicit.

### Engine (`lib/verification/engine.ts`)

- Removed the weighted composite from classification and removed `confidence`/`matchScore` from the
  result. Candidate selection is phrase/exact/whole-name based; a shared token no longer qualifies.
- Batch agreement must be exact after normalisation. A one-character difference is a partial
  (discrepancy) finding, never a match. `matchedBatchId` is stored only for an exact match.
- Manufacturer matching uses legal-suffix-normalised company keys; composition uses ingredient sets;
  strength uses numeric dose tokens; dosage form uses form families.
- Classification is rule-ordered: insufficient input → traceable official alert → ambiguity → no
  reference → demonstration/user reference → identity conflict → exact/near/missing batch → reference
  matched.
- Results now carry `evidenceLevel` (`official`, `strong`, `partial`, `demonstration`, `none`,
  `insufficient`), `missingInformation`, `uncertainty`, `nextSteps`, `alertReviews` (alerts reviewed
  but not applied, with reasons), `demonstrationAlerts` and search coverage.
- Absence statements are explicit: no alert is “not proof of safety”; no reference is “not evidence
  of counterfeiting”; a reference match is “not proof of authenticity”.

### Persistence (`lib/verification/service.ts`, `db/schema.sql`, `lib/db.ts`)

Additive migration only. New columns: `data_sources.evidence_category`,
`regulatory_alerts.scope`, `regulatory_alerts.retrieved_at`,
`verification_requests.evidence_level`, `.engine_version`, `.result_json`.

Existing rows are preserved. Existing verification rows are marked `legacy-evidence-v1`; their
classifications are not rewritten and their alert linkage is not reconstructed. New results write
`confidence = 0` and `match_score = 0` and store the full structured result in `result_json`.

`verificationDetail()` now returns only alerts stored with the result. It no longer re-queries active
alerts by medicine ID, which previously presented alerts that were not applied.

### Ingestion (`lib/sources.ts`, `lib/seed-data.ts`)

- Separate `evidence_category` values for enforcement, label, terminology, simulated and none.
- FDA records store `scope` (`batch` only from an explicit lot/batch statement, otherwise `unknown`),
  `retrieved_at`, and an alert type derived from the record (recall only when a recall number is
  present; otherwise regulatory notice).
- Stored source URLs are built without the API key.
- Admin-entered alerts derive scope from batch/manufacturer type; official-source rows remain
  immutable in the admin API.
- Simulated seed alerts are scoped and carry retrieval timestamps.

### Presentation

The numeric confidence and match score are gone from the result banner, history, reports, database
detail, PDF, CSV and analytics export. They are replaced by the categorical evidence level. The
result view adds “alerts reviewed but not applied”, simulated-alert separation, missing information,
uncertainty, next steps and searched-source coverage. Methodology, home copy and the seeded preview
were updated so no surface presents a database match as proof of authenticity.

## 4. Old versus new classification behaviour

| Case | Old behaviour | New behaviour |
| --- | --- | --- |
| Exact medicine + exact batch | `no_alert_found`, 0–100 confidence | `no_alert_found`, `strong`, exact batch id stored |
| Exact medicine + different batch | often `no_alert_found` | `unverified_reference` (“batch not found”), no batch id |
| Near-match batch | could be exact/no alert | `potential_concern`, batch `partial`, never a match |
| Manufacturer mismatch | `potential_concern` but score could mask it | `potential_concern`, explicit conflict explanation |
| Similar name, different composition/strength/form | score-dependent | `potential_concern` with the conflicting field |
| Unknown medicine | `unverified_reference` | `unverified_reference`, `none`, not counterfeit |
| Known medicine, no batch | `no_alert_found` | `no_alert_found`, `partial`, batch not checked |
| Expired date | `potential_concern` | `potential_concern`; wording says not a regulatory recall |
| Official product-wide alert | applied on token match | applied only with traceability + exact/established product identity |
| Official batch alert | applied with 0.9 fuzzy batch | applied only on exact batch match; mismatch is reviewed and not applied |
| Official alert, different firm | applied | not applied; reason `Different manufacturer` |
| Simulated reference | `unverified_reference` | `unverified_reference`, `demonstration` |
| Simulated alert | forced `potential_concern` | excluded from classification; shown as demonstration |
| Untraceable “official” row | `official_alert` | not applied; reason `Untraceable source`; uncertainty recorded |
| Multiple reference products with same name | one chosen by score | `insufficient_information` until batch/manufacturer resolves |
| Drug-label record | reference; never an alert | unchanged, now explicitly categorised `label` |

## 5. Database migration

`lib/db.ts` runs idempotent `ALTER TABLE … ADD COLUMN` statements after the schema. Verified applied
to `data/evidex.db` on restart:

- `data_sources.evidence_category`: 1 enforcement, 1 label, 1 terminology, 1 simulated, 3 none.
- `regulatory_alerts.scope` / `retrieved_at`: 330 archived + 70 active FDA rows are
  `scope = unknown` (the source exposes no structured batch field); 4 simulated rows are batch (3) or
  manufacturer (1).
- `verification_requests.evidence_level` / `engine_version` / `result_json`: 9 pre-existing rows are
  `legacy-evidence-v1` / `legacy`; no classification was changed.

No record was deleted by the migration.

## 6. Source-quality audit

Read-only checks against `data/evidex.db` (170 medicines, 25 batches, 404 alerts, 9 legacy
verifications):

- **Separation:** 146 FDA label records (`evidence_category = label`), 24 simulated, 0 label records
  used as alerts, 400 FDA enforcement alerts, 4 simulated alerts. NLM RxNorm is terminology only and
  holds no ingested records.
- **Identifiers:** 0 duplicate medicine `source_ref`; 0 duplicate alert `external_ref`; 0 missing alert
  identifiers, publication dates, retrieval dates or HTTPS URLs; 0 invalid URLs; 0 stored API keys.
- **Batches:** 0 of 400 FDA alerts carry a structured batch number. Their scope is correctly recorded
  as `unknown`. Only simulated alerts are batch-scoped (3) or manufacturer-scoped (1).
- **Linkage:** 400 of 400 FDA alerts have `medicine_id = NULL`. Relevance is name-based. This is a
  coverage/quality weakness, not a reason to fabricate links.
- **Status:** 330 FDA alerts are archived because the FDA status is “Terminated”; 70 are active. Ten
  active records predate 2020 and deserve periodic review.
- **Manufacturer field:** 87 manufacturer values contain a pharmacy/dba name; FDA supplies the
  recalling firm, not necessarily the label manufacturer. Alert matching therefore uses the firm only
  to detect an explicit contradiction.
- **Ambiguous reference names:** `dove` (9 records, one manufacturer), `naproxen` (3 manufacturers),
  `acetaminophen` (2), `prednisone` (2), `dragon pain relieving balm` (2). These are distinct SPL
  label records, not duplicate source IDs, but a name-only query is ambiguous. The engine now returns
  `insufficient_information` unless a batch/manufacturer resolves identity.
- **Missing data:** 1 label record (`Iclevia`) has no composition; all label records have source
  reference, URL, retrieval date and manufacturer.
- **Legacy verification:** 9 rows. One (`EVX-CAEF909F`) is an `official_alert` produced by the old
  engine from a **simulated** Zincovit manufacturer notice plus an unrelated FDA cosmetic recall for a
  product containing Zinc Oxide. It is retained, marked legacy and flagged here for review; it is not
  silently reclassified.
- **Integrity:** `PRAGMA integrity_check` = ok; `PRAGMA foreign_key_check` = empty.

These sources remain U.S.-centric (FDA enforcement and label) and cannot establish Indian regulatory
coverage. CDSCO, NPPA and WHO have no documented machine-readable API in this build and remain
disabled rather than simulated.

## 7. Automated tests

`npx vitest run` → 5 files, 55 tests passed.

- `tests/engine.test.ts` (23): all fifteen requested scenarios plus regression guards for simulated
  alerts, simulated references, batch identity, similar-name alerts, long product descriptions,
  drug-label records, missing-alert language, unknown versus missing batch, manufacturer mismatch and
  ambiguous evidence.
- `tests/verification-service.test.ts` (4, new): runs `executeVerification` against a temporary SQLite
  database and reads back `verification_requests`, `verification_findings` and `verification_sources`.
  Asserts stored `evidence_level`, `engine_version`, `confidence = 0`, official alert storage,
  simulated-alert exclusion, batch mismatch and source linkage.
- Existing permission, CSV and validation suites (28) continue to pass.

The service integration test exercises the same function the API route calls; it does not perform an
HTTP request with an authenticated session. The HTTP flow was exercised separately (below).

## 8. TypeScript and production build

- `npx tsc --noEmit`: passed.
- `npm run build`: passed (BUILD_EXIT=0), all routes compiled.
- Live HTTP checks after a clean restart on the latest source: admin login; seven `POST /api/verify`
  scenarios (table below); PDF (`application/pdf`, 9 pages, 13,327 bytes) and CSV with
  `Evidence level`; history/report pages returned 200.

| Live scenario | Stored result | Outcome |
| --- | --- | --- |
| Zincovit, `ZVT26190`, Apex | #25 | `unverified_reference`, `demonstration`, 0 applied alerts, 1 simulated alert excluded |
| Chericof, `L60645`, Sun Pharma | #26 | `unverified_reference`, `demonstration`, 0 applied alerts, 1 simulated alert excluded |
| Unknown medicine, `ZZ00000` | #27 | `unverified_reference`, `none`, no reference, no alert |
| Exact FDA product name | #28 | `official_alert`, `official`, one traceable alert `D-0449-2024` |
| Similar but unrelated FDA name (“Weiner Boner”) | #29 | `unverified_reference`, `none`, alert reviewed but not applied (`Scope not stated`) |
| Wrong batch `L60646` for Chericof | #30 | `unverified_reference`, `demonstration`; batch finding `partial`, `matchedBatchId = null` |
| Manufacturer mismatch against exact FDA product | #31 | `unverified_reference`, `none`; alert reviewed but not applied (`Different manufacturer`) |

Legacy record `EVX-CAEF909F` (#9) returns `evidenceLevel = legacy`, `engineVersion =
legacy-evidence-v1`, `isLegacy = true`, no reconstructed alerts, and is labelled as a legacy record in
the UI. Its stored classification is unchanged.

## 9. Remaining limitations

- FDA enforcement rows cannot be batch-scoped unless the source text contains an explicit lot/batch
  statement. Existing 400 rows are `unknown` scope and therefore apply only to an established exact
  product identity.
- No automated CDSCO/NPPA/WHO ingestion exists; no Indian coverage is claimed.
- Candidate identity is deterministic text matching. It cannot resolve a completely misspelled brand
  with no batch/manufacturer, and it intentionally returns insufficient rather than guessing.
- The 9 legacy verification rows keep their old classifications and do not carry new uncertainty,
  alert-review or next-step data. One legacy `official_alert` is known to be a false positive and is
  listed above for review.
- The service integration test does not replace the HTTP/auth layer; HTTP was checked manually.
- No migration was run against a separate staging database; the additive migration was applied to the
  development database after a backup-capable WAL checkpoint.
- Alert reviews are capped for presentation; `result_json` stores the full set generated for the
  submission.
- The development database now holds 32 verification rows: the 9 untouched legacy rows plus 23
  audit-run `evidence-v2` rows. Rows 10–20 were captured while the candidate gate was still being
  corrected; in particular #16, #17, #19 and #20 retain a spurious `matchedName` (`DNA Pancreas
  Formula` / `Equate Honey Lemon Cough Drops`) even though their applied FDA alert was a genuine
  exact product match. Per instruction, no database record was deleted or reset. These test rows
  should be annotated or removed by the owner before this database is promoted beyond development.
