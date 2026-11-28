-- Keep the original column for reading balances from older saves.
ALTER TABLE accounts ADD COLUMN balance_decimal TEXT
  CHECK (balance_decimal IS NULL OR (
    balance_decimal <> ''
    AND balance_decimal NOT GLOB '*[^0-9]*'
    AND (balance_decimal = '0' OR substr(balance_decimal, 1, 1) <> '0')
  ));

UPDATE accounts
SET balance_decimal = CAST(balance AS TEXT)
WHERE typeof(balance) = 'integer';

ALTER TABLE admin_audit ADD COLUMN amount_decimal TEXT;
