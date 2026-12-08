CREATE TABLE "kayttajan_esitiedot" (
	"aimo_user_id" uuid PRIMARY KEY NOT NULL,
	"esitiedot" jsonb,
	"tutkinto_id" integer,
	"skeema_versio" integer DEFAULT 1 NOT NULL,
	"paivitetty_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "kayttajan_esitiedot" ADD CONSTRAINT "kayttajan_esitiedot_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE cascade ON UPDATE no action;