CREATE TABLE IF NOT EXISTS spares (
    spare_code text PRIMARY KEY,
    spare_name text NOT NULL,
    spare_description text NOT NULL,
    spare_type text NOT NULL,
    spare_status text NOT NULL,
    price text NOT NULL,
    quantity integer NOT NULL,
    updated_at text NOT NULL
);
