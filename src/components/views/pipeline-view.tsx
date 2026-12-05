"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Board } from "@/components/c3/board";
import { OpportunityDetail } from "@/components/c3/opportunity-detail";
import { stagesInGroup } from "@/lib/derive";
import { useC3, useDoc } from "@/lib/store/context";

export function PipelineView() {
  const doc = useDoc();
  const { openCommand } = useC3();
  const [openId, setOpenId] = useState<string | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const lastOpened = useRef<string | null>(null);
  if (!doc) return null;

  const stages = doc.workspace.stageConfig.stages;
  const count = (group: Parameters<typeof stagesInGroup>[1]) => {
    const ids = new Set(stagesInGroup(stages, group, true).map((s) => s.id));
    return doc.opportunities.filter((o) => ids.has(o.stageId)).length;
  };
  const open = openId ? doc.opportunities.find((o) => o.id === openId) : undefined;
  const onOpen = (id: string, el: HTMLElement) => {
    trigger.current = el;
    lastOpened.current = id;
    setOpenId(id);
  };

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Pipeline</h1>
          <p className="text-sm text-muted-foreground">Drag cards between stages, or use the ⋯ menu on any card to move it.</p>
        </div>
        <Button size="lg" onClick={() => openCommand("new-opportunity")}>
          <Plus aria-hidden="true" />
          New Opportunity
        </Button>
      </div>

      <Tabs defaultValue="active" className="min-w-0">
        <TabsList aria-label="Pipeline groups" className="grid h-auto w-full grid-cols-3 sm:inline-flex sm:w-fit">
          <TabsTrigger value="active" className="min-h-11 px-2 sm:px-4">
            Active ({count("active") + count("prospecting")})
          </TabsTrigger>
          <TabsTrigger value="placed" className="min-h-11 px-2 sm:px-4">
            Placed ({count("placed")})
          </TabsTrigger>
          <TabsTrigger value="closed" className="min-h-11 px-2 sm:px-4">
            Closed ({count("closed")})
          </TabsTrigger>
        </TabsList>
        <TabsContent value="active" className="mt-4 min-w-0">
          <Board
            label="Active pipeline"
            prospecting={stagesInGroup(stages, "prospecting")}
            columns={stagesInGroup(stages, "active")}
            onOpen={onOpen}
          />
        </TabsContent>
        <TabsContent value="placed" className="mt-4 min-w-0">
          <Board label="Placed" columns={stagesInGroup(stages, "placed")} onOpen={onOpen} />
        </TabsContent>
        <TabsContent value="closed" className="mt-4 min-w-0">
          <Board label="Closed" columns={stagesInGroup(stages, "closed")} onOpen={onOpen} />
        </TabsContent>
      </Tabs>

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto p-4 sm:max-w-2xl data-[side=right]:sm:max-w-2xl"
          onCloseAutoFocus={(e) => {
            // Opened without a Radix Trigger: return focus to the card that opened it.
            // If the card moved columns meanwhile, its old button is gone, so find the new one.
            e.preventDefault();
            if (trigger.current?.isConnected) trigger.current.focus();
            else if (lastOpened.current)
              document.querySelector<HTMLElement>(`[data-opportunity-id="${lastOpened.current}"] h3 button`)?.focus();
          }}
        >
          {open ? (
            <>
              <SheetDescription className="sr-only">Opportunity details. Press Escape to close.</SheetDescription>
              <OpportunityDetail
                opportunity={open}
                headingLevel={2}
                showFullPageLink
                onDeleted={() => setOpenId(null)}
                TitleSlot={({ children, className }) => <SheetTitle className={className}>{children}</SheetTitle>}
              />
            </>
          ) : (
            <SheetTitle className="sr-only">Opportunity</SheetTitle>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
