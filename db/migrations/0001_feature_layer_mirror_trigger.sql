-- Keep `feature_layer` identical to `feature_layer_write` (read mirror vs cron upserts).
-- Reconcile any drift, then mirror on every insert/update/delete to the write table.

INSERT INTO "feature_layer" (
	"objectid",
	"trl_name",
	"park_name",
	"trl_id",
	"seg_id",
	"feature_code",
	"feat_cmnt",
	"elev_ft",
	"city_jur",
	"zip_code",
	"sup_dist",
	"x_street",
	"parking",
	"photo",
	"lat",
	"lon",
	"fid",
	"point_x",
	"point_y",
	"object_id_2",
	"global_id",
	"creation_date",
	"creator",
	"edit_date",
	"editor",
	"status",
	"created_at",
	"updated_at"
)
SELECT
	"objectid",
	"trl_name",
	"park_name",
	"trl_id",
	"seg_id",
	"feature_code",
	"feat_cmnt",
	"elev_ft",
	"city_jur",
	"zip_code",
	"sup_dist",
	"x_street",
	"parking",
	"photo",
	"lat",
	"lon",
	"fid",
	"point_x",
	"point_y",
	"object_id_2",
	"global_id",
	"creation_date",
	"creator",
	"edit_date",
	"editor",
	"status",
	"created_at",
	"updated_at"
FROM "feature_layer_write"
ON CONFLICT ("fid") DO UPDATE SET
	"objectid" = EXCLUDED."objectid",
	"trl_name" = EXCLUDED."trl_name",
	"park_name" = EXCLUDED."park_name",
	"trl_id" = EXCLUDED."trl_id",
	"seg_id" = EXCLUDED."seg_id",
	"feature_code" = EXCLUDED."feature_code",
	"feat_cmnt" = EXCLUDED."feat_cmnt",
	"elev_ft" = EXCLUDED."elev_ft",
	"city_jur" = EXCLUDED."city_jur",
	"zip_code" = EXCLUDED."zip_code",
	"sup_dist" = EXCLUDED."sup_dist",
	"x_street" = EXCLUDED."x_street",
	"parking" = EXCLUDED."parking",
	"photo" = EXCLUDED."photo",
	"lat" = EXCLUDED."lat",
	"lon" = EXCLUDED."lon",
	"point_x" = EXCLUDED."point_x",
	"point_y" = EXCLUDED."point_y",
	"object_id_2" = EXCLUDED."object_id_2",
	"global_id" = EXCLUDED."global_id",
	"creation_date" = EXCLUDED."creation_date",
	"creator" = EXCLUDED."creator",
	"edit_date" = EXCLUDED."edit_date",
	"editor" = EXCLUDED."editor",
	"status" = EXCLUDED."status",
	"created_at" = EXCLUDED."created_at",
	"updated_at" = EXCLUDED."updated_at";
--> statement-breakpoint
DELETE FROM "feature_layer" AS fl
WHERE NOT EXISTS (
	SELECT 1 FROM "feature_layer_write" AS fw WHERE fw."fid" = fl."fid"
);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION mirror_feature_layer_from_write()
RETURNS TRIGGER AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		DELETE FROM "feature_layer" WHERE "fid" = OLD."fid";
		RETURN OLD;
	END IF;

	INSERT INTO "feature_layer" (
		"objectid",
		"trl_name",
		"park_name",
		"trl_id",
		"seg_id",
		"feature_code",
		"feat_cmnt",
		"elev_ft",
		"city_jur",
		"zip_code",
		"sup_dist",
		"x_street",
		"parking",
		"photo",
		"lat",
		"lon",
		"fid",
		"point_x",
		"point_y",
		"object_id_2",
		"global_id",
		"creation_date",
		"creator",
		"edit_date",
		"editor",
		"status",
		"created_at",
		"updated_at"
	) VALUES (
		NEW."objectid",
		NEW."trl_name",
		NEW."park_name",
		NEW."trl_id",
		NEW."seg_id",
		NEW."feature_code",
		NEW."feat_cmnt",
		NEW."elev_ft",
		NEW."city_jur",
		NEW."zip_code",
		NEW."sup_dist",
		NEW."x_street",
		NEW."parking",
		NEW."photo",
		NEW."lat",
		NEW."lon",
		NEW."fid",
		NEW."point_x",
		NEW."point_y",
		NEW."object_id_2",
		NEW."global_id",
		NEW."creation_date",
		NEW."creator",
		NEW."edit_date",
		NEW."editor",
		NEW."status",
		NEW."created_at",
		NEW."updated_at"
	)
	ON CONFLICT ("fid") DO UPDATE SET
		"objectid" = EXCLUDED."objectid",
		"trl_name" = EXCLUDED."trl_name",
		"park_name" = EXCLUDED."park_name",
		"trl_id" = EXCLUDED."trl_id",
		"seg_id" = EXCLUDED."seg_id",
		"feature_code" = EXCLUDED."feature_code",
		"feat_cmnt" = EXCLUDED."feat_cmnt",
		"elev_ft" = EXCLUDED."elev_ft",
		"city_jur" = EXCLUDED."city_jur",
		"zip_code" = EXCLUDED."zip_code",
		"sup_dist" = EXCLUDED."sup_dist",
		"x_street" = EXCLUDED."x_street",
		"parking" = EXCLUDED."parking",
		"photo" = EXCLUDED."photo",
		"lat" = EXCLUDED."lat",
		"lon" = EXCLUDED."lon",
		"point_x" = EXCLUDED."point_x",
		"point_y" = EXCLUDED."point_y",
		"object_id_2" = EXCLUDED."object_id_2",
		"global_id" = EXCLUDED."global_id",
		"creation_date" = EXCLUDED."creation_date",
		"creator" = EXCLUDED."creator",
		"edit_date" = EXCLUDED."edit_date",
		"editor" = EXCLUDED."editor",
		"status" = EXCLUDED."status",
		"created_at" = EXCLUDED."created_at",
		"updated_at" = EXCLUDED."updated_at";

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER trg_mirror_feature_layer_after_write
AFTER INSERT OR UPDATE OR DELETE ON "feature_layer_write"
FOR EACH ROW EXECUTE PROCEDURE mirror_feature_layer_from_write();
