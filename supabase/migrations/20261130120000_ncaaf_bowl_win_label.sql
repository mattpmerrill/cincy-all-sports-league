-- College football bowl wins now count as wins, so the rule's label says so. Data only: the rule's
-- points and kind are unchanged, and no table changes.
-- The UPDATE targets the row by natural key and is idempotent, so it is safe to re-run on the live DB.

update public.scoring_rules r
set label = 'Regular-season or bowl win'
from public.sports sp
where r.sport_id = sp.id
  and sp.code = 'ncaaf'
  and r.code = 'win'
  and r.kind = 'per_win';
