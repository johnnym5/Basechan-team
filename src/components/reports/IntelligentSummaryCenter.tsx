"use client"

import React, { useState, useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import { useUser, useDoc, useMemoFirebase, useFirestore, useCollection } from "@/firebase"
import { doc, addDoc, collection, serverTimestamp, query, where, getDocs, limit } from "firebase/firestore"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Info,
  Users,
  Zap,
  Activity,
  TrendingUp,
  Radar,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  FileText,
  Trophy,
  ChevronRight
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { UserProfile, Attendance, Task, LeaveRequest, Nomination, PulseCheck, DailyReport, Kudos } from "@/lib/types"
import {
    parseISO,
    isAfter,
    format,
    startOfWeek
} from "date-fns"
import { usePermissions } from "@/hooks/usePermissions"
import { type ViewScope } from "../shared/DateScopePicker"
import { InsightEngine, NarrativeCycle } from "@/lib/InsightEngine"
import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { InsightCalendarModal } from "./recognition/InsightCalendarModal"

interface IntelligentSummaryCenterProps {
  staffList: UserProfile[];
  attendanceLogs: Attendance[];
  tasks: Task[];
  leaveRequests: LeaveRequest[];
  pulseFeed?: PulseCheck[];
  nominations?: Nomination[];
  reports?: DailyReport[];
  kudos?: Kudos[];
  isAdminOverride?: boolean;
  timeFilter?: { mode: ViewScope, referenceDate: Date };
  variant?: 'default' | 'compact';
}

export function CriticalAlertRotator({
  alerts = [],
  userProfile,
  onAcknowledge
}: {
  alerts: any[],
  userProfile: UserProfile | null,
  onAcknowledge: (alert: any) => void
}) {
  const router = useRouter()
  const [currentIndex, setCurrentIndex] = useState(0)

  const visibleAlerts = useMemo(() => alerts, [alerts])

  const handleAcknowledgeInternal = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (visibleAlerts.length > 0) {
      const alertToAck = visibleAlerts[currentIndex] || visibleAlerts[0]
      onAcknowledge(alertToAck)
    }
  }

  useEffect(() => {
    if (visibleAlerts.length <= 1) return
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % visibleAlerts.length)
    }, 5000)
    return () => clearInterval(interval)
  }, [visibleAlerts.length])

  if (visibleAlerts.length === 0) return null

  const currentAlert = visibleAlerts[currentIndex] || visibleAlerts[0]

  return (
    <div className="w-full bg-rose-500/10 border border-rose-500/20 rounded-2xl md:rounded-[2.5rem] p-4 md:p-6 shadow-2xl backdrop-blur-xl relative overflow-hidden animate-in fade-in duration-500">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            {visibleAlerts.length > 1 && (
                <div key={`${currentIndex}-${visibleAlerts.length}`} className="absolute bottom-0 left-0 h-1 bg-rose-500/50 animate-progress w-full" style={{ animationDuration: '5000ms' }} />
            )}
            <div className="flex items-center gap-4 md:gap-5 z-10">
                <div className="p-2.5 md:p-3 bg-rose-500 rounded-xl md:rounded-2xl text-white shrink-0 shadow-lg shadow-rose-500/40 animate-pulse">
                    <AlertTriangle className="w-4 h-4 md:w-5 md:h-5" />
                </div>
                <div className="min-w-0">
                    <h4 className="text-[9px] md:text-[10px] font-black uppercase tracking-[0.2em] text-rose-500 mb-0.5">
                        Urgent Alerts {visibleAlerts.length > 1 && `(${currentIndex + 1}/${visibleAlerts.length})`}
                    </h4>
                    <p className="text-xs md:text-sm font-black tracking-tight text-white leading-tight break-words">{currentAlert.text}</p>
                </div>
            </div>
            <div className="flex items-center gap-2 md:gap-3 w-full sm:w-auto justify-end z-10">
                <Button variant="ghost" size="sm" onClick={handleAcknowledgeInternal} className="h-8 md:h-9 px-3 md:px-4 text-[8px] md:text-[9px] font-black uppercase tracking-widest text-rose-500/60 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg md:rounded-xl">Got It</Button>
                <Button onClick={() => { if (currentAlert.actionType === 'ROUTE') router.push(currentAlert.actionTarget) }} className="h-9 md:h-10 px-4 md:px-6 rounded-lg md:rounded-xl bg-rose-500 text-white hover:bg-rose-600 font-black uppercase text-[8px] md:text-[9px] tracking-widest shadow-xl shadow-rose-500/30 flex items-center gap-2 group">
                    Review Task <ChevronRight className="w-3 h-3 md:w-3.5 md:h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </Button>
            </div>
        </div>
    </div>
  )
}

