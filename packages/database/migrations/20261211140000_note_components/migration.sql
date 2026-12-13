-- Note components: ingredient blocks that define a composed food (e.g. Cumberland sauce).

CREATE TABLE "NoteComponent" (
    "id" TEXT NOT NULL,
    "noteId" TEXT NOT NULL,
    "blockIndex" INTEGER NOT NULL,
    "headingLineId" TEXT,
    "conceptId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NoteComponent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "NoteComponent_noteId_blockIndex_key" ON "NoteComponent"("noteId", "blockIndex");

CREATE INDEX "NoteComponent_conceptId_idx" ON "NoteComponent"("conceptId");

CREATE INDEX "NoteComponent_headingLineId_idx" ON "NoteComponent"("headingLineId");

ALTER TABLE "NoteComponent" ADD CONSTRAINT "NoteComponent_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "NoteComponent" ADD CONSTRAINT "NoteComponent_headingLineId_fkey" FOREIGN KEY ("headingLineId") REFERENCES "ParsedIngredientLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "NoteComponent" ADD CONSTRAINT "NoteComponent_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "FoodConcept"("id") ON DELETE CASCADE ON UPDATE CASCADE;
