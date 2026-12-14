import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  Layers,
  Loader2,
  Users,
  Video,
  XCircle,
} from "lucide-react";
import {
  cancelLiveClass,
  cancelLiveClassSession,
  getExpertLiveClassBatches,
  getExpertStudentMemberships,
  rescheduleLiveClass,
  rescheduleLiveClassSession,
  scheduleBatchSession,
  scheduleLiveClass,
  type ExpertLiveClassBatchItem,
  type StudentMembershipItem,
} from "../../../lib/api";
import { getMembershipStatusLabel } from "../../../lib/statusLabels";

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function formatDateShort(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function ExpertLiveClassesTab() {
  const navigate = useNavigate();
  const [batches, setBatches] = useState<ExpertLiveClassBatchItem[]>([]);
  const [memberships, setMemberships] = useState<StudentMembershipItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Schedule modal (batch or solo membership)
  const [scheduleBatchTarget, setScheduleBatchTarget] =
    useState<ExpertLiveClassBatchItem | null>(null);
  const [scheduleTarget, setScheduleTarget] =
    useState<StudentMembershipItem | null>(null);
  const [scheduleDateTime, setScheduleDateTime] = useState("");
  const [scheduleTopic, setScheduleTopic] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Reschedule modal (SFU session or legacy appointment)
  const [rescheduleTarget, setRescheduleTarget] = useState<{
    id: number;
    isSfu: boolean;
    label: string;
    subjectName: string;
    topic?: string | null;
  } | null>(null);
  const [rescheduleDateTime, setRescheduleDateTime] = useState("");
  const [rescheduleTopic, setRescheduleTopic] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [batchList, studentList] = await Promise.all([
        getExpertLiveClassBatches().catch(() => []),
        getExpertStudentMemberships(),
      ]);
      setBatches(batchList);
      setMemberships(studentList);
    } catch (err: any) {
      setError(err?.message || "Failed to load live classes");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!scheduleBatchTarget && !scheduleTarget) || !scheduleDateTime) {
      setModalError("Please select date & start time.");
      return;
    }
    setSubmitting(true);
    setModalError(null);
    try {
      if (scheduleBatchTarget) {
        const res = await scheduleBatchSession(scheduleBatchTarget.id, {
          startAt: new Date(scheduleDateTime).toISOString(),
          topic: scheduleTopic.trim() || undefined,
        });
        setFeedback(res.message || "Batch live class scheduled!");
      } else if (scheduleTarget) {
        await scheduleLiveClass(scheduleTarget.id, {
          startAt: new Date(scheduleDateTime).toISOString(),
          topic: scheduleTopic.trim() || undefined,
        });
        setFeedback("Live class scheduled! Student notified by email & push.");
      }
      setScheduleBatchTarget(null);
      setScheduleTarget(null);
      setScheduleDateTime("");
      setScheduleTopic("");
      await loadAll();
    } catch (err: any) {
      setModalError(err?.message || "Failed to schedule class");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleDateTime) {
      setModalError("Please select new date & time.");
      return;
    }
    setSubmitting(true);
    setModalError(null);
    try {
      if (rescheduleTarget.isSfu) {
        await rescheduleLiveClassSession(rescheduleTarget.id, {
          startAt: new Date(rescheduleDateTime).toISOString(),
          topic: rescheduleTopic.trim() || undefined,
        });
      } else {
        await rescheduleLiveClass(rescheduleTarget.id, {
          startAt: new Date(rescheduleDateTime).toISOString(),
          topic: rescheduleTopic.trim() || undefined,
        });
      }
      setRescheduleTarget(null);
      setRescheduleDateTime("");
      setFeedback("Live class rescheduled! Students notified.");
      await loadAll();
    } catch (err: any) {
      setModalError(err?.message || "Failed to reschedule class");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelSession = async (id: number, isSfu: boolean) => {
    if (!confirm("Cancel this scheduled live class? Weekly quota will be freed.")) {
      return;
    }
    try {
      if (isSfu) {
        await cancelLiveClassSession(id);
      } else {
        await cancelLiveClass(id);
      }
      setFeedback("Live class cancelled and students notified.");
      await loadAll();
    } catch (err: any) {
      setError(err?.message || "Failed to cancel class");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const soloMemberships = memberships.filter((m) => !m.batchId);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-logo-heading flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-primary" />
            Live Class Batches &amp; Students (Multi-User SFU)
          </h2>
          <p className="text-sm text-gray-600">
            Schedule shared LiveKit SFU classrooms for your batches or individual enrollments.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Group Batches / Cohorts */}
      {batches.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-gray-500 flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            Assigned Batches / Cohorts ({batches.length})
          </h3>
          {batches.map((b) => {
            const upcoming = (b.sessions || []).filter(
              (s) => s.status === "SCHEDULED" || s.status === "IN_PROGRESS",
            );
            const past = (b.sessions || []).filter(
              (s) => s.status === "COMPLETED",
            );
            const pct = Math.min(
              100,
              Math.round(
                (b.weeklyProgress.classesThisWeek / Math.max(1, b.classesPerWeek)) *
                  100,
              ),
            );

            return (
              <div
                key={b.id}
                className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-lg font-bold text-gray-900">{b.title}</h4>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-800">
                        {b.specialization?.name}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-800">
                        <Users className="w-3 h-3" />
                        {b.activeStudentCount} / {b.maxStudents} active students
                      </span>
                    </div>
                    <p className="text-sm text-gray-500">
                      {b.plan?.title} • {b.classesPerWeek} classes/week •{" "}
                      {b.classDurationMinutes} mins per session
                    </p>
                    {b.enrollments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {b.enrollments.map((e) => (
                          <span
                            key={e.id}
                            className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium"
                          >
                            {e.user?.name || e.user?.email || "Student"}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {b.isActive && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setScheduleTarget(null);
                        setScheduleBatchTarget(b);
                      }}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
                    >
                      <CalendarClock className="w-4 h-4" />
                      Schedule Batch Class
                    </button>
                  )}
                </div>

                {/* Weekly Quota Progress */}
                <div className="bg-gray-50 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="font-medium text-gray-700 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-primary" />
                      Batch Classes This Week:{" "}
                      <strong>
                        {b.weeklyProgress.classesThisWeek} / {b.classesPerWeek}
                      </strong>
                    </span>
                    <span className="text-gray-500">
                      {b.weeklyProgress.remainingThisWeek} left this week •{" "}
                      {past.length} completed
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-gray-200 overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {upcoming.length > 0 && (
                  <div className="space-y-2">
                    <h5 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                      Upcoming Batch SFU Sessions
                    </h5>
                    <div className="space-y-2.5">
                      {upcoming.map((s) => (
                        <div
                          key={s.id}
                          className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="text-base font-bold tracking-tight text-slate-900">
                              {s.title?.trim() || `Live Class #${s.sessionNumber ?? s.id}`}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-medium text-slate-600">
                              <span className="inline-flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-primary/80 shrink-0" />
                                {formatDateTime(s.startAt)}
                              </span>
                              {(s.liveParticipantCount ?? 0) > 0 && (
                                <span className="px-2 py-0.5 rounded-full text-xs bg-emerald-100 text-emerald-800">
                                  {s.liveParticipantCount} in room
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => navigate(`/live-classes/session/${s.id}`)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer"
                            >
                              <Video className="w-3.5 h-3.5" />
                              Start / Join Classroom
                            </button>
                            {s.status === "SCHEDULED" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setRescheduleTarget({
                                      id: s.id,
                                      isSfu: true,
                                      label: b.title,
                                      subjectName: b.specialization?.name,
                                      topic: s.title,
                                    });
                                    setRescheduleTopic(s.title || "");
                                  }}
                                  className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 text-xs font-medium hover:bg-gray-50 cursor-pointer"
                                >
                                  Reschedule
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCancelSession(s.id, true)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50 cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {past.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <h5 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                      Recent Attendance ({past.length} completed)
                    </h5>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {past.slice(-4).reverse().map((s) => (
                        <div
                          key={s.id}
                          className="rounded-lg border border-gray-100 bg-gray-50/70 px-3 py-2 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-gray-800 truncate">
                              {s.title?.trim() || `Class #${s.sessionNumber ?? s.id}`}
                            </p>
                            <p className="text-gray-500">{formatDateTime(s.startAt)}</p>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold shrink-0">
                            {s.attendedCount ?? 0} attended
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Individual / Unbatched Students */}
      {batches.length === 0 && soloMemberships.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center">
          <GraduationCap className="w-10 h-10 text-gray-400 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-gray-800">
            No live class batches or students yet
          </h3>
          <p className="text-sm text-gray-500 mt-1">
            Batches and enrolled students assigned to you will appear here for scheduling.
          </p>
        </div>
      ) : (
        soloMemberships.length > 0 && (
          <div className="space-y-4">
            {batches.length > 0 && (
              <h3 className="text-sm font-semibold uppercase tracking-wider text-gray-500">
                Individual / Unbatched Students ({soloMemberships.length})
              </h3>
            )}
            {soloMemberships.map((m) => {
              const sfuUpcoming = (m.liveClassSessions || []).filter(
                (s) => s.status === "SCHEDULED" || s.status === "IN_PROGRESS",
              );
              const legacyUpcoming = (m.appointments || []).filter(
                (a) => a.status === "SCHEDULED" || a.status === "IN_PROGRESS",
              );
              const pct = Math.min(
                100,
                Math.round(
                  (m.weeklyProgress.classesThisWeek / Math.max(1, m.classesPerWeek)) *
                    100,
                ),
              );

              return (
                <div
                  key={m.id}
                  className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold text-gray-900">
                          {m.user?.name || "Student"}
                        </h3>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-800">
                          {m.specialization?.name}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            m.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {getMembershipStatusLabel(m.status)}
                        </span>
                      </div>
                      <p className="text-sm text-gray-500 mt-1">
                        {m.plan?.title} • {m.classesPerWeek} classes/week •{" "}
                        {m.classDurationMinutes} mins • Valid{" "}
                        {formatDateShort(m.startDate)} – {formatDateShort(m.endDate)}
                      </p>
                    </div>

                    {m.status === "ACTIVE" && (
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setScheduleBatchTarget(null);
                          setScheduleTarget(m);
                        }}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:opacity-90 shrink-0 cursor-pointer"
                      >
                        <CalendarClock className="w-4 h-4" />
                        Set Class Timing
                      </button>
                    )}
                  </div>

                  <div className="bg-gray-50 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="font-medium text-gray-700 flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-primary" />
                        This Week&apos;s Classes:{" "}
                        <strong>
                          {m.weeklyProgress.classesThisWeek} / {m.classesPerWeek}
                        </strong>
                      </span>
                      <span className="text-gray-500">
                        {m.weeklyProgress.remainingThisWeek} left this week •{" "}
                        {m.weeklyProgress.completedClasses} completed
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-gray-200 overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {(sfuUpcoming.length > 0 || legacyUpcoming.length > 0) && (
                    <div className="space-y-2.5">
                      {sfuUpcoming.map((s) => (
                        <div
                          key={`sfu-${s.id}`}
                          className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="text-base font-bold text-slate-900">
                              {s.title?.trim() || "Live Class (SFU)"}
                            </div>
                            <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-600">
                              <Clock className="w-3.5 h-3.5 text-primary/80" />
                              <span>{formatDateTime(s.startAt)}</span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => navigate(`/live-classes/session/${s.id}`)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer"
                            >
                              <Video className="w-3.5 h-3.5" />
                              Join Classroom
                            </button>
                            {s.status === "SCHEDULED" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setRescheduleTarget({
                                      id: s.id,
                                      isSfu: true,
                                      label: m.user?.name || "Student",
                                      subjectName: m.specialization?.name,
                                      topic: s.title,
                                    });
                                    setRescheduleTopic(s.title || "");
                                  }}
                                  className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 text-xs font-medium cursor-pointer"
                                >
                                  Reschedule
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCancelSession(s.id, true)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-medium cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}

                      {legacyUpcoming.map((apt) => (
                        <div
                          key={`apt-${apt.id}`}
                          className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="text-base font-bold text-slate-900">
                              {apt.userConcern?.trim() || "Live Class"}
                            </div>
                            <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-600">
                              <Clock className="w-3.5 h-3.5 text-primary/80" />
                              <span>{formatDateTime(apt.startAt)}</span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => navigate(`/appointments/${apt.id}/video`)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer"
                            >
                              <Video className="w-3.5 h-3.5" />
                              Join Class
                            </button>
                            {apt.status === "SCHEDULED" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setRescheduleTarget({
                                      id: apt.id,
                                      isSfu: false,
                                      label: m.user?.name || "Student",
                                      subjectName: m.specialization?.name,
                                      topic: apt.userConcern,
                                    });
                                    setRescheduleTopic(apt.userConcern || "");
                                  }}
                                  className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 text-xs font-medium cursor-pointer"
                                >
                                  Reschedule
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCancelSession(apt.id, false)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-medium cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Schedule Modal */}
      {(scheduleBatchTarget || scheduleTarget) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-gray-900">
              {scheduleBatchTarget
                ? `Schedule Batch Class: ${scheduleBatchTarget.title}`
                : "Set Live Class Timing"}
            </h3>
            <p className="text-sm text-gray-600">
              {scheduleBatchTarget
                ? `${scheduleBatchTarget.activeStudentCount} active student(s) • ${scheduleBatchTarget.specialization?.name} (${scheduleBatchTarget.classDurationMinutes} mins)`
                : `${scheduleTarget?.user?.name} — ${scheduleTarget?.specialization?.name} (${scheduleTarget?.classDurationMinutes} mins)`}
            </p>
            <form onSubmit={handleSchedule} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Pick Date &amp; Start Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={scheduleDateTime}
                  onChange={(e) => setScheduleDateTime(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Class Topic (optional)
                </label>
                <input
                  type="text"
                  value={scheduleTopic}
                  onChange={(e) => setScheduleTopic(e.target.value)}
                  placeholder="e.g., Chapter 4 Problem Solving"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
                />
              </div>
              {modalError && (
                <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">
                  {modalError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setScheduleBatchTarget(null);
                    setScheduleTarget(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Schedule &amp; Notify
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-gray-900">
              Reschedule Live Class
            </h3>
            <p className="text-sm text-gray-600">
              {rescheduleTarget.label} — {rescheduleTarget.subjectName}
            </p>
            <form onSubmit={handleReschedule} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  New Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={rescheduleDateTime}
                  onChange={(e) => setRescheduleDateTime(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Topic (optional)
                </label>
                <input
                  type="text"
                  value={rescheduleTopic}
                  onChange={(e) => setRescheduleTopic(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
                />
              </div>
              {modalError && (
                <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">
                  {modalError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save New Time
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