export function IntelligentSummaryCenter({
  staffList = [],
  attendanceLogs = [],
  tasks = [],
  leaveRequests = [],
  pulseFeed = [],
  nominations = [],
  reports,
  kudos = [],
  isAdminOverride,
  timeFilter,
  variant = 'default'
}: IntelligentSummaryCenterProps) {
  const router = useRouter()
  const { user: authUser } = useUser()
  const firestore = useFirestore()
  const queryClient = useQueryClient()

  const userProfileRef = useMemoFirebase(() =>
    firestore && authUser ? doc(firestore, 'users', authUser.uid) : null,
    [firestore, authUser])
  const { data: userProfile } = useDoc<UserProfile>(userProfileRef)
  const permissions = usePermissions(userProfile || null)

  const isAdmin = isAdminOverride ?? (permissions.canManageStaff || permissions.canManageCompany)

  const reportsQuery = useMemoFirebase(() =>
    firestore && !reports && userProfile ? query(
      collection(firestore, 'daily_reports'),
      where('orgId', '==', userProfile.orgId),
      limit(100)
    ) : null
  , [firestore, reports, userProfile]);
  const { data: fetchedReports } = useCollection<DailyReport>(reportsQuery);
  const activeReports = reports || fetchedReports || [];

  const { data: acknowledgedAlertIds = [] } = useQuery({
    queryKey: ['acknowledgedAlerts', userProfile?.orgId],
    queryFn: async () => {
      if (!firestore || !userProfile?.orgId) return []
      const q = query(collection(firestore, 'acknowledged_alerts'), where('orgId', '==', userProfile.orgId))
      const snap = await getDocs(q)
      return snap.docs.map(doc => doc.data().alertId)
    },
    enabled: !!firestore && !!userProfile?.orgId
  })

  const { mutate: acknowledgeAlert } = useMutation({
    mutationFn: async (alert: any) => {
      if (!firestore || !userProfile) return
      await addDoc(collection(firestore, 'acknowledged_alerts'), {
        alertId: alert.id,
        title: alert.title,
        text: alert.text,
        orgId: userProfile.orgId,
        acknowledgedBy: userProfile.id,
        acknowledgedByName: userProfile.fullName,
        acknowledgedAt: serverTimestamp()
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['acknowledgedAlerts'] })
    }
  })

  const allInsights = useMemo(() => {
    if (!userProfile) return []
    const teamInsights = InsightEngine.generateTeamInsights(staffList, attendanceLogs, tasks, leaveRequests, pulseFeed, nominations || [], activeReports)
    return teamInsights.map(insight => {
      const targetStaff = staffList.find(s => s.id === insight.targetUserId);
      const prefix = targetStaff ? `${targetStaff.fullName.toLowerCase()}: ` : '';
      return {
        id: insight.id,
        type: insight.type === 'CRITICAL' ? 'action' : insight.type === 'WARNING' ? 'warning' : insight.type === 'POSITIVE' ? 'success' : 'info',
        severity: insight.type === 'CRITICAL' ? 'CRITICAL' : 'STANDARD',
        icon: insight.type === 'POSITIVE' ? CheckCircle : insight.type === 'CRITICAL' ? AlertTriangle : Activity,
        title: insight.title || "Personnel Alert",
        text: `${prefix}${insight.message}`,
        actionLabel: "Review Task",
        actionType: "ROUTE",
        actionTarget: "/staff/attendance",
        category: insight.category
      };
    })
  }, [attendanceLogs, tasks, staffList, leaveRequests, userProfile, pulseFeed, nominations, activeReports])

  const criticalAlerts = useMemo(() => allInsights.filter(i => i.severity === 'CRITICAL' && !acknowledgedAlertIds.includes(i.id)), [allInsights, acknowledgedAlertIds])

  if (variant === 'compact') {
      return <div className="w-full"><CriticalAlertRotator alerts={criticalAlerts} userProfile={userProfile || null} onAcknowledge={acknowledgeAlert} /></div>;
  }

  return (
    <div className="w-full flex flex-col h-full gap-4 md:gap-6">
      <CriticalAlertRotator alerts={criticalAlerts} userProfile={userProfile || null} onAcknowledge={acknowledgeAlert} />
      <div className="flex items-center justify-between px-2">
        <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-primary">Staff Overview</h3>
      </div>
      <PersonnelIntelligenceHub
        staffList={staffList}
        attendanceLogs={attendanceLogs}
        tasks={tasks}
        leaveRequests={leaveRequests}
        pulseFeed={pulseFeed}
        reports={activeReports}
        kudos={kudos}
        isAdmin={isAdmin}
        currentUser={userProfile || undefined}
        nominations={nominations}
        allInsights={allInsights}
      />
    </div>
  )
}

