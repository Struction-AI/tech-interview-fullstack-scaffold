CREATE TABLE "excalidraw-ai_canvas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" text NOT NULL,
	"name" varchar(512),
	"width" integer DEFAULT 1920 NOT NULL,
	"height" integer DEFAULT 1080 NOT NULL,
	"content" jsonb DEFAULT '{"objects":[],"interactions":[]}'::jsonb NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "excalidraw-ai_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"canvasId" uuid NOT NULL,
	"role" varchar(32) NOT NULL,
	"content" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "excalidraw-ai_message" ADD CONSTRAINT "excalidraw-ai_message_canvasId_excalidraw-ai_canvas_id_fk" FOREIGN KEY ("canvasId") REFERENCES "public"."excalidraw-ai_canvas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "canvas_user_id_idx" ON "excalidraw-ai_canvas" USING btree ("userId");