CREATE TABLE "participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role" text NOT NULL,
	"name" text NOT NULL,
	"invite_code" text NOT NULL,
	"fiber_peer_id" text,
	CONSTRAINT "participants_invite_code_unique" UNIQUE("invite_code"),
	CONSTRAINT "participants_role_check" CHECK ("participants"."role" in ('client','agency','worker'))
);
--> statement-breakpoint
CREATE TABLE "payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"state" text NOT NULL,
	"gross_cents" integer NOT NULL,
	"cut_cents" integer NOT NULL,
	"net_cents" integer NOT NULL,
	"client_invoice" text,
	"client_payment_hash" text,
	"worker_invoice" text,
	"worker_invoice_expires_at" timestamp with time zone,
	"worker_payment_hash" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"fronted" boolean DEFAULT false NOT NULL,
	"owed_cents" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payouts_submission_id_unique" UNIQUE("submission_id")
);
--> statement-breakpoint
CREATE TABLE "project_workers" (
	"project_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	CONSTRAINT "project_workers_project_id_worker_id_pk" PRIMARY KEY("project_id","worker_id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"client_id" uuid NOT NULL,
	"price_cents" integer NOT NULL,
	"cut_bps" integer DEFAULT 1000 NOT NULL,
	"fronted" boolean DEFAULT false NOT NULL,
	CONSTRAINT "projects_price_check" CHECK ("projects"."price_cents" >= 1),
	CONSTRAINT "projects_cut_check" CHECK ("projects"."cut_bps" between 0 and 5000)
);
--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	"content" text NOT NULL,
	"status" text DEFAULT 'submitted' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submissions_status_check" CHECK ("submissions"."status" in ('submitted','approved','rejected'))
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_workers" ADD CONSTRAINT "project_workers_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_workers" ADD CONSTRAINT "project_workers_worker_id_participants_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_client_id_participants_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_worker_id_participants_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;