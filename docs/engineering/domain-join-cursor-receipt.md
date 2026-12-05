# Confirm private domain review paging

Both reference clients verify that every private review page follows the
requested cursor and that each request advances in the database's
existing UUID order. The browser requires the expected read-only 200 and
neutral intake 202 acknowledgements. Intake and review do not grant
membership, send invitations or change any provider setting.
