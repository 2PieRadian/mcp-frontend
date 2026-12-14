import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Layout from "../components/Layout";
import { useAuth } from "../context/AuthContext";
import { openRazorpayCheckout } from "../lib/razorpay";
import { loginPathWithRedirect } from "../lib/loginRedirect";
import {
  getMyMemberships,
  getPublicMembershipPlans,
  initiateMembershipPurchase,
  verifyMembershipPurchase,
  type PublicMembershipPlan,
  type StudentMembershipItem,
} from "../lib/api";
import {
  getAppointmentStatusLabel,
  getMembershipStatusLabel,
} from "../lib/statusLabels";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

function getErrorMessage(err: unknown, fallback: string) {
  if (err instanceof Error && err.message) return err.message;
  if (
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as { message?: unknown }).message === "string"
  ) {
    return (err as { message: string }).message;
  }
  return fallback;
}

function formatShortDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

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

function getMediumLabel(medium: PublicMembershipPlan["communicationMedium"]) {
  switch (medium) {
    case "CALL":
      return "Live Voice Sessions";
    case "CHAT":
      return "Guided Live Chat";
    case "VIDEO":
    default:
      return "HD Interactive Video Classroom";
  }
}

function getClassStatusTextStyle(status: string): {
  label: string;
  className: string;
} {
  const label = getAppointmentStatusLabel(status);
  switch (status) {
    case "SCHEDULED":
      return {
        label,
        className: "text-amber-700",
      };
    case "IN_PROGRESS":
      return {
        label,
        className: "text-sky-700",
      };
    case "COMPLETED":
      return {
        label,
        className: "text-emerald-700",
      };
    case "NO_SHOW":
      return {
        label,
        className: "text-orange-700",
      };
    case "CANCELLED":
    default:
      return {
        label,
        className: "text-muted-foreground",
      };
  }
}

