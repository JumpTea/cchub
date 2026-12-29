-- This isolated fixture exercises recovery of a qualifying observation.
-- No permission override or fabricated unlock flag is used in the Worker.
UPDATE star_snapshots SET stars=99999 WHERE repo='ccch1mneyyy/dsh-Go' AND stars=84205;
INSERT INTO star_snapshots(repo, stars, recorded_at) VALUES
  ('ccch1mneyyy/dsh-Go', 97200, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-23 hours')),
  ('ccch1mneyyy/dsh-Go', 97790, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 hours')),
  ('ccch1mneyyy/dsh-Go', 97700, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-16 hours')),
  ('ccch1mneyyy/dsh-Go', 98433, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-11 hours')),
  ('ccch1mneyyy/dsh-Go', 98705, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-9 hours')),
  ('ccch1mneyyy/dsh-Go', 99602, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 hours')),
  ('ccch1mneyyy/dsh-Go', 99778, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 hours')),
  ('ccch1mneyyy/dsh-Go', 100000, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 minutes'));
