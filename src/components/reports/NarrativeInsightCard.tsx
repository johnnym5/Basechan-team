"use client";

import React, { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Calendar, Sparkles, Clock, CheckCircle2, AlertTriangle, XCircle, Plane, ChevronRight, X, MessageSquarePlus, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFirestore } from "@/firebase";
import { addDoc, collection } from "firebase/firestore";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import type { PersonalNarrativeReport, NarrativeCycle, NarrativeDayItem } from "@/lib/InsightEngine";
import type { UserProfile } from "@/lib/types";

interface NarrativeInsightCardProps {
  report: PersonalNarrativeReport;
  cycle: NarrativeCycle;
  onCycleChange: (cycle: NarrativeCycle) => void;
  title?: string;
  subtitle?: string;
  userProfile?: UserProfile;
}

const TONE_CLASSES: Record<string, string> = {
  emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25",
  amber: "bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25",
  rose: "bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25",
  blue: "bg-blue-500/15 text-blue-300 border-blue-500/30 hover:bg-blue-500/25",
  purple: "bg-purple-500/15 text-purple-300 border-purple-500/30 hover:bg-purple-500/25",
};

const STATUS_BADGE: Record<NarrativeDayItem["status"], { label: string; cls: string; icon: React.ReactNode }> = {
  EARLY: { label: "Early", cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30", icon: <CheckCircle2 className="w-3 h-3" /> },
  ON_TIME: { label: "On Time", cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30", icon: <CheckCircle2 className="w-3 h-3" /> },
  LATE: { label: "Late", cls: "bg-amber-500/15 text-amber-400 border-amber-500/30", icon: <AlertTriangle className="w-3 h-3" /> },
  LEAVE: { label: "Leave", cls: "bg-blue-500/15 text-blue-400 border-blue-500/30", icon: <Plane className="w-3 h-3" /> },
  ABSENT: { label: "Absent", cls: "bg-rose-500/15 text-rose-400 border-rose-500/30", icon: <XCircle className="w-3 h-3" /> },
  WEEKEND: { label: "Weekend", cls: "bg-white/5 text-muted-foreground border-white/10", icon: <Clock className="w-3 h-3" /> },
};

export function NarrativeInsightCard({
  report,
  cycle,
  onCycleChange,
  title = "Interactive Narrative Brief",
  subtitle,
  userProfile,
}: NarrativeInsightCardProps) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [highlightedDates, setHighlightedDates] = useState<string[] | null>(null);
  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const [explainingDate, setExplainingDate] = useState<string | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [submittedReasons, setSubmittedReasons] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleExplainSubmit = async (dateStr: string) => {
    if (!reasonText.trim() || !firestore || !userProfile) return;
    setIsSubmitting(true);
    try {
      await addDoc(collection(firestore, "absence_reasons"), {
        orgId: userProfile.orgId,
        userId: userProfile.id,
        userName: userProfile.fullName,
        date: dateStr,
        reason: reasonText.trim(),
        createdAt: new Date().toISOString(),
      });
      setSubmittedReasons((prev) => ({ ...prev, [dateStr]: reasonText.trim() }));
      setExplainingDate(null);
      setReasonText("");
      toast({ title: "Absence Reason Submitted", description: `Recorded explanation for ${dateStr}.` });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Failed to Submit", description: e.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSegmentClick = (dates?: string[], label?: string) => {
    if (!dates || dates.length === 0) return;
    if (activeLabel === label) {
      setHighlightedDates(null);
      setActiveLabel(null);
    } else {
      setHighlightedDates(dates);
      setActiveLabel(label || "Selected Days");
    }
  };

  const visibleDays = useMemo(() => {
    if (!highlightedDates) return report.days;
    const set = new Set(highlightedDates);
    return report.days.filter((d) => set.has(d.date));
  }, [report.days, highlightedDates]);

  return (
    <Card className="apple-glass-darker border-white/10 rounded-[2rem] overflow-hidden shadow-2xl">
      <CardHeader className="pb-4 border-b border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" />
            <CardTitle className="text-sm font-black uppercase tracking-widest text-foreground">
              {title}
            </CardTitle>
          </div>
          <CardDescription className="text-[11px] font-medium text-muted-foreground mt-1">
            {subtitle || `${report.periodLabel} — Click any highlighted metric to inspect those exact days`}
          </CardDescription>
        </div>

        {/* Day / Week / Month Switcher */}
        <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10 self-start sm:self-auto">
          {(["DAY", "WEEK", "MONTH"] as NarrativeCycle[]).map((c) => (
            <Button
              key={c}
              size="sm"
              variant="ghost"
              onClick={() => {
                onCycleChange(c);
                setHighlightedDates(null);
                setActiveLabel(null);
              }}
              className={cn(
                "h-7 px-3 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all",
                cycle === c ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-white"
              )}
            >
              {c}
            </Button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Scrollable Interactive Narrative + Patterns */}
        <div className="lg:col-span-7 space-y-4">
          <ScrollArea className="max-h-[260px] pr-3">
            <div className="space-y-3 text-sm leading-relaxed text-foreground/90">
              {report.paragraphs.map((para, pIdx) => (
                <p key={pIdx} className="leading-7">
                  {para.map((seg, sIdx) => {
                    if (!seg.highlightType || !seg.filterDates?.length) {
                      return <span key={sIdx}>{seg.text}</span>;
                    }
                    const isActive = activeLabel === seg.text;
                    return (
                      <button
                        key={sIdx}
                        type="button"
                        onClick={() => handleSegmentClick(seg.filterDates, seg.text)}
                        className={cn(
                          "inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md border text-xs font-bold transition-all cursor-pointer",
                          TONE_CLASSES[seg.badgeTone || "blue"],
                          isActive && "ring-2 ring-primary ring-offset-1 ring-offset-background"
                        )}
                      >
                        {seg.text}
                        <ChevronRight className="w-3 h-3 opacity-70" />
                      </button>
                    );
                  })}
                </p>
              ))}
            </div>

            {/* Pattern Recognition */}
            {report.patterns.length > 0 && (
              <div className="mt-5 pt-4 border-t border-white/5 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-primary">
                  Pattern Recognition
                </span>
                <div className="space-y-2">
                  {report.patterns.map((pat) => (
                    <button
                      key={pat.id}
                      type="button"
                      onClick={() => handleSegmentClick(pat.filterDates, pat.text)}
                      className={cn(
                        "w-full text-left p-2.5 rounded-xl border text-xs font-medium transition-all flex items-center justify-between gap-2",
                        TONE_CLASSES[pat.tone],
                        activeLabel === pat.text && "ring-2 ring-primary"
                      )}
                    >
                      <span>{pat.text}</span>
                      {pat.filterDates && pat.filterDates.length > 0 && (
                        <span className="text-[10px] uppercase font-black opacity-80 shrink-0">
                          {pat.filterDates.length}d
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </ScrollArea>
        </div>

        {/* Right: Scrollable Day-by-Day Highlight Breakdown */}
        <div className="lg:col-span-5 bg-black/30 border border-white/5 rounded-2xl p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-primary" />
              <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                {activeLabel ? `Filtered: ${activeLabel}` : `Day-by-Day Log (${visibleDays.length})`}
              </span>
            </div>
            {highlightedDates && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setHighlightedDates(null);
                  setActiveLabel(null);
                }}
                className="h-6 px-2 text-[10px] text-muted-foreground hover:text-white"
              >
                <X className="w-3 h-3 mr-1" /> Clear
              </Button>
            )}
          </div>

          <ScrollArea className="h-[220px] pr-2">
            {visibleDays.length === 0 ? (
              <div className="h-32 flex items-center justify-center text-xs text-muted-foreground">
                No days match this filter.
              </div>
            ) : (
              <div className="space-y-2">
                {visibleDays.map((d) => {
                  const badge = STATUS_BADGE[d.status];
                  const isHighlighted = highlightedDates?.includes(d.date);
                  const savedReason = submittedReasons[d.date];
                  return (
                    <div
                      key={d.date}
                      className={cn(
                        "p-2.5 rounded-xl border transition-all space-y-2",
                        isHighlighted
                          ? "bg-primary/10 border-primary/40 shadow-sm"
                          : "bg-white/[0.03] border-white/5 hover:bg-white/[0.06]"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">{d.label}</p>
                          <p className="text-[10px] text-muted-foreground truncate">
                            {savedReason ? `Reason: ${savedReason}` : d.note}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {d.status === "ABSENT" && userProfile && !savedReason && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setExplainingDate(explainingDate === d.date ? null : d.date);
                                setReasonText("");
                              }}
                              className="h-6 px-2 text-[9px] font-bold uppercase text-amber-400 hover:text-amber-300 hover:bg-amber-500/10"
                            >
                              <MessageSquarePlus className="w-3 h-3 mr-1" /> Explain
                            </Button>
                          )}
                          <Badge variant="outline" className={cn("text-[9px] font-black uppercase shrink-0 flex items-center gap-1", badge.cls)}>
                            {badge.icon}
                            {badge.label}
                          </Badge>
                        </div>
                      </div>
                      {explainingDate === d.date && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <Input
                            value={reasonText}
                            onChange={(e) => setReasonText(e.target.value)}
                            placeholder="Why were you absent?"
                            className="h-7 text-xs bg-black/40 border-white/10"
                            onKeyDown={(e) => e.key === "Enter" && handleExplainSubmit(d.date)}
                          />
                          <Button
                            size="sm"
                            disabled={isSubmitting || !reasonText.trim()}
                            onClick={() => handleExplainSubmit(d.date)}
                            className="h-7 px-2.5 text-[10px] font-bold"
                          >
                            <Send className="w-3 h-3" />
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </div>
      </CardContent>
    </Card>
  );
}
