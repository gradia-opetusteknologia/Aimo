CREATE TABLE "haastattelu_analytiikka" (
	"thread_id" text PRIMARY KEY NOT NULL,
	"tutkinto_id" integer NOT NULL,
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
	"muu_osaaminen" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "haastattelut" (
	"thread_id" text PRIMARY KEY NOT NULL,
	"suunnitelma" json,
	"historia" json,
	"raportti" json,
	"raportti_pdf" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tunnistustulokset" (
	"id" serial PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"tutkinto_id" integer NOT NULL,
	"tutkinnon_osa_id" integer,
	"tunnistus_taso" varchar(32) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "haastattelut" ADD CONSTRAINT "haastattelut_thread_id_haastattelu_analytiikka_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "haastattelu_analytiikka"("thread_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tunnistustulokset" ADD CONSTRAINT "tunnistustulokset_thread_id_haastattelu_analytiikka_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "haastattelu_analytiikka"("thread_id") ON DELETE cascade ON UPDATE no action;