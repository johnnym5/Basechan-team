import { useMemo } from 'react'
import { startOfWeek, endOfWeek, startOfMonth, endOfMonth, isWithinInterval, parseISO, format, eachDayOfInterval, isWeekend, isAfter, startOfDay, differenceInMinutes } from 'date-fns'

export type RecapMode = 'WEEKLY' | 'MONTHLY'

export function useRecapSummary(
  userId: string,
  mode: RecapMode,
  targetDate: Date,
  attendanceLogs: any[],
  tasks: any[],
  reports: any[],
  leaveRequests: any[]
) {
  return useMemo(() => {
    // 1. Determine Date Boundaries based on mode
    const dateInterval = mode === 'WEEKLY'
      ? { start: startOfWeek(targetDate, { weekStartsOn: 1 }), end: endOfWeek(targetDate, { weekStartsOn: 1 }) }
      : { start: startOfMonth(targetDate), end: endOfMonth(targetDate) }

    const isDateInInterval = (dateStr: string) => {
      try {
        const date = parseISO(dateStr)
        return isWithinInterval(date, dateInterval)
      } catch {
        return false
      }
    }

    // 2. Filter Attendance Logs & Compute Accurate Working-Day Absences
    const periodLogs = attendanceLogs.filter(log => log.userId === userId && isDateInInterval(log.date))

    // Count unique dates present (avoid double-counting multiple shifts in one day)
    const presentDates = new Set(periodLogs.filter(l => l.clockIn).map(l => l.date))
    const daysPresent = presentDates.size

    // Count late arrivals: either explicit LATE remark OR clock-in > 09:15 AM
    const lateDates = new Set<string>()
    periodLogs.forEach(l => {
      if (!l.clockIn) return
      let isLate = !!l.remarks?.includes('LATE')
      if (!isLate) {
        try {
          const ci = parseISO(l.clockIn)
          const expected = new Date(ci)
          expected.setHours(9, 15, 0, 0)
          if (differenceInMinutes(ci, expected) > 15) isLate = true
        } catch {}
      }
      if (isLate) lateDates.add(l.date)
    })
    const lateCount = lateDates.size

    // Compute true absences: working days up to today minus (present days + approved leave days)
    const today = startOfDay(new Date())
    const allDays = eachDayOfInterval(dateInterval).filter(d => !isWeekend(d) && !isAfter(startOfDay(d), today))
    const approvedLeaves = leaveRequests.filter(l => l.userId === userId && l.status === 'APPROVED')
    let absentCount = 0
    allDays.forEach(d => {
      const dateStr = format(d, 'yyyy-MM-dd')
      if (presentDates.has(dateStr)) return
      const onLeave = approvedLeaves.some(l => {
        try {
          return isWithinInterval(startOfDay(d), { start: startOfDay(parseISO(l.startDate)), end: startOfDay(parseISO(l.endDate)) })
        } catch {
          return false
        }
      })
      if (!onLeave) absentCount++
    })

    // 3. Average Clock-In / Clock-Out
    const calcAvgTime = (key: 'clockIn' | 'clockOut') => {
      const validTimes = periodLogs
        .map(l => l[key])
        .filter(Boolean)
        .map(isoStr => {
          const date = parseISO(isoStr!)
          return date.getHours() * 60 + date.getMinutes()
        })

      if (!validTimes.length) return "N/A"
      const avgMins = Math.round(validTimes.reduce((a, b) => a + b, 0) / validTimes.length)
      const hrs = Math.floor(avgMins / 60)
      const mins = avgMins % 60
      const date = new Date()
      date.setHours(hrs)
      date.setMinutes(mins)
      return format(date, 'hh:mm a')
    }

    // 4. Completed Tasks
    // Using status ARCHIVED as the "Completed" status
    const completedTasksCount = tasks.filter(t =>
      t.assignedTo === userId && t.status === 'ARCHIVED' && t.createdAt && isDateInInterval(t.createdAt)
    ).length

    // 5. Leave Summary
    const periodLeaves = leaveRequests.filter(l =>
      l.userId === userId && l.status === 'APPROVED' && (isDateInInterval(l.startDate) || isDateInInterval(l.endDate))
    )
    const leaveDaysCount = periodLeaves.reduce((acc, curr) => acc + (curr.totalDays || 1), 0)

    // 6. EOD Reports List
    // We combine reports from the separate collection and embedded attendance reports
    const embeddedReports = periodLogs
      .filter(l => !!l.eodReport)
      .map(l => ({
          id: l.id,
          date: l.date,
          content: l.eodReport,
          workload: l.remarks?.join(', ')
      }));

    const collectionReports = reports
      .filter(r => r.userId === userId && isDateInInterval(r.reportDate || r.date))
      .map(r => ({
          id: r.id,
          date: r.reportDate || r.date,
          content: r.content || r.accomplishments,
          workload: r.pulse || ''
      }));

    // Simple deduplication by date if needed, or just combine
    const combinedReports = [...collectionReports, ...embeddedReports]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return {
      dateInterval,
      daysPresent,
      lateCount,
      absentCount,
      avgClockIn: calcAvgTime('clockIn'),
      avgClockOut: calcAvgTime('clockOut'),
      completedTasksCount,
      leaveSummary: leaveDaysCount === 0 ? "No leave taken during this period" : `${leaveDaysCount} day(s) approved leave`,
      reports: combinedReports
    }
  }, [userId, mode, targetDate, attendanceLogs, tasks, reports, leaveRequests])
}
