"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DashboardHeader } from "@/components/dashboard/header";
import { DealsList } from "@/components/dashboard/deals-list";
import { DealDetail } from "@/components/dashboard/deal-detail";
import { StatsRow } from "@/components/dashboard/stats-row";
import { useAppStore } from "@/store/app-store";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsBelowLg } from "@/hooks/use-below-lg";
import { Handshake } from "lucide-react";

function DealsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isBelowLg = useIsBelowLg();
  const { setNewDealModalOpen, setMode, dealsError, setSelectedDealId } = useAppStore();
  const [activeFilter, setActiveFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setMode("deal");
  }, [setMode]);

  // Arriving from the dashboard with ?deal=<id>: select it, and on small screens open it straight away
  // instead of leaving the detail panel somewhere below the list.
  const dealParam = searchParams.get("deal");
  useEffect(() => {
    if (!dealParam) return;
    setSelectedDealId(dealParam);
    if (window.matchMedia("(max-width: 1023px)").matches) setSheetOpen(true);
    router.replace("/dashboard/deals");
  }, [dealParam, setSelectedDealId, router]);

  return (
    <>
      <DashboardHeader />
      <div className="flex-1 overflow-auto px-4 py-6 sm:px-6 md:p-8">
        <div className="mb-6 flex justify-center md:mb-8">
          <Button
            onClick={() => setNewDealModalOpen(true)}
            className="h-12 w-full max-w-[min(100%-2rem,28rem)] gap-2 rounded-2xl bg-primary px-8 text-base font-semibold text-primary-foreground shadow-xl transition-transform hover:scale-[1.02] hover:shadow-2xl md:h-14 md:w-auto md:max-w-none md:gap-3 md:px-10 md:text-lg"
          >
            <Handshake className="h-5 w-5" />
            NEW DEAL
          </Button>
        </div>
        <StatsRow
          onFilterChange={setActiveFilter}
          onSearchChange={setSearchQuery}
        />
        {dealsError && (
          <div className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {dealsError}
          </div>
        )}
        {/* 3:2 rather than 2:1 — at 1024–1280px a third of the width is too narrow for the deal panel. */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:mt-8 lg:grid-cols-5 2xl:grid-cols-3">
          <div className="lg:col-span-3 2xl:col-span-2">
            <DealsList
              activeFilter={activeFilter}
              searchQuery={searchQuery}
              onOpenDeal={() => {
                if (isBelowLg) setSheetOpen(true);
              }}
            />
          </div>
          {!isBelowLg && (
            <div className="lg:col-span-2 2xl:col-span-1">
              <DealDetail />
            </div>
          )}
        </div>
      </div>

      {isBelowLg && (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto rounded-t-3xl p-4">
            <SheetHeader className="p-0 pb-2">
              <SheetTitle>Deal</SheetTitle>
              <SheetDescription className="sr-only">Status, next step and chat for this deal.</SheetDescription>
            </SheetHeader>
            <DealDetail showHeading={false} />
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}

export default function DealsPage() {
  return (
    <Suspense fallback={null}>
      <DealsPageContent />
    </Suspense>
  );
}