export default function LiveClasses() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<"browse" | "my">(user ? "my" : "browse");
  const [plans, setPlans] = useState<PublicMembershipPlan[]>([]);
  const [myMemberships, setMyMemberships] = useState<StudentMembershipItem[]>(
    [],
  );
  const [selectedMembershipId, setSelectedMembershipId] = useState<
    number | null
  >(null);
  const [classFilter, setClassFilter] = useState<
    "upcoming" | "all" | "completed"
  >("upcoming");
  const [selectedSubject, setSelectedSubject] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Enroll Modal
  const [checkoutPlan, setCheckoutPlan] = useState<PublicMembershipPlan | null>(
    null,
  );
  const [selectedExpertId, setSelectedExpertId] = useState<string>("AUTO");
  const [studentNotes, setStudentNotes] = useState("");
  const [enrolling, setEnrolling] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [plansRes, myRes] = await Promise.all([
        getPublicMembershipPlans(),
        user ? getMyMemberships().catch(() => []) : Promise.resolve([]),
      ]);
      setPlans(plansRes);
      setMyMemberships(myRes);
      if (user && myRes.length === 0) {
        setTab("browse");
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Failed to load live class plans"));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const subjects = useMemo(() => {
    const map = new Map<number, string>();
    plans.forEach((p) => {
      if (p.specialization) {
        map.set(p.specialization.id, p.specialization.name);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [plans]);

  const filteredPlans = useMemo(() => {
    if (selectedSubject === "ALL") return plans;
    return plans.filter((p) => String(p.specializationId) === selectedSubject);
  }, [plans, selectedSubject]);

  const selectedMembership = useMemo(
    () => myMemberships.find((m) => m.id === selectedMembershipId) ?? null,
    [myMemberships, selectedMembershipId],
  );

  const activeEnrollmentByPlanId = useMemo(() => {
    const map = new Map<number, StudentMembershipItem>();
    const now = Date.now();
    for (const m of myMemberships) {
      const planId = m.planId ?? m.plan?.id;
      if (!planId) continue;
      const endMs = new Date(m.endDate).getTime();
      const isActive =
        m.status === "ACTIVE" && (Number.isNaN(endMs) || endMs >= now);
      if ((isActive || m.status === "PAUSED") && !map.has(planId)) {
        map.set(planId, m);
      }
    }
    return map;
  }, [myMemberships]);

  const scrollToWorkspace = (targetTab: "browse" | "my") => {
    setTab(targetTab);
    setSelectedMembershipId(null);
    const el = document.getElementById("live-classes-workspace");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleOpenEnroll = (plan: PublicMembershipPlan) => {
    const enrolled = activeEnrollmentByPlanId.get(plan.id);
    if (enrolled) {
      setSelectedMembershipId(enrolled.id);
      setClassFilter("upcoming");
      setTab("my");
      return;
    }
    if (!user) {
      navigate(loginPathWithRedirect("/live-classes", ""));
      return;
    }
    setCheckoutPlan(plan);
    setSelectedExpertId(
      plan.eligibleExperts?.[0] ? String(plan.eligibleExperts[0].id) : "AUTO",
    );
    setStudentNotes("");
  };

  const handleConfirmEnroll = async () => {
    if (!checkoutPlan) return;
    setEnrolling(true);
    setError(null);
    try {
      const expertId =
        selectedExpertId === "AUTO" ? null : Number(selectedExpertId);
      const init = await initiateMembershipPurchase({
        planId: checkoutPlan.id,
        expertId,
        notes: studentNotes.trim() || undefined,
      });

      if (!init.requiresPayment) {
        setCheckoutPlan(null);
        setToastMsg("Membership activated! Check My Memberships.");
        setTab("my");
        await loadData();
        return;
      }

      const key =
        init.keyId ||
        (import.meta.env.VITE_RAZORPAY_KEY_ID as string | undefined);
      if (!key || !init.orderId) {
        throw new Error("Razorpay configuration missing");
      }

      await openRazorpayCheckout({
        key,
        amount:
          init.amountInPaise || (init.amount || checkoutPlan.price) * 100,
        currency: init.currency || "INR",
        order_id: init.orderId,
        name: "MindCurePath Live 1:1 Classes",
        description: `${checkoutPlan.title} (${checkoutPlan.durationLabel})`,
        handler: async (rzpRes) => {
          try {
            await verifyMembershipPurchase({
              razorpay_order_id: rzpRes.razorpay_order_id,
              razorpay_payment_id: rzpRes.razorpay_payment_id,
              razorpay_signature: rzpRes.razorpay_signature,
            });
            setCheckoutPlan(null);
            setToastMsg("Payment successful! Your 1:1 membership is active.");
            setTab("my");
            await loadData();
          } catch (verifyErr: unknown) {
            setError(
              getErrorMessage(verifyErr, "Payment verification failed"),
            );
          }
        },
        modal: {
          ondismiss: () => setEnrolling(false),
        },
      });
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Failed to start enrollment"));
    } finally {
      setEnrolling(false);
    }
  };

  return (
    <Layout>
      {/* Hero Section */}
      <div className="bg-gradient-to-b from-teal-50/60 via-background to-background border-b border-border/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-3">
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-foreground leading-[1.12]">
                  Learn Live with Subject Experts.{" "}
                  <span className="text-primary">Built for Real Mastery.</span>
                </h1>
                <p className="text-base sm:text-lg text-muted-foreground leading-relaxed max-w-2xl">
                  Get dedicated live instruction tailored to your pace and
                  goals. Pick a monthly, 3-month, 6-month, or yearly membership
                  and learn directly inside our interactive HD classroom.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  size="lg"
                  className="h-11 px-6 text-sm font-semibold shadow-sm cursor-pointer"
                  onClick={() => scrollToWorkspace("browse")}
                >
                  Explore Live Plans
                </Button>

                {!user ? (
                  <Button
                    variant="outline"
                    size="lg"
                    className="h-11 px-5 text-sm font-semibold cursor-pointer bg-background"
                    onClick={() =>
                      navigate(loginPathWithRedirect("/live-classes", ""))
                    }
                  >
                    Sign In to Enroll
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="lg"
                    className="h-11 px-5 text-sm font-semibold cursor-pointer bg-background"
                    onClick={() => scrollToWorkspace("my")}
                  >
                    My Memberships ({myMemberships.length})
                  </Button>
                )}
              </div>
            </div>

            {/* Right Hero Showcase Card */}
            <div className="lg:col-span-5">
              <Card className="[--card-spacing:--spacing(6)] border border-primary/15 shadow-lg bg-card/95 backdrop-blur">
                <CardHeader>
                  <CardTitle className="text-xl font-bold">
                    Everything Included in Your Membership
                  </CardTitle>
                  <CardDescription>
                    Designed for consistent learning, accountability, and direct
                    mentor guidance.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">
                      Credential-Verified Instruction
                    </p>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      Every educator is reviewed for qualifications and teaching
                      expertise before going live.
                    </p>
                  </div>

                  <Separator />

                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">
                      In-Browser HD Live Classroom
                    </p>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      Interactive video, screen sharing, and real-time chat with
                      one-click joining.
                    </p>
                  </div>

                  <Separator />

                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">
                      Flexible Weekly Cadence
                    </p>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      Share your preferred timings at checkout and track every
                      scheduled and completed class.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>

      {/* Main Workspace Below Hero: Browse Plans & My Memberships */}
      <div
        id="live-classes-workspace"
        className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8"
      >
        <Tabs
          value={tab}
          onValueChange={(value) => {
            setTab(value as "browse" | "my");
            setSelectedMembershipId(null);
          }}
          className="space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {tab === "browse"
                  ? "Choose Your Live Class Membership"
                  : "Your Live Class Memberships"}
              </h2>
              <p className="text-sm text-muted-foreground">
                {tab === "browse"
                  ? "Filter by subject, compare plans, and enroll in seconds."
                  : "Access your active plans, weekly progress, and upcoming live sessions."}
              </p>
            </div>

            <TabsList className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto h-10 p-1">
              <TabsTrigger
                value="browse"
                className="px-4 py-1.5 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                Browse Plans
              </TabsTrigger>
              <TabsTrigger
                value="my"
                className="px-4 py-1.5 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                My Memberships{user ? ` (${myMemberships.length})` : ""}
              </TabsTrigger>
            </TabsList>
          </div>

          {toastMsg && (
            <Alert className="border-emerald-200 bg-emerald-50/70 text-emerald-900 p-4">
              <AlertTitle>Success</AlertTitle>
              <AlertDescription className="text-emerald-800">
                {toastMsg}
              </AlertDescription>
              <AlertAction>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                  onClick={() => setToastMsg(null)}
                >
                  Dismiss
                </Button>
              </AlertAction>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive" className="p-4">
              <AlertTitle>Something went wrong</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {/* BROWSE PLANS TAB */}
          <TabsContent value="browse" className="space-y-6 mt-0">
            {loading ? (
              <div className="space-y-6">
                <div className="flex flex-wrap gap-2">
                  <Skeleton className="h-8 w-28 rounded-full" />
                  <Skeleton className="h-8 w-32 rounded-full" />
                  <Skeleton className="h-8 w-24 rounded-full" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3].map((i) => (
                    <Card
                      key={i}
                      className="[--card-spacing:--spacing(6)] space-y-4"
                    >
                      <CardHeader>
                        <div className="flex justify-between">
                          <Skeleton className="h-4 w-24" />
                          <Skeleton className="h-4 w-16" />
                        </div>
                        <Skeleton className="h-6 w-3/4 mt-2" />
                        <Skeleton className="h-4 w-full mt-1" />
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <Skeleton className="h-9 w-1/2" />
                        <Separator />
                        <div className="space-y-2">
                          <Skeleton className="h-4 w-5/6" />
                          <Skeleton className="h-4 w-4/6" />
                          <Skeleton className="h-4 w-3/4" />
                        </div>
                      </CardContent>
                      <CardFooter>
                        <Skeleton className="h-10 w-full rounded-lg" />
                      </CardFooter>
                    </Card>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {subjects.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant={selectedSubject === "ALL" ? "default" : "outline"}
                      size="sm"
                      className="rounded-full h-8 px-4 text-xs sm:text-sm cursor-pointer"
                      onClick={() => setSelectedSubject("ALL")}
                    >
                      All Subjects ({plans.length})
                    </Button>
                    {subjects.map((s) => {
                      const count = plans.filter(
                        (p) => p.specializationId === s.id,
                      ).length;
                      return (
                        <Button
                          key={s.id}
                          variant={
                            selectedSubject === String(s.id)
                              ? "default"
                              : "outline"
                          }
                          size="sm"
                          className="rounded-full h-8 px-4 text-xs sm:text-sm cursor-pointer"
                          onClick={() => setSelectedSubject(String(s.id))}
                        >
                          {s.name} ({count})
                        </Button>
                      );
                    })}
                  </div>
                )}

                {filteredPlans.length === 0 ? (
                  <Card className="[--card-spacing:--spacing(8)] text-center">
                    <CardContent className="space-y-2">
                      <p className="text-base font-semibold text-foreground">
                        No membership plans available yet
                      </p>
                      <p className="text-sm text-muted-foreground">
                        No live class plans match this subject right now. Check
                        back soon or switch to All Subjects.
                      </p>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredPlans.map((plan) => {
                      const enrolledMembership = activeEnrollmentByPlanId.get(
                        plan.id,
                      );
                      const approxSessions =
                        plan.durationDays >= 7 && plan.classesPerWeek > 0
                          ? Math.max(
                              1,
                              Math.round(
                                (plan.durationDays / 7) * plan.classesPerWeek,
                              ),
                            )
                          : null;
                      const perSessionPrice =
                        approxSessions && plan.price > 0
                          ? Math.round(plan.price / approxSessions)
                          : null;

                      return (
                        <Card
                          key={plan.id}
                          className="[--card-spacing:--spacing(6)] flex flex-col justify-between border border-border/80 shadow-sm hover:shadow-md hover:border-primary/30 transition-all"
                        >
                          <CardHeader className="space-y-3 pb-0">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-primary truncate max-w-[65%]">
                                {plan.specialization?.name}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                {enrolledMembership && (
                                  <span className="font-semibold text-emerald-700">
                                    {enrolledMembership.status === "PAUSED"
                                      ? "Paused"
                                      : "Enrolled"}
                                  </span>
                                )}
                                <span className="font-medium text-muted-foreground">
                                  {plan.durationLabel}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <CardTitle className="text-xl font-bold leading-snug">
                                {plan.title}
                              </CardTitle>
                              {plan.description && (
                                <CardDescription className="leading-relaxed line-clamp-3">
                                  {plan.description}
                                </CardDescription>
                              )}
                            </div>
                          </CardHeader>

                          <CardContent className="space-y-4 flex-1">
                            {!enrolledMembership && (
                              <div className="space-y-1">
                                <div className="flex items-baseline gap-1.5">
                                  <span className="text-3xl font-extrabold tracking-tight text-foreground">
                                    {plan.price > 0
                                      ? `₹${plan.price.toLocaleString("en-IN")}`
                                      : "Free"}
                                  </span>
                                  <span className="text-xs sm:text-sm font-medium text-muted-foreground">
                                    / {plan.durationLabel}
                                  </span>
                                </div>
                                {approxSessions !== null &&
                                  perSessionPrice !== null && (
                                    <p className="text-xs font-medium text-primary">
                                      ~{approxSessions} live sessions · approx.{" "}
                                      ₹{perSessionPrice.toLocaleString("en-IN")}
                                      /class
                                    </p>
                                  )}
                              </div>
                            )}

                            <Separator />

                            <ul className="space-y-2.5 text-sm text-foreground/85 list-disc pl-4">
                              <li>
                                <strong>{plan.classesPerWeek}</strong> live
                                interactive{" "}
                                {plan.classesPerWeek === 1
                                  ? "class"
                                  : "classes"}{" "}
                                per week
                              </li>
                              <li>
                                <strong>
                                  {plan.classDurationMinutes} mins
                                </strong>{" "}
                                per session
                              </li>
                              <li>
                                {plan.maxStudentsPerBatch &&
                                plan.maxStudentsPerBatch > 1
                                  ? `Small batch (up to ${plan.maxStudentsPerBatch} learners)`
                                  : "Dedicated 1-on-1 personal coaching"}
                              </li>
                              <li>
                                {getMediumLabel(plan.communicationMedium)}
                              </li>
                              <li>
                                Flexible days scheduled by your teacher
                              </li>
                            </ul>
                          </CardContent>

                          <CardFooter className="flex-col gap-2 py-5 bg-muted/30">
                            {enrolledMembership ? (
                              <Button
                                className="w-full h-10 font-semibold cursor-pointer"
                                onClick={() => {
                                  setSelectedMembershipId(
                                    enrolledMembership.id,
                                  );
                                  setClassFilter("upcoming");
                                  setTab("my");
                                }}
                              >
                                Go to Course
                              </Button>
                            ) : (
                              <>
                                <Button
                                  className="w-full h-10 font-semibold cursor-pointer"
                                  onClick={() => handleOpenEnroll(plan)}
                                >
                                  Enroll Now
                                </Button>
                                {!user && (
                                  <p className="text-[11px] text-muted-foreground text-center">
                                    Sign in to pick your teacher &amp; complete
                                    enrollment
                                  </p>
                                )}
                              </>
                            )}
                          </CardFooter>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* MY MEMBERSHIPS TAB */}
          <TabsContent value="my" className="mt-0">
            {!user ? (
              <Card className="[--card-spacing:--spacing(8)] text-center">
                <CardContent className="max-w-md mx-auto space-y-4">
                  <div className="space-y-1.5">
                    <h3 className="text-lg font-bold text-foreground">
                      Sign in to view your memberships
                    </h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      Once signed in, you can track weekly class goals, see your
                      assigned teacher, and join live video sessions in one
                      click.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                    <Button
                      className="w-full sm:w-auto cursor-pointer"
                      onClick={() =>
                        navigate(loginPathWithRedirect("/live-classes", ""))
                      }
                    >
                      Sign In to Continue
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full sm:w-auto cursor-pointer"
                      onClick={() => setTab("browse")}
                    >
                      Browse Membership Plans
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : loading ? (
              <div className="space-y-4">
                {[1, 2].map((i) => (
                  <Card
                    key={i}
                    className="[--card-spacing:--spacing(6)] space-y-4"
                  >
                    <CardHeader>
                      <Skeleton className="h-6 w-1/3" />
                      <Skeleton className="h-4 w-1/2 mt-2" />
                    </CardHeader>
                    <CardContent>
                      <Skeleton className="h-2 w-full rounded-full" />
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : myMemberships.length === 0 ? (
              <Card className="[--card-spacing:--spacing(8)] text-center">
                <CardContent className="space-y-3">
                  <h3 className="text-base sm:text-lg font-semibold text-foreground">
                    No active memberships yet
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Enroll in a 1-on-1 subject membership to start learning
                    live.
                  </p>
                  <Button
                    className="cursor-pointer"
                    onClick={() => setTab("browse")}
                  >
                    Browse Membership Plans
                  </Button>
                </CardContent>
              </Card>
            ) : selectedMembership ? (
              (() => {
                type UnifiedClassItem = {
                  key: string;
                  id: number;
                  isSfu: boolean;
                  isGroup: boolean;
                  title: string;
                  startAt: string;
                  status: string;
                  attended?: boolean;
                  connectedSeconds?: number;
                };

                const sfuItems: UnifiedClassItem[] = (
                  selectedMembership.liveClassSessions || []
                ).map((s) => ({
                  key: `sfu-${s.id}`,
                  id: s.id,
                  isSfu: true,
                  isGroup: Boolean(s.isGroupSession || s.batchId),
                  title: s.title?.trim() || "Interactive Live Class",
                  startAt: s.startAt,
                  status: s.status,
                  attended: Boolean(s.myAttendance?.attended),
                  connectedSeconds: s.myAttendance?.connectedSeconds ?? 0,
                }));

                const legacyItems: UnifiedClassItem[] = (
                  selectedMembership.appointments || []
                ).map((a) => ({
                  key: `apt-${a.id}`,
                  id: a.id,
                  isSfu: false,
                  isGroup: false,
                  title: a.userConcern?.trim() || "Live Class",
                  startAt: a.startAt,
                  status: a.status,
                }));

                const allAppointments = [...sfuItems, ...legacyItems].sort(
                  (a, b) =>
                    new Date(b.startAt).getTime() -
                    new Date(a.startAt).getTime(),
                );
                const upcomingAppointments = [...sfuItems, ...legacyItems]
                  .filter(
                    (a) =>
                      a.status === "SCHEDULED" || a.status === "IN_PROGRESS",
                  )
                  .sort(
                    (a, b) =>
                      new Date(a.startAt).getTime() -
                      new Date(b.startAt).getTime(),
                  );
                const completedAppointments = allAppointments.filter(
                  (a) => a.status === "COMPLETED",
                );

                const visibleAppointments =
                  classFilter === "upcoming"
                    ? upcomingAppointments
                    : classFilter === "completed"
                      ? completedAppointments
                      : allAppointments;

                return (
                  <div className="space-y-5">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-primary hover:text-primary cursor-pointer px-2"
                      onClick={() => setSelectedMembershipId(null)}
                    >
                      Back to My Memberships
                    </Button>

                    <Card className="[--card-spacing:--spacing(6)] shadow-sm">
                      <CardHeader className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                          <div className="space-y-2 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                              <span className="font-semibold text-primary">
                                {selectedMembership.specialization?.name}
                              </span>
                              <span className="text-muted-foreground">·</span>
                              <span
                                className={
                                  selectedMembership.status === "ACTIVE"
                                    ? "font-semibold text-emerald-700"
                                    : "font-medium text-muted-foreground"
                                }
                              >
                                {getMembershipStatusLabel(
                                  selectedMembership.status,
                                )}
                              </span>
                              {selectedMembership.batch && (
                                <>
                                  <span className="text-muted-foreground">
                                    ·
                                  </span>
                                  <span className="font-semibold text-sky-700">
                                    Batch: {selectedMembership.batch.title}
                                  </span>
                                </>
                              )}
                            </div>

                            <CardTitle className="text-xl sm:text-2xl font-bold">
                              {selectedMembership.plan?.title} — Classes
                            </CardTitle>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground">
                              <span>
                                {formatShortDate(selectedMembership.startDate)}{" "}
                                – {formatShortDate(selectedMembership.endDate)}
                              </span>
                              <span>·</span>
                              <span>
                                {selectedMembership.classesPerWeek}{" "}
                                {selectedMembership.classesPerWeek === 1
                                  ? "class"
                                  : "classes"}
                                /week ·{" "}
                                {selectedMembership.classDurationMinutes} mins /
                                class
                              </span>
                            </div>
                          </div>

                          <CardAction className="w-full sm:w-auto">
                            <div className="rounded-xl border bg-muted/40 px-4 py-2.5 text-xs sm:text-sm font-medium text-foreground truncate">
                              {selectedMembership.expert?.user?.name
                                ? `Teacher: ${selectedMembership.expert.user.name}`
                                : "Teacher will be assigned shortly"}
                            </div>
                          </CardAction>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-5">
                        <Tabs
                          value={classFilter}
                          onValueChange={(v) =>
                            setClassFilter(
                              v as "upcoming" | "all" | "completed",
                            )
                          }
                        >
                          <TabsList className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto">
                            <TabsTrigger
                              value="upcoming"
                              className="cursor-pointer"
                            >
                              Upcoming ({upcomingAppointments.length})
                            </TabsTrigger>
                            <TabsTrigger value="all" className="cursor-pointer">
                              All ({allAppointments.length})
                            </TabsTrigger>
                            <TabsTrigger
                              value="completed"
                              className="cursor-pointer"
                            >
                              Completed ({completedAppointments.length})
                            </TabsTrigger>
                          </TabsList>
                        </Tabs>

                        {visibleAppointments.length === 0 ? (
                          <Card className="[--card-spacing:--spacing(8)] border-dashed bg-muted/30">
                            <CardContent className="text-center text-sm text-muted-foreground">
                              {classFilter === "upcoming"
                                ? "No upcoming classes scheduled yet. You'll get an email & push notification as soon as your teacher schedules one."
                                : classFilter === "completed"
                                  ? "No completed classes yet."
                                  : "No classes scheduled for this membership yet."}
                            </CardContent>
                          </Card>
                        ) : (
                          <div className="space-y-3">
                            {visibleAppointments.map((apt) => {
                              const statusStyle = getClassStatusTextStyle(
                                apt.status,
                              );
                              const canJoin =
                                apt.status === "SCHEDULED" ||
                                apt.status === "IN_PROGRESS";

                              return (
                                <Card
                                  key={apt.key}
                                  className="[--card-spacing:--spacing(5)] bg-muted/20 hover:bg-card transition-colors"
                                >
                                  <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                                    <div className="min-w-0 space-y-2">
                                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                        <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground leading-snug break-words">
                                          {apt.title}
                                        </h3>
                                        <span
                                          className={`text-xs font-semibold ${statusStyle.className}`}
                                        >
                                          {statusStyle.label}
                                        </span>
                                        {apt.isGroup && (
                                          <span className="text-xs font-semibold text-teal-800">
                                            · Group SFU
                                          </span>
                                        )}
                                        {apt.attended && (
                                          <span className="text-xs font-semibold text-emerald-700">
                                            · Attended
                                            {apt.connectedSeconds &&
                                            apt.connectedSeconds > 0
                                              ? ` (${Math.max(1, Math.round(apt.connectedSeconds / 60))}m)`
                                              : ""}
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm font-medium text-muted-foreground">
                                        <span>
                                          {formatDateTime(apt.startAt)}
                                        </span>
                                        <span>·</span>
                                        <span>
                                          {
                                            selectedMembership.classDurationMinutes
                                          }{" "}
                                          mins
                                        </span>
                                      </div>
                                    </div>

                                    {canJoin && (
                                      <Button
                                        className="w-full sm:w-auto shrink-0 cursor-pointer"
                                        onClick={() =>
                                          navigate(
                                            apt.isSfu
                                              ? `/live-classes/session/${apt.id}`
                                              : `/appointments/${apt.id}/video`,
                                          )
                                        }
                                      >
                                        Join Live Class
                                      </Button>
                                    )}
                                  </CardContent>
                                </Card>
                              );
                            })}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                );
              })()
            ) : (
              <div className="space-y-4 sm:space-y-6">
                {myMemberships.map((m) => {
                  const allAppointments = [
                    ...(m.liveClassSessions || []),
                    ...(m.appointments || []),
                  ];
                  const upcomingCount = allAppointments.filter(
                    (a) =>
                      a.status === "SCHEDULED" || a.status === "IN_PROGRESS",
                  ).length;
                  const pct = Math.min(
                    100,
                    Math.round(
                      (m.weeklyProgress.classesThisWeek /
                        Math.max(1, m.classesPerWeek)) *
                        100,
                    ),
                  );

                  return (
                    <Card
                      key={m.id}
                      className="[--card-spacing:--spacing(6)] shadow-sm"
                    >
                      <CardHeader className="pb-2">
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                              <span className="font-semibold text-primary">
                                {m.specialization?.name}
                              </span>
                              <span className="text-muted-foreground">·</span>
                              <span
                                className={
                                  m.status === "ACTIVE"
                                    ? "font-semibold text-emerald-700"
                                    : "font-medium text-muted-foreground"
                                }
                              >
                                {getMembershipStatusLabel(m.status)}
                              </span>
                            </div>

                            <CardTitle className="text-xl font-bold leading-snug">
                              {m.plan?.title}
                            </CardTitle>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                              <span>
                                {formatShortDate(m.startDate)} –{" "}
                                {formatShortDate(m.endDate)}
                              </span>
                              <span>·</span>
                              <span>
                                {m.classesPerWeek}{" "}
                                {m.classesPerWeek === 1 ? "class" : "classes"}
                                /week · {m.classDurationMinutes} mins / class
                              </span>
                            </div>
                          </div>

                          <div className="rounded-xl border bg-muted/40 px-4 py-2.5 shrink-0 text-sm font-medium text-foreground truncate">
                            {m.expert?.user?.name
                              ? `Teacher: ${m.expert.user.name}`
                              : "Teacher will be assigned shortly"}
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        <div className="rounded-xl border bg-muted/30 p-4 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-1 text-xs sm:text-sm">
                            <span className="font-medium text-foreground">
                              This week:{" "}
                              <strong>
                                {m.weeklyProgress.classesThisWeek} /{" "}
                                {m.classesPerWeek}
                              </strong>{" "}
                              classes scheduled
                            </span>
                            <span className="text-muted-foreground">
                              {m.weeklyProgress.attendedTotal ??
                                m.weeklyProgress.completedClasses}{" "}
                              attended · {m.weeklyProgress.completedClasses}{" "}
                              completed total
                            </span>
                          </div>
                          <Progress value={pct} className="h-2" />
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="text-xs sm:text-sm text-muted-foreground">
                            {upcomingCount > 0 ? (
                              <span>
                                <strong className="text-foreground">
                                  {upcomingCount}
                                </strong>{" "}
                                upcoming{" "}
                                {upcomingCount === 1 ? "class" : "classes"} ·{" "}
                                {allAppointments.length} total
                              </span>
                            ) : (
                              <span>
                                No upcoming classes scheduled yet ·{" "}
                                {allAppointments.length} total
                              </span>
                            )}
                          </div>
                          <Button
                            className="w-full sm:w-auto shrink-0 cursor-pointer"
                            onClick={() => {
                              setSelectedMembershipId(m.id);
                              setClassFilter("upcoming");
                            }}
                          >
                            View Classes
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Enroll Modal (Shadcn Dialog) */}
      <Dialog
        open={Boolean(checkoutPlan)}
        onOpenChange={(open) => {
          if (!open && !enrolling) {
            setCheckoutPlan(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md p-6">
          {checkoutPlan && (
            <>
              <DialogHeader>
                <p className="text-xs font-semibold text-primary">
                  {checkoutPlan.specialization?.name} ·{" "}
                  {checkoutPlan.durationLabel}
                </p>
                <DialogTitle className="text-lg font-bold">
                  Enroll in {checkoutPlan.title}
                </DialogTitle>
                <DialogDescription>
                  {checkoutPlan.classesPerWeek}{" "}
                  {checkoutPlan.classesPerWeek === 1 ? "class" : "classes"}/week
                  ({checkoutPlan.classDurationMinutes} mins each) ·{" "}
                  {getMediumLabel(checkoutPlan.communicationMedium)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-1">
                <div className="space-y-2">
                  <Label htmlFor="live-class-teacher-select">
                    Choose Your 1:1 Teacher
                  </Label>
                  <Select
                    value={selectedExpertId}
                    onValueChange={setSelectedExpertId}
                  >
                    <SelectTrigger
                      id="live-class-teacher-select"
                      className="w-full h-10"
                    >
                      <SelectValue placeholder="Select a teacher" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="AUTO">
                        Let Admin Assign Best Teacher
                      </SelectItem>
                      {checkoutPlan.eligibleExperts.map((exp) => (
                        <SelectItem key={exp.id} value={String(exp.id)}>
                          {exp.name}
                          {exp.professionalTitle
                            ? ` — ${exp.professionalTitle}`
                            : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="live-class-student-notes">
                    Learning Goals / Grade / Notes (optional)
                  </Label>
                  <Textarea
                    id="live-class-student-notes"
                    rows={3}
                    value={studentNotes}
                    onChange={(e) => setStudentNotes(e.target.value)}
                    placeholder="e.g., CBSE Class 10, prefer evening slots"
                  />
                </div>
              </div>

              <DialogFooter className="sm:justify-between sm:items-center gap-3">
                <div className="text-base sm:text-lg font-bold text-foreground">
                  Total:{" "}
                  {checkoutPlan.price > 0
                    ? `₹${checkoutPlan.price.toLocaleString("en-IN")}`
                    : "Free"}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    disabled={enrolling}
                    className="cursor-pointer"
                    onClick={() => setCheckoutPlan(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    disabled={enrolling}
                    className="cursor-pointer"
                    onClick={handleConfirmEnroll}
                  >
                    {enrolling
                      ? "Processing..."
                      : checkoutPlan.price > 0
                        ? "Pay & Enroll"
                        : "Enroll Free"}
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
