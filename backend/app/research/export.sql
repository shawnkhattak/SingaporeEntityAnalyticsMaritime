-- Run with psql -X -qAt. Keep source observations private.
SELECT row_to_json(r)
FROM (
  SELECT id, source, observation_type, source_record_id, observed_at,
         fetched_at, payload_hash, raw_payload
  FROM source_observations
  WHERE (source, observation_type) IN
        (('OCEANS-X', 'vessel_position'), ('OpenSanctions', 'sanctions_record'))
  ORDER BY id
) AS r;
