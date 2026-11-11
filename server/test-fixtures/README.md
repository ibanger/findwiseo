# Test-only fixtures

Every row in these files is **fabricated test data**. It exists only to exercise the importer against a local `*_test` database.

- Slugs start with `test-only-`, and retailer domains use the reserved `.invalid` top-level domain, so they cannot resolve to real sites.
- The importer refuses these rows in production (`NODE_ENV=production`) in all cases.
- Elsewhere, they are accepted only when `FINDWISEO_ALLOW_TEST_FIXTURES=1` **and** `DB_NAME` ends in `_test`.
- The integration suite removes every `test-only-` row it creates.

Never copy these rows into a real catalogue file.
