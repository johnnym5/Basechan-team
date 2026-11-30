"use client";

import React, { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Users, Sparkles, ArrowRight, Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import { InsightEngine, type NarrativeCycle, type GroupInsightItem } from "@/lib/InsightEngine";
import { NarrativeInsightCard } from "./NarrativeInsightCard";
import type { UserProfile, Attendance, Task, LeaveRequest, DailyReport } from "@/lib/types";

interface GroupInsightsPanelProps {
  staffList: UserProfile[];
  attendanceLogs: Attendance[];
  tasks: Task[];
  leaveRequests: LeaveRequest[];
  reportsData: DailyReport[];
  referenceDate?: Date;
}

const TONE_BORDER: Record<string, string> = {
  emerald: "border-emerald-500/25 bg-emerald-500/5",
  amber: "border-amber-500/25 bg-amber-500/5",
  rose: "border-rose-500/25 bg-rose-500/5",
  blue: "border-blue-500/25 bg-blue-500/5",
  purple: "border-purple-500/25 bg-purple-500/5",
};

export function GroupInsightsPanel({
  staffList,
  attendanceLogs,
  tasks,
  leaveRequests,
  reportsData,
  referenceDate = new Date(),
}: GroupInsightsPanelProps) {
  const [cycle, setCycle] = useState<NarrativeCycle>("MONTH");
  const [activeGroupModal, setActiveGroupModal] = useState<GroupInsightItem | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState<string>("");

  const activeStaff = useMemo(
    () => staffList.filter((u) => u.status !== "DISABLED" && u.status !== "TERMINATED" && !u.isArchived && !u.mergedInto),
    [staffList]
  );

  const groupInsights = useMemo(
    () =>
      InsightEngine.generateGroupInsights({
        staffList: activeStaff,
        attendance: attendanceLogs,
        tasks,
        reports: reportsData,
        leaveRequests,
        cycle,
        referenceDate,
      }),
    [activeStaff, attendanceLogs, tasks, reportsData, leaveRequests, cycle, referenceDate]
  );

  const selectedStaff = useMemo(
    () => activeStaff.find((u) => u.id === selectedStaffId) || null,
    [activeStaff, selectedStaffId]
  );

  const selectedStaffNarrative = useMemo(() => {
    if (!selectedStaff) return null;
    return InsightEngine.generatePersonalNarrative({
      userProfile: selectedStaff,
      attendance: attendanceLogs,
      tasks,
      reports: reportsData,
      leaveRequests,
      cycle,
      referenceDate,
    });
  }, [selectedStaff, attendanceLogs, tasks, reportsData, leaveRequests, cycle, referenceDate]);

  return (
    <div className="space-y-6">
      <Card className="apple-glass-darker border-white/10 rounded-[2rem] overflow-hidden shadow-2xl">
        <CardHeader className="pb-4 border-b border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <CardTitle className="text-sm font-black uppercase tracking-widest text-foreground">
                Group Intelligence & Staff Patterns
              </CardTitle>
            </div>
            <CardDescription className="text-[11px] font-medium text-muted-foreground mt-1">
              Aggregated attendance & punctuality patterns across {activeStaff.length} active staff
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Cycle Switcher */}
            <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10">
              {(["DAY", "WEEK", "MONTH"] as NarrativeCycle[]).map((c) => (
                <Button
                  key={c}
                  size="sm"
                  variant="ghost"
                  onClick={() => setCycle(c)}
                  className={cn(
                    "h-7 px-3 rounded-lg text-[10px] font-black uppercase tracking-wider",
                    cycle === c ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-white"
                  )}
                >
                  {c}
                </Button>
              ))}
            </div>

            {/* Individual Staff Inspector */}
            <Select value={selectedStaffId} onValueChange={setSelectedStaffId}>
              <SelectTrigger className="w-[210px] h-9 rounded-xl bg-black/40 border-white/10 text-xs font-bold">
                <SelectValue placeholder="Inspect a staff member..." />
              </SelectTrigger>
              <SelectContent className="apple-glass-darker border-white/10">
                {activeStaff.map((u) => (
                  <SelectItem key={u.id} value={u.id} className="text-xs font-medium">
                    {u.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="p-6">
          {groupInsights.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No group patterns detected for this {cycle.toLowerCase()} yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {groupInsights.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    "p-4 rounded-2xl border flex items-center justify-between gap-4 transition-all",
                    TONE_BORDER[item.tone] || "border-white/10 bg-white/5"
                  )}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <p className="text-xs font-semibold text-foreground leading-relaxed">{item.text}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveGroupModal(item)}
                    className="h-8 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider shrink-0 border-white/15 hover:bg-primary hover:text-primary-foreground"
                  >
                    {item.ctaLabel}
                    <ArrowRight className="w-3 h-3 ml-1" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Individual Staff Narrative Inspector (when Admin picks a staff member) */}
      {selectedStaff && selectedStaffNarrative && (
        <NarrativeInsightCard
          report={selectedStaffNarrative}
          cycle={cycle}
          onCycleChange={setCycle}
          title={`${selectedStaff.fullName} — Personal Insight`}
        />
      )}

      {/* Matched Staff Modal for Group Insight CTA */}
      <Dialog open={!!activeGroupModal} onOpenChange={(open) => !open && setActiveGroupModal(null)}>
        <DialogContent className="max-w-lg apple-glass-darker border-white/10 text-foreground">
          <DialogHeader>
            <DialogTitle className="text-sm font-black uppercase tracking-widest">
              Matched Staff ({activeGroupModal?.matchedStaff.length || 0})
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {activeGroupModal?.text}
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="max-h-[340px] pr-2">
            <div className="space-y-2">
              {activeGroupModal?.matchedStaff.map(({ user, detail }) => (
                <div
                  key={user.id}
                  className="p-3 rounded-xl bg-white/5 border border-white/5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">{user.fullName}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{user.position || user.departmentName}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant="outline" className="text-[10px] font-mono border-white/15">
                      {detail}
                    </Badge>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-7 px-2.5 rounded-lg text-[10px] font-bold"
                      onClick={() => {
                        setSelectedStaffId(user.id);
                        setActiveGroupModal(null);
                      }}
                    >
                      <Eye className="w-3 h-3 mr-1" /> Insight
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
}
