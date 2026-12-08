CREATE TABLE "Approval" (
  "id" TEXT PRIMARY KEY, "lineId" TEXT NOT NULL REFERENCES "Line"("id"), "actor" TEXT NOT NULL,
  "key" TEXT NOT NULL, "jid" TEXT NOT NULL, "kind" TEXT NOT NULL, "body" TEXT NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'pending', "remoteId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dispatchedAt" TIMESTAMP(3), UNIQUE ("lineId", "actor", "key")
);
CREATE INDEX "Approval_lineId_dispatchedAt_idx" ON "Approval"("lineId","dispatchedAt");