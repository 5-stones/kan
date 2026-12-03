CREATE TABLE IF NOT EXISTS "coraggio_workspace_account" (
	"workspaceId" bigint PRIMARY KEY NOT NULL,
	"organization" text,
	"billingStatus" text,
	"trialEndsAt" timestamp,
	"paidThrough" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp,
	CONSTRAINT "coraggio_workspace_account_organization_unique" UNIQUE("organization")
);
--> statement-breakpoint
ALTER TABLE "coraggio_workspace_account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "coraggio_workspace_account" ADD CONSTRAINT "coraggio_workspace_account_workspaceId_workspace_id_fk" FOREIGN KEY ("workspaceId") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
