ALTER TABLE "meal_posts" ADD COLUMN "recipe" jsonb;--> statement-breakpoint
-- Posts made before this keep only the recipe's id: copy the recipe from the
-- author's household, keeping just the fields a recipe share carries.
UPDATE "meal_posts" AS post
SET "recipe" = jsonb_build_object(
  'id', meal->>'id',
  'name', meal->'name',
  'category', COALESCE(meal->'category', '"entree"'::jsonb),
  'description', COALESCE(meal->'description', '""'::jsonb),
  'ingredients', COALESCE(meal->'ingredients', '[]'::jsonb),
  'prepMinutes', COALESCE(meal->'prepMinutes', '0'::jsonb),
  'instructions', COALESCE(meal->'instructions', '[]'::jsonb)
)
FROM "household_members" AS member
JOIN "household_state" AS state ON state."household_id" = member."household_id"
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(state."data"->'meals') = 'array' THEN state."data"->'meals' ELSE '[]'::jsonb END
) AS meal
WHERE post."recipe" IS NULL
  AND post."recipe_id" IS NOT NULL
  AND member."user_id" = post."author_user_id"
  AND meal->>'id' = post."recipe_id"
  AND jsonb_typeof(meal->'name') = 'string'
  AND jsonb_typeof(meal->'ingredients') = 'array';
