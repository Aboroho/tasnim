# Catalog and variants

## Scope

The catalog is business-wide. Product is the parent; variants are the SKU, order, purchase and stock units. Store balances are not stored on products.

## Product contract

Product identity: title, unique editable slug, base SKU, category, optional brand, description, regular price, discount price, status, primary/gallery images, tags/metadata/SEO where approved, created/updated actor/time. Base SKU becomes immutable once variants/references exist; archiving replaces destructive delete.

## Variant contract

Each variant has globally unique editable SKU, selected attribute values, regular price and discount price inherited from product defaults unless an override is explicit, variant image with product fallback, optional barcode/weight, active/inactive/archive state and inventory tracking setting only if approved. Changing attribute display labels cannot silently rewrite a SKU. Parent base-price edit updates inherited defaults only; customized override is preserved.

## Combination workflow

User selects attributes/values and explicitly chooses combinations to generate. Preview normalized SKUs and conflicts; prevent duplicate combination tuples; allow adding missing/removing unwanted generated combinations before save. Existing order/purchase/movement references block hard delete; use inactive/archive and preserve snapshots.

## List/detail UI

Search title/base SKU/variant SKU; filter category, brand, status; server page and sort. Parent rows expand inline into connected variant children (never a variant-only top-level product table). Variant child lists attributes, SKU, inherited/override price and discount, image/fallback, status and focused actions. Complex editing is full page/drawer; responsive mobile cards, keyboard disclosures, loading/error/empty state.

## Current implementation / gap

Existing schema supports basic title/base SKU/category/brand/prices/images/attribute links/status/barcode and JSON metadata. Existing API creates products, generates variants, previews SKUs, edits/archives and protects referenced rows; recent UI adds expandable parents. Schema currently lacks first-class slug, tags, SEO and weight; variant lacks separate discount price, weight and tracking config. Assess which fields are actually required and design additive nullable/default-safe migration; metadata JSON is not equivalent to typed queryable fields. See policy review for code verification and tests.
