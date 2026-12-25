CREATE TABLE "usage_readings" (
	"name" text NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	"used" double precision NOT NULL,
	CONSTRAINT "usage_readings_name_read_at_pk" PRIMARY KEY("name","read_at")
);
