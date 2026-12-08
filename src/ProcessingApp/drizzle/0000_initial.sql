CREATE TABLE "aimo_users" (
	"aimo_user_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entra_oid" text NOT NULL,
	"entra_upn" text,
	"ui_kieli" varchar(2),
	"kysely_kieli" varchar(2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aimo_users_entra_oid_unique" UNIQUE("entra_oid")
);
--> statement-breakpoint
CREATE TABLE "api_avaimet" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"etuliite" text NOT NULL,
	"hash" text NOT NULL,
	"kuvaus" text,
	"luonut_aimo_user_id" uuid,
	"luotu_at" timestamp with time zone DEFAULT now() NOT NULL,
	"viimeisin_kaytto_at" timestamp with time zone,
	"voimassa" boolean DEFAULT true NOT NULL,
	"kumottu_at" timestamp with time zone,
	CONSTRAINT "api_avaimet_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
CREATE TABLE "haastattelu_analytiikka" (
	"thread_id" text PRIMARY KEY NOT NULL,
	"tutkinto_id" integer NOT NULL,
	"profiili_id" bigint,
	"aloitusaika" timestamp with time zone DEFAULT now() NOT NULL,
	"viimeisin_aktiivisuus" timestamp with time zone DEFAULT now() NOT NULL,
	"tyokokemus_vuodet" numeric(5, 1),
	"kieli" varchar(2),
	"peruskoulu_vuosi" integer,
	"ammatillinen_vuosi" integer,
	"ammatillinen_kesken" boolean DEFAULT false NOT NULL,
	"lukio_vuosi" integer,
	"lukio_kesken" boolean DEFAULT false NOT NULL,
	"korkeakoulu_vuosi" integer,
	"korkeakoulu_kesken" boolean DEFAULT false NOT NULL,
	"ulkomaan_opinnot" boolean DEFAULT false NOT NULL,
	"tunnistettu_tyokokemuksella" boolean DEFAULT false NOT NULL,
	"tunnistettu_koulutuksella" boolean DEFAULT false NOT NULL,
	"tunnistettu_muulla" boolean DEFAULT false NOT NULL,
	"muu_osaaminen" boolean DEFAULT false NOT NULL,
	"osaamisala_koodi" varchar(8),
	"tutkinto_nimi" jsonb,
	"koulutuskoodi_arvo" text,
	"diaarinumero" text
);
--> statement-breakpoint
CREATE TABLE "istunnon_tila" (
	"omistaja_aimo_user_id" uuid PRIMARY KEY NOT NULL,
	"thread_id" text,
	"vaihe" varchar(16) NOT NULL,
	"kieli" varchar(2) NOT NULL,
	"tutkinto_id" integer,
	"profiili_id" bigint,
	"osaamisala_koodi" varchar(8),
	"tutkintonimike_koodi" varchar(16),
	"esitietolomake_sivu" varchar(32),
	"esitietolomake" jsonb,
	"suunnitelma" jsonb,
	"historia" jsonb,
	"tunnistetut_osaamiset" jsonb,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "istunnon_tila_thread_id_unique" UNIQUE("thread_id")
);
--> statement-breakpoint
CREATE TABLE "konfiguraatio_muutokset" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"muutosaika" timestamp with time zone DEFAULT now() NOT NULL,
	"tekija_aimo_user_id" uuid,
	"tekija_entra_upn_kopio" text,
	"kohdealue" text NOT NULL,
	"tunniste" text,
	"vanha_arvo" jsonb,
	"uusi_arvo" jsonb,
	"kuvaus" text,
	CONSTRAINT "konfiguraatio_muutokset_kohdealue_check" CHECK ("konfiguraatio_muutokset"."kohdealue" in ('tutkinnot', 'tutkinnon_osat', 'osaamisalat', 'asetukset', 'teema', 'saavutettavuusseloste', 'api_avaimet'))
);
--> statement-breakpoint
CREATE TABLE "llm_asetukset" (
	"id" smallint PRIMARY KEY NOT NULL,
	"endpoint" text NOT NULL,
	"api_key" text NOT NULL,
	"chat_model" varchar(128) NOT NULL,
	"chat_reasoning_effort" varchar(16),
	"think_model" varchar(128) NOT NULL,
	"think_reasoning_effort" varchar(16),
	"timeout_multiplier" numeric(3, 2) NOT NULL,
	"paivitetty_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paivittaja_aimo_user_id" uuid,
	CONSTRAINT "llm_asetukset_id_check" CHECK ("llm_asetukset"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "raportit" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"omistaja_aimo_user_id" uuid NOT NULL,
	"kohde_tutkinto_id" integer NOT NULL,
	"kohde_profiili_id" bigint,
	"kohde_osaamisala_koodi" varchar(8),
	"alkuperainen_kieli" varchar(2) NOT NULL,
	"raportti_data" jsonb NOT NULL,
	"pdf_fi" "bytea",
	"pdf_sv" "bytea",
	"pdf_en" "bytea",
	"valmistunut_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "raportit_omistaja_aimo_user_id_unique" UNIQUE("omistaja_aimo_user_id")
);
--> statement-breakpoint
CREATE TABLE "saavutettavuusseloste" (
	"kieli" varchar(2) PRIMARY KEY NOT NULL,
	"sisalto_html" text NOT NULL,
	"paivitetty_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paivittaja_aimo_user_id" uuid,
	CONSTRAINT "saavutettavuusseloste_kieli_check" CHECK ("saavutettavuusseloste"."kieli" in ('fi', 'sv', 'en'))
);
--> statement-breakpoint
CREATE TABLE "teema" (
	"id" smallint PRIMARY KEY NOT NULL,
	"primary_color" varchar(7),
	"top_bar_background_color" varchar(7),
	"top_bar_text_color" varchar(7),
	"page_background" varchar(7),
	"topbar_data" "bytea",
	"topbar_mime" varchar(64),
	"report_data" "bytea",
	"report_mime" varchar(64),
	"favicon_data" "bytea",
	"favicon_mime" varchar(64),
	"paivitetty_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paivittaja_aimo_user_id" uuid,
	CONSTRAINT "teema_id_check" CHECK ("teema"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "tunnistustulokset" (
	"id" serial PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"tutkinto_id" integer NOT NULL,
	"profiili_id" bigint,
	"tutkinnon_osa_id" integer,
	"tunnistus_taso" varchar(32) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tutkintokonfiguraatio" (
	"id" text PRIMARY KEY NOT NULL,
	"diaarinumero" text,
	"koulutuskoodi_arvo" text,
	"koulutustyyppi" text,
	"nimi_fi" text,
	"voimassaolo_alkaa" bigint,
	"voimassaolo_loppuu" bigint,
	"tutkinto_data" jsonb,
	"haettu_at" timestamp with time zone,
	"peruste_lahde_paivitetty_at" bigint,
	"totsu_id" text,
	"totsu_data" jsonb,
	"totsu_haettu_at" timestamp with time zone,
	"totsu_lahde_paivitetty_at" bigint,
	"haku_status" varchar(16) DEFAULT 'never' NOT NULL,
	"haku_virhe" text,
	"luotu_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paivitetty_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paivittaja_aimo_user_id" uuid,
	"poistettu_at" timestamp with time zone,
	"poistaja_aimo_user_id" uuid
);
--> statement-breakpoint
CREATE TABLE "tutkintoprofiili" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tutkinto_id" text NOT NULL,
	"nimi" jsonb NOT NULL,
	"jarjestys" integer DEFAULT 0 NOT NULL,
	"luotu_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paivitetty_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paivittaja_aimo_user_id" uuid,
	"poistettu_at" timestamp with time zone,
	"poistaja_aimo_user_id" uuid
);
--> statement-breakpoint
CREATE TABLE "tutkintoprofiili_osaamisalat" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"profiili_id" bigint NOT NULL,
	"koodi_arvo" text NOT NULL,
	"nimi_fi" text,
	"kaytossa" boolean DEFAULT true NOT NULL,
	CONSTRAINT "tutkintoprofiili_osaamisala_uniq" UNIQUE("profiili_id","koodi_arvo")
);
--> statement-breakpoint
CREATE TABLE "tutkintoprofiili_tutkinnon_osat" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"profiili_id" bigint NOT NULL,
	"koodi_arvo" text NOT NULL,
	"nimi_fi" text,
	"pakollisuus" varchar(32),
	"osaamisala_koodiarvo" text,
	"kaytossa" boolean DEFAULT true NOT NULL,
	CONSTRAINT "tutkintoprofiili_osa_uniq" UNIQUE("profiili_id","koodi_arvo")
);
--> statement-breakpoint
CREATE TABLE "tutkintoprofiili_tutkintonimikkeet" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"profiili_id" bigint NOT NULL,
	"tutkintonimike_arvo" text NOT NULL,
	"osaamisala_koodiarvo" text DEFAULT '' NOT NULL,
	"nimi_fi" text,
	"kaytossa" boolean DEFAULT true NOT NULL,
	CONSTRAINT "tutkintoprofiili_nimike_uniq" UNIQUE("profiili_id","tutkintonimike_arvo","osaamisala_koodiarvo")
);
--> statement-breakpoint
ALTER TABLE "api_avaimet" ADD CONSTRAINT "api_avaimet_luonut_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("luonut_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "istunnon_tila" ADD CONSTRAINT "istunnon_tila_omistaja_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("omistaja_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "konfiguraatio_muutokset" ADD CONSTRAINT "konfiguraatio_muutokset_tekija_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("tekija_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_asetukset" ADD CONSTRAINT "llm_asetukset_paivittaja_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("paivittaja_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raportit" ADD CONSTRAINT "raportit_omistaja_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("omistaja_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saavutettavuusseloste" ADD CONSTRAINT "saavutettavuusseloste_paivittaja_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("paivittaja_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teema" ADD CONSTRAINT "teema_paivittaja_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("paivittaja_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tunnistustulokset" ADD CONSTRAINT "tunnistustulokset_thread_id_haastattelu_analytiikka_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "haastattelu_analytiikka"("thread_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutkintokonfiguraatio" ADD CONSTRAINT "tutkintokonfiguraatio_paivittaja_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("paivittaja_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutkintokonfiguraatio" ADD CONSTRAINT "tutkintokonfiguraatio_poistaja_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("poistaja_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutkintoprofiili" ADD CONSTRAINT "tutkintoprofiili_tutkinto_id_tutkintokonfiguraatio_id_fk" FOREIGN KEY ("tutkinto_id") REFERENCES "tutkintokonfiguraatio"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutkintoprofiili" ADD CONSTRAINT "tutkintoprofiili_paivittaja_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("paivittaja_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutkintoprofiili" ADD CONSTRAINT "tutkintoprofiili_poistaja_aimo_user_id_aimo_users_aimo_user_id_fk" FOREIGN KEY ("poistaja_aimo_user_id") REFERENCES "aimo_users"("aimo_user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutkintoprofiili_osaamisalat" ADD CONSTRAINT "tutkintoprofiili_osaamisalat_profiili_id_tutkintoprofiili_id_fk" FOREIGN KEY ("profiili_id") REFERENCES "tutkintoprofiili"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutkintoprofiili_tutkinnon_osat" ADD CONSTRAINT "tutkintoprofiili_tutkinnon_osat_profiili_id_tutkintoprofiili_id_fk" FOREIGN KEY ("profiili_id") REFERENCES "tutkintoprofiili"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutkintoprofiili_tutkintonimikkeet" ADD CONSTRAINT "tutkintoprofiili_tutkintonimikkeet_profiili_id_tutkintoprofiili_id_fk" FOREIGN KEY ("profiili_id") REFERENCES "tutkintoprofiili"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "konfiguraatio_muutokset_muutosaika_idx" ON "konfiguraatio_muutokset" USING btree ("muutosaika" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "konfiguraatio_muutokset_kohdealue_muutosaika_idx" ON "konfiguraatio_muutokset" USING btree ("kohdealue","muutosaika" DESC NULLS LAST);