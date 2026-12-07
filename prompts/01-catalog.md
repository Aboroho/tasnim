# Implementation prompt 01 — Product catalog and variant management

Before changes, read `AGENTS.md`, `IMPLEMENTATION_STATUS.md`, `HANDOFF.md`, `README.md`, `docs/business/business-rules.md`, `docs/decisions/OPEN-DECISIONS.md`, `docs/decisions/BUSINESS-POLICY-REVIEW.md`, `docs/modules/catalog.md`, `docs/database/schema.md`, the catalog API/UI and this prompt. Verify current implementation before reuse.

## Dependencies and policy

- Depends on existing identity/permissions/shared catalog. Coordinate with `prompts/02-inventory.md`; variants are operational stock units, never the parent product.
- Preserve unique stable SKUs and historical references. A base SKU cannot silently change after variants exist. Archive referenced products/variants; never delete their business history.
- Support base title/unique slug/base SKU/category/optional brand/description/prices/images/gallery/status/tags/metadata/SEO only as documented and relevant. Variant regular and discount values inherit product defaults until explicitly overridden; updating parent price must not overwrite a manually customized variant value.
- Do not invent tax, pricing, retention, roles or stock policies. No account mappings belong in catalog.

## Work

Implement create/list/detail/edit/activate/deactivate/archive; configurable attributes and values; explicit combination selection; duplicate combination prevention; auto SKU preview and manual editable SKU validation; variant images with product image fallback; barcode/weight where supported; inventory-tracking flag if approved by schema/domain; audit. Search/filter/sort/page server-side. Parent product row expands in-place to variant children. Responsive mobile cards and accessible complex form (full page/drawer) required.

## Tests

Create/update/status/archive, unique slug/SKU, combination dedupe/partial selection, SKU normalization and manual edits, inherited-vs-overridden base price update, image/gallery persistence, history guard, permission enforcement and API pagination. UI tests for create/edit/expand if an existing framework is present.

## Completion

No unapproved metadata. Update module/API/schema docs, changelog, status/handoff and tests. Note whether MySQL migration/browser validation ran. Next dependency: `prompts/02-inventory.md`.
