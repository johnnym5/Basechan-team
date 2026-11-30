"use client"

import React, { useState, useMemo } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { DateScopePicker, type ViewScope } from "../shared/DateScopePicker"
import { Activity, Trophy, Download, FileSpreadsheet, Loader2, FileText, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OperationalHealthView } from "./views/OperationalHealthView"
import { RecognitionCultureView } from "./views/RecognitionCultureView"
import { ManagementTools } from "./views/ManagementTools"
import { GroupInsightsPanel } from "./GroupInsightsPanel"
import { SubmitDailyReport } from "./SubmitDailyReport"
import { MyDailyReports } from "./MyDailyReports"
import { MyBriefingDashboard } from "./MyBriefingDashboard"
import type { UserProfile, Attendance, Task, LeaveRequest, Nomination, PulseCheck, DailyReport } from "@/lib/types"
import { usePermissions } from "@/hooks/usePermissions"

interface TeamInsightHubProps {
    userProfile: UserProfile;
    staffList: UserProfile[];
    attendanceLogs: Attendance[];
    tasks: Task[];
    leaveRequests: LeaveRequest[];
    reportsData: DailyReport[];
    nominations: Nomination[];
    pulseFeed: PulseCheck[];
    onExport: () => void;
    onSubmitNomination: (payload: any) => void;
    isExporting?: boolean;
}

/**
 * Unified Team Insight Hub.
 * Merges Operational Analytics and Cultural Recognition into a high-fidelity tabbed interface.
 */
