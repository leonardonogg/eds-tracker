ALTER TABLE accounts
	ALTER COLUMN institution DROP NOT NULL;

DROP INDEX uq_accounts_institution_name_type_lower;

CREATE UNIQUE INDEX uq_accounts_institution_name_type_lower
	ON accounts (LOWER(COALESCE(institution, '')), LOWER(name), type);
