CREATE TABLE participants (
  name_key TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL
);

CREATE TABLE contributions (
  sequence INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  name_key TEXT NOT NULL REFERENCES participants(name_key),
  type TEXT NOT NULL CHECK (type IN ('alcool', 'soft', 'bouffe sucrée', 'bouffe salée')),
  description TEXT NOT NULL,
  hundredths INTEGER NOT NULL CHECK (hundredths BETWEEN 1 AND 999900),
  unit TEXT NOT NULL,
  comments TEXT NOT NULL
);