function PersonnelIntelligenceHub({
    staffList = [],
    attendanceLogs = [],
    tasks = [],
    leaveRequests = [],
    pulseFeed = [],
    reports = [],
    kudos = [],
    isAdmin,
    currentUser,
    nominations = [],
    allInsights = []
}: {
    staffList?: UserProfile[],
    attendanceLogs?: Attendance[],
    tasks?: Task[],
    leaveRequests?: LeaveRequest[],
    pulseFeed?: PulseCheck[],
    reports?: DailyReport[],
    kudos?: Kudos[],
    isAdmin: boolean,
    currentUser?: UserProfile,
    nominations?: Nomination[],
    allInsights?: any[]
}) {
    const router = useRouter();
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isTeamMode, setIsTeamMode] = useState(false);
    const [activeCalendarStaff, setActiveCalendarStaff] = useState<UserProfile | null>(null)
  const [staffCycle, setStaffCycle] = useState<NarrativeCycle>('MONTH');

    const displayStaff = useMemo(() => {
        const list = staffList || [];
        if (!isAdmin && currentUser) return [currentUser];
        return list;
    }, [staffList, isAdmin, currentUser]);

    useEffect(() => {
        if (!isAdmin && currentUser) {
            setSelectedIds([currentUser.id]);
            setIsTeamMode(false);
        } else if (isAdmin && selectedIds.length === 0 && !isTeamMode) {
            setIsTeamMode(true);
        }
    }, [isAdmin, currentUser, selectedIds.length, isTeamMode]);

    const toggleStaffSelection = (id: string) => {
        if (id === "TEAM") {
            setIsTeamMode(true);
            setSelectedIds([]);
            return;
        }
        setIsTeamMode(false);
        setSelectedIds([id]);
    };

    const selectedStaffName = useMemo(() => {
      if (isTeamMode) return "Organizational Summary";
      if (selectedIds.length === 1) {
        const s = staffList.find(st => st.id === selectedIds[0]);
        return s ? s.fullName : "Selected Staff";
      }
      return `Selected: ${selectedIds.length} Personnel`;
    }, [isTeamMode, selectedIds, staffList]);

    const intelItems = useMemo((): any[] => {
        if (isTeamMode) {
            // Pure Macro Organizational Telemetry Cards (Zero individual staff clutter)
            const macroCards = InsightEngine.evaluateTeamMacroTelemetry({
              staffList,
              attendance: attendanceLogs,
              tasks,
              reports,
              leaveRequests,
              kudos,
            });

            const formattedMacroInsights = macroCards.map(c => ({
              ...c,
              icon: c.id === 'macro-deployment' ? Users : c.id === 'macro-work-notes' ? Clock : c.id === 'macro-velocity' ? Zap : c.id === 'macro-leave-queue' ? CalendarIcon : Trophy
            }));

            return [{
                isTeam: true,
                fullName: "Team Overview",
                insights: formattedMacroInsights,
                staff: null,
                dailySummary: "",
                weeklySummary: "",
                actionItems: [],
                tacticalInsights: []
            }];
        }

        return selectedIds.map(id => {
            const staff = staffList.find(s => s.id === id);
            if (!staff) return null;
            const now = new Date(), weekStart = startOfWeek(now, { weekStartsOn: 1 });
            const staffLogs = attendanceLogs.filter(l => l.userId === staff.id);
            const staffTasks = tasks.filter(t => t.assignedTo === staff.id);
            const staffReports = reports.filter(r => r.userId === staff.id);
            const weeklyLogs = staffLogs.filter(l => isAfter(parseISO(l.date), weekStart));

            // Real Daily Work Note from daily_reports OR attendance eodReport
            const latestDailyReport = [...staffReports].sort((a, b) => new Date(b.reportDate || b.createdAt || 0).getTime() - new Date(a.reportDate || a.createdAt || 0).getTime())[0];
            const lastReportLog = [...staffLogs].sort((a, b) => b.date.localeCompare(a.date)).find(l => !!l.eodReport);
            const realDailyMemo = latestDailyReport?.accomplishments || lastReportLog?.eodReport || "No daily work note submitted yet for this period.";
            const reportDate = latestDailyReport?.reportDate || lastReportLog?.date;

            // Real Weekly Activity Breakdown
            const weeklyTasksDone = staffTasks.filter(t => t.status === 'ARCHIVED' && isAfter(parseISO(t.createdAt || t.dueDate || ''), weekStart)).length;
            const weeklyReportsDone = staffReports.filter(r => isAfter(parseISO(r.reportDate || r.createdAt || ''), weekStart)).length;
            const weeklyShifts = weeklyLogs.length;
            const weeklyHours = (weeklyLogs.reduce((acc, l) => acc + (l.duration || 0), 0) / 3600).toFixed(1);
            const totalOps = weeklyTasksDone + weeklyReportsDone + weeklyShifts;

            const weeklySummary = totalOps > 0
                ? `Executed ${totalOps} total operation(s) this week (${weeklyShifts} shift(s), ${weeklyHours}h logged, ${weeklyTasksDone} task(s) completed, ${weeklyReportsDone} report(s) filed).`
                : "No operations logged yet for this week.";

            // Personal Tactical Insights
            const tacticalInsights = InsightEngine.generatePersonalInsights(staff, attendanceLogs, tasks, leaveRequests, pulseFeed, nominations, reports)
                .filter(insight => (insight as any).code !== 'BP-07' && insight.title !== 'Long Inactive Period');

            return {
                isTeam: false,
                staff,
                fullName: staff.fullName,
                dailySummary: realDailyMemo,
                lastReportDate: reportDate,
                weeklySummary,
                actionItems: staffTasks.filter(t => t.status === 'AWAITING_REVIEW' || t.priority === 'LEVEL_3').map(t => t.title),
                tacticalInsights,
                insights: []
            };
        }).filter(Boolean);
    }, [selectedIds, isTeamMode, staffList, attendanceLogs, tasks, leaveRequests, pulseFeed, nominations, reports, kudos]);

    return (
      <>
        <div className="bg-black/20 border border-white/5 rounded-[2rem] flex flex-col h-[380px] shadow-2xl overflow-hidden">
          {isAdmin && (
            <div className="w-full border-b border-white/5 bg-secondary/90 backdrop-blur-md z-10 p-3 md:p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-4">
                  <div className="p-2.5 rounded-2xl bg-primary/10 text-primary">
                    <Radar className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-xs md:text-sm font-black text-white uppercase tracking-widest">
                      {isTeamMode ? "Team Overview" : "Personnel Detail"}
                    </h3>
                    <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-tighter opacity-60">
                      {isTeamMode ? 'Organizational Health Mode' : selectedStaffName}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 w-full sm:w-[320px]">
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button variant="outline" className="w-full h-10 md:h-12 rounded-xl bg-black/40 border-white/10 text-xs font-bold uppercase tracking-tight text-white justify-between px-4">
                                <span>{selectedStaffName}</span>
                                <ChevronDown className="w-4 h-4 opacity-50" />
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-80 apple-glass-darker border-white/10 p-2 rounded-2xl" align="end">
                            <div className="space-y-1">
                                <button onClick={() => toggleStaffSelection("TEAM")} className={cn("w-full flex items-center justify-between p-3 rounded-xl transition-all", isTeamMode ? "bg-primary text-white" : "hover:bg-white/5 text-slate-300")}>
                                    <span className="text-xs font-black uppercase">Organizational Summary</span>
                                    {isTeamMode && <Check className="w-4 h-4" />}
                                </button>
                                <div className="h-px bg-white/5 my-2" />
                                <ScrollArea className="h-64">
                                    {displayStaff.length === 0 ? (
                                        <div className="py-10 text-center opacity-20 text-[10px] font-black uppercase">No personnel detected in roster.</div>
                                    ) : displayStaff.map(staff => (
                                        <button key={staff.id} onClick={() => toggleStaffSelection(staff.id)} className={cn("w-full flex items-center justify-between p-3 rounded-xl transition-all group mb-1", (!isTeamMode && selectedIds.includes(staff.id)) ? "bg-white/10 text-primary font-black" : "hover:bg-white/5 text-slate-400")}>
                                            <div className="flex flex-col items-start min-w-0">
                                                <span className="text-xs font-bold uppercase tracking-tight truncate w-full">{staff.fullName}</span>
                                                <div className="flex items-center gap-2 mt-0.5">
                                                    <span className="text-[7px] font-black uppercase px-1.5 py-0.5 rounded-md bg-white/5 text-muted-foreground">{staff.role}</span>
                                                    <span className="text-[8px] font-black uppercase opacity-40 truncate">{staff.departmentName}</span>
                                                </div>
                                            </div>
                                            <div className={cn("w-4 h-4 rounded border flex items-center justify-center transition-all shrink-0", (!isTeamMode && selectedIds.includes(staff.id)) ? "bg-primary border-primary" : "border-white/20 group-hover:border-white/40")}>{(!isTeamMode && selectedIds.includes(staff.id)) && <Check className="w-3 h-3 text-white" />}</div>
                                        </button>
                                    ))}
                                </ScrollArea>
                                <div className="pt-2 border-t border-white/5 mt-2"><p className="text-[8px] font-black uppercase tracking-widest text-center opacity-30">Select personnel to view profile</p></div>
                            </div>
                        </PopoverContent>
                    </Popover>
                </div>
            </div>
          )}

          <div className="flex-1 overflow-x-auto overflow-y-hidden p-4 md:p-6 custom-scrollbar">
            <div className="flex gap-6 h-full min-w-full">
                {intelItems.map((intel: any, idx: number) => (
                    <div key={idx} className={cn(
                        "flex flex-col h-full shrink-0 animate-in fade-in zoom-in-95 duration-500",
                        intelItems.length > 1 ? "w-[400px] bg-black/20 p-4 rounded-3xl border border-white/5 shadow-inner" : "w-full"
                    )}>
                        <div className="flex justify-between items-start mb-2 border-b border-white/5 pb-2">
                            <div>
                                <h2 className={cn("font-black font-headline tracking-tighter uppercase text-white", intelItems.length > 1 ? "text-lg" : "text-xl")}>{intel.fullName}</h2>
                                <div className="flex items-center gap-3 mt-1">
                                    {intel.isTeam && (
                                        <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-[8px] font-black uppercase tracking-widest px-2.5 py-0.5">
                                            Mode: All Units
                                        </Badge>
                                    )}
                                </div>
                            </div>
                            {intelItems.length === 1 && <div className="h-2 w-2 rounded-full bg-primary animate-pulse" />}
                        </div>
                        <div className="space-y-3 flex-grow overflow-hidden">
                            {intel.isTeam ? (
                                <div className="flex flex-col h-full">
                                    <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-2 flex items-center shrink-0">
                                      <Zap className="w-3.5 h-3.5 mr-2" /> Global Organizational Insights ({intel.insights.length})
                                    </h4>
                                    <div className="grid grid-cols-1 gap-2 max-h-[220px] overflow-y-auto custom-scrollbar pr-1">
                                    {intel.insights.length > 0 ? intel.insights.map((insight: any) => (
                                        <div
                                            key={insight.id}
                                            onClick={() => { if (insight.actionType === 'ROUTE') router.push(insight.actionTarget) }}
                                            className={cn(
                                                "flex items-center gap-2.5 p-2.5 rounded-xl border transition-all text-[10px] font-bold cursor-pointer hover:brightness-110 active:scale-[0.99]",
                                                insight.type === 'action' ? "bg-rose-500/10 border-rose-500/20 text-rose-500 hover:bg-rose-500/20" :
                                                insight.type === 'warning' ? "bg-amber-500/10 border-amber-500/20 text-amber-500 hover:bg-amber-500/20" :
                                                insight.type === 'success' ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-500 hover:bg-emerald-500/20" :
                                                "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                                            )}
                                        >
                                            <insight.icon className="w-3.5 h-3.5 shrink-0" />
                                            <span className="truncate">{insight.text}</span>
                                        </div>
                                    )) : <div className="py-10 text-center opacity-20"><Info className="h-8 w-8 mx-auto mb-2" /><p className="text-[10px] font-black uppercase tracking-widest">Awaiting organizational telemetry...</p></div>}
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-4 h-full flex flex-col">
                                    {/* Updated Narrative Insight (Day / Week / Month) */}
                                    {(() => {
                                      const narrative = InsightEngine.generatePersonalNarrative({
                                        userProfile: intel.staff as any,
                                        cycle: staffCycle,
                                        referenceDate: new Date(),
                                        attendance: attendanceLogs || [],
                                        leaveRequests: leaveRequests || [],
                                        reports: reports || [],
                                        tasks: tasks || [],
                                      });
                                      return (
                                        <div className="space-y-2 shrink-0">
                                          <div className="flex items-center justify-between">
                                            <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center">
                                              <TrendingUp className="w-3.5 h-3.5 mr-2" /> {staffCycle} Insight Summary
                                            </h4>
                                            <div className="flex bg-black/40 border border-white/10 rounded-lg p-0.5 gap-0.5">
                                              {(['DAY', 'WEEK', 'MONTH'] as NarrativeCycle[]).map((c) => (
                                                <button
                                                  key={c}
                                                  onClick={() => setStaffCycle(c)}
                                                  className={cn(
                                                    "px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider transition-all",
                                                    staffCycle === c ? "bg-primary text-white" : "text-muted-foreground hover:text-white"
                                                  )}
                                                >
                                                  {c === 'DAY' ? 'D' : c === 'WEEK' ? 'W' : 'M'}
                                                </button>
                                              ))}
                                            </div>
                                          </div>
                                          <div className="bg-black/40 p-3.5 rounded-2xl border border-white/5 space-y-2">
                                            <div className="flex flex-wrap gap-1.5 text-[11px] leading-relaxed text-slate-200">
                                              {(narrative.paragraphs?.[0] || []).slice(0, 3).map((seg, i) => (
                                                <span key={i} className={cn(
                                                  seg.highlightColor === 'emerald' ? "text-emerald-400 font-bold" :
                                                  seg.highlightColor === 'amber' ? "text-amber-400 font-bold" :
                                                  seg.highlightColor === 'rose' ? "text-rose-400 font-bold" : "text-slate-300"
                                                )}>
                                                  {seg.text}
                                                </span>
                                              ))}
                                            </div>
                                            <div className="flex items-center gap-3 pt-1 text-[10px] font-bold text-muted-foreground">
                                              <span className="text-emerald-400">Present: {narrative.stats?.attendedDays ?? 0}/{narrative.stats?.workingDays ?? 0}</span>
                                              <span className="text-amber-400">Late: {narrative.stats?.lateDays ?? 0}</span>
                                              <span className="text-rose-400">Absent: {narrative.stats?.absentDays ?? 0}</span>
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })()}

                                    <div className="space-y-2 shrink-0">
                                      <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-1 flex items-center justify-between">
                                        <div><Clock className="w-3.5 h-3.5 mr-2" /> Daily Work Note</div>
                                        {intel.lastReportDate && (<span className="text-[8px] font-bold text-muted-foreground opacity-40">Filed: {format(parseISO(intel.lastReportDate), 'MMM dd')}</span>)}
                                      </h4>
                                      <p className="text-sm font-medium text-slate-300 leading-relaxed bg-black/40 p-4 rounded-2xl border border-white/5 italic">"{intel.dailySummary}"</p>
                                    </div>

                                    {!intel.isTeam && intelItems.length === 1 && (
                                        <div className="mt-auto pt-3 border-t border-white/5 flex flex-wrap items-center justify-between gap-2">
                                            <Button variant="ghost" size="sm" className="text-[9px] font-black uppercase tracking-widest text-emerald-400 hover:bg-emerald-500/10 gap-1.5 min-h-[36px]" onClick={() => router.push('/reports')}>
                                              View in Team Insights <ChevronRight className="w-3 h-3" />
                                            </Button>
                                            <Button variant="ghost" size="sm" className="text-[9px] font-black uppercase tracking-widest text-primary hover:bg-primary/10 gap-1.5 min-h-[36px]" onClick={() => router.push(`/staff/profile?id=${(intel.staff as any).id}`)}>
                                              View Full Profile <ChevronRight className="w-3 h-3" />
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                ))}
            </div>
          </div>
        </div>

      {activeCalendarStaff && (
          <InsightCalendarModal
              isOpen={!!activeCalendarStaff}
              onClose={() => setActiveCalendarStaff(null)}
              staff={activeCalendarStaff}
              attendanceLogs={attendanceLogs}
              pulseFeed={pulseFeed}
              nominations={nominations}
              leaveRequests={leaveRequests}
          />
      )}
      </>
    )
}