export function TeamInsightHub({
    userProfile,
    staffList,
    attendanceLogs,
    tasks,
    leaveRequests,
    reportsData,
    nominations,
    pulseFeed,
    onExport,
    onSubmitNomination,
    isExporting = false
}: TeamInsightHubProps) {
  const permissions = usePermissions(userProfile)
  const isAdmin = permissions.canManageStaff || permissions.canManageCompany

  // 1. Master Time Filter controls ALL tabs
  const [activeDate, setActiveDate] = useState<Date>(new Date())
  const [activeScope, setActiveScope] = useState<ViewScope>('WEEK')

  // Compatible state for children that still expect TimeFilterState
  const timeFilter = useMemo(() => ({
    mode: activeScope as any,
    referenceDate: activeDate,
  }), [activeDate, activeScope])

  const [activeTab, setActiveTab] = useState("operations")
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([])

  // Derived logged dates for the calendar heatmap
  const loggedDates = useMemo(() => {
    const dates = new Set(attendanceLogs.map(l => l.date))
    return Array.from(dates)
  }, [attendanceLogs])

  // Dynamic initialization for comparison roster
  React.useEffect(() => {
    if (staffList.length > 0 && selectedStaffIds.length === 0) {
        setSelectedStaffIds(staffList.map(s => s.id));
    }
  }, [staffList, selectedStaffIds.length]);

  return (
    <div className="flex flex-col gap-6 h-full animate-in fade-in duration-500 overflow-x-hidden">

      {/* ROW 1: MASTER CONTROLS */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-card/40 backdrop-blur-xl p-6 rounded-[2rem] border border-white/5 shadow-2xl relative overflow-hidden group">
        <div className="absolute top-0 right-0 p-8 opacity-5 group-hover:opacity-10 transition-opacity">
            <Trophy className="w-32 h-32 text-primary" />
        </div>

        <div className="relative z-10">
            <div className="flex items-center gap-3 mb-2">
                <div className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                <h2 className="text-xl font-black uppercase tracking-[0.3em] text-white font-headline">Operations Hub</h2>
            </div>
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest opacity-60 ml-5">Unified Tactical & Cultural Intelligence</p>
        </div>

        <div className="flex flex-wrap gap-3 relative z-10">
          <div className="flex flex-col gap-1.5">
              <span className="text-[9px] font-black uppercase tracking-widest text-primary ml-1 opacity-50 text-right mr-2">Cycle Control</span>
              <DateScopePicker
                activeDate={activeDate}
                activeScope={activeScope}
                onDateChange={setActiveDate}
                onScopeChange={setActiveScope}
                loggedDates={loggedDates}
              />
          </div>

          <Button
            variant="outline"
            onClick={onExport}
            disabled={isExporting}
            className="rounded-xl h-11 px-6 font-black uppercase text-[10px] tracking-widest border-primary/20 hover:bg-primary/10 hover:border-primary transition-all self-end shadow-xl shadow-primary/10"
          >
            {isExporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileSpreadsheet className="w-4 h-4 mr-2 text-primary" />}
            Export Intelligence
          </Button>
        </div>
      </div>

      {/* ROW 2: THE INNER NAVIGATION */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full flex-1 flex flex-col">

        <div className="w-full overflow-x-auto no-scrollbar mb-6 shrink-0">
            <TabsList className="bg-secondary/20 rounded-2xl p-1 w-fit border border-white/5 flex gap-1">
                {isAdmin ? (
                    <>
                        <TabsTrigger value="operations" className="rounded-xl px-6 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-background transition-all">
                            <Activity className="w-4 h-4 mr-2 text-primary" /> Operational Health
                        </TabsTrigger>
                        <TabsTrigger value="culture" className="rounded-xl px-6 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-background transition-all">
                            <Trophy className="w-4 h-4 mr-2 text-amber-500" /> Recognition & Culture
                        </TabsTrigger>
                        <TabsTrigger value="management" className="rounded-xl px-6 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-background transition-all">
                            <Zap className="w-4 h-4 mr-2 text-purple-500" /> Management
                        </TabsTrigger>
                    </>
                ) : (
                    <>
                        <TabsTrigger value="submit" className="rounded-xl px-6 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-background transition-all">
                            <FileText className="w-4 h-4 mr-2 text-primary" /> Submit Report
                        </TabsTrigger>
                        <TabsTrigger value="culture" className="rounded-xl px-6 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-background transition-all">
                            <Trophy className="w-4 h-4 mr-2 text-amber-500" /> Recognition Hub
                        </TabsTrigger>
                        <TabsTrigger value="personal" className="rounded-xl px-6 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-background transition-all">
                            <Zap className="w-4 h-4 mr-2 text-amber-500" /> Personal Insight
                        </TabsTrigger>
                        <TabsTrigger value="operations" className="rounded-xl px-6 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-background transition-all">
                            <Activity className="w-4 h-4 mr-2 text-primary" /> My Performance
                        </TabsTrigger>
                    </>
                )}
            </TabsList>
        </div>

        {/* TAB 1: OPERATIONS (Shared but filtered) */}
        <TabsContent value="operations" className="mt-0 flex-1 focus-visible:outline-none">
          <OperationalHealthView
            timeFilter={timeFilter}
            staffList={staffList}
            attendanceLogs={attendanceLogs}
            tasks={tasks}
            leaveRequests={leaveRequests}
            pulseFeed={pulseFeed}
            selectedStaffIds={selectedStaffIds}
          />
        </TabsContent>

        {/* TAB 2: CULTURE (Shared) */}
        <TabsContent value="culture" className="mt-0 flex-1 focus-visible:outline-none">
          <RecognitionCultureView
            timeFilter={timeFilter}
            staffList={staffList}
            nominations={nominations}
            currentUser={userProfile}
            onSubmitNomination={onSubmitNomination}
            selectedStaffIds={selectedStaffIds}
          />
        </TabsContent>

        {/* TAB 3: MANAGEMENT (Admins only) */}
        {isAdmin && (
            <TabsContent value="management" className="mt-0 flex-1 focus-visible:outline-none space-y-8 animate-in fade-in duration-500">
                <GroupInsightsPanel
                    staffList={staffList}
                    attendanceLogs={attendanceLogs}
                    tasks={tasks}
                    leaveRequests={leaveRequests}
                    reportsData={reportsData}
                    referenceDate={activeDate}
                />
                <ManagementTools
                    currentUser={userProfile}
                    staffList={staffList}
                />
            </TabsContent>
        )}

        {/* STAFF-ONLY TABS */}
        {!isAdmin && (
            <>
                <TabsContent value="submit" className="mt-0 flex-1 focus-visible:outline-none space-y-8">
                    <SubmitDailyReport userProfile={userProfile} />
                    <MyDailyReports userProfile={userProfile} />
                </TabsContent>
                <TabsContent value="personal" className="mt-0 flex-1 focus-visible:outline-none">
                    <MyBriefingDashboard
                        userProfile={userProfile}
                        staffList={staffList}
                        attendanceLogs={attendanceLogs}
                        tasks={tasks}
                        leaveRequests={leaveRequests}
                        reports={reportsData}
                        nominations={nominations}
                    />
                </TabsContent>
            </>
        )}

      </Tabs>

    </div>
  )
}
