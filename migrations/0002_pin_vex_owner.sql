-- Remove former self-service owner roles. Server authorization uses the configured vex account ID.
UPDATE accounts SET role = 'player' WHERE username_key <> 'vex';
UPDATE accounts SET role = 'owner' WHERE username_key = 'vex';
