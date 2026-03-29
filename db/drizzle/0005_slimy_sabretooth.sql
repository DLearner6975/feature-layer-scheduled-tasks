CREATE TABLE "work" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"age" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "foo_bar" ADD COLUMN "email" text NOT NULL;