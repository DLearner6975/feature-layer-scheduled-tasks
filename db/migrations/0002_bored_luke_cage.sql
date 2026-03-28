-- Write table: Esri sync upserts target `feature_layer_write`.
-- Read table: `feature_layer` is a mirror for app SELECTs, joins, and FKs.

ALTER TABLE "feature_layer" RENAME TO "feature_layer_write";
--> statement-breakpoint
CREATE TABLE "feature_layer" (
	LIKE "feature_layer_write" INCLUDING ALL
);
--> statement-breakpoint
INSERT INTO "feature_layer" SELECT * FROM "feature_layer_write";
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.mirror_feature_layer_write_to_read()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		DELETE FROM public.feature_layer WHERE fid = OLD.fid;
		RETURN OLD;
	END IF;
	DELETE FROM public.feature_layer WHERE fid = NEW.fid;
	INSERT INTO public.feature_layer
	SELECT * FROM public.feature_layer_write WHERE fid = NEW.fid;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS feature_layer_write_mirror_aiud ON public.feature_layer_write;
--> statement-breakpoint
CREATE TRIGGER feature_layer_write_mirror_aiud
	AFTER INSERT OR UPDATE OR DELETE ON public.feature_layer_write
	FOR EACH ROW
	EXECUTE PROCEDURE public.mirror_feature_layer_write_to_read();
