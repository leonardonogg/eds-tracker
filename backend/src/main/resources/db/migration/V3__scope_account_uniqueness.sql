DROP INDEX uq_accounts_name_lower;

CREATE UNIQUE INDEX uq_accounts_institution_name_type_lower
	ON accounts (LOWER(institution), LOWER(name), type);
