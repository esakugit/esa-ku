"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/Toast";

type Member = {
  id: number;
  fullName: string;
  email: string;
  regNo: string | null;
  role: "student" | "class_rep" | "club_admin" | "esa_admin" | "super_admin";
  photoBlobUrl: string | null;
  emailVerifiedAt: string | null;
  createdAt: string;
  department: { id: number; name: string; code: string } | null;
  cohort: { id: number; label: string; entryYear: number } | null;
  badge: {
    id: number;
    badgeNumber: string | null;
    status: "pending_verification" | "active" | "expired" | "rejected";
    paymentReference: string;
    academicYear: string | null;
    approvedAt: string | null;
  } | null;
};

type Stats = {
  total: number;
  verified: number;
  activeBadges: number;
  pendingBadges: number;
};

type DeptOption = { id: number; name: string; code: string };
type CohortOption = { id: number; departmentId: number; label: string; entryYear: number };

export function MembersTab() {
  const { success, error: toastError } = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Edit profile modal state
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editRegNo, setEditRegNo] = useState("");
  const [editDepartmentId, setEditDepartmentId] = useState<string>("");
  const [editCohortId, setEditCohortId] = useState<string>("");

  // Badge modal state
  const [badgeModalMember, setBadgeModalMember] = useState<Member | null>(null);
  const [customBadgeNumber, setCustomBadgeNumber] = useState("");
  const [badgeStatus, setBadgeStatus] = useState<"active" | "pending_verification" | "expired" | "rejected">("active");

  // Role modal state
  const [roleModalMember, setRoleModalMember] = useState<Member | null>(null);
  const [newRole, setNewRole] = useState<string>("student");
  const [clubs, setClubs] = useState<{ id: number; name: string }[]>([]);
  const [departments, setDepartments] = useState<DeptOption[]>([]);
  const [cohorts, setCohorts] = useState<CohortOption[]>([]);
  const [selectedClubId, setSelectedClubId] = useState<number>(1);
  const [selectedCohortId, setSelectedCohortId] = useState<number>(1);
  const [actionLoading, setActionLoading] = useState(false);

  async function loadMembers() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (roleFilter !== "all") params.set("role", roleFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);

      const res = await fetch(`/api/users?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load members");
      const data = await res.json();
      setMembers(data.users || []);
      setStats(data.stats || null);
    } catch (err: any) {
      toastError("Could not load members", err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMembers();
    fetch("/api/clubs")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) {
          setClubs(data);
          if (data.length > 0) setSelectedClubId(data[0].id);
        }
      })
      .catch(() => {});
    fetch("/api/departments")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setDepartments(data);
      })
      .catch(() => {});
    fetch("/api/cohorts")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) {
          setCohorts(data);
          if (data.length > 0) setSelectedCohortId(data[0].id);
        }
      })
      .catch(() => {});
  }, [roleFilter, statusFilter]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    loadMembers();
  }

  function openEditMember(m: Member) {
    setEditingMember(m);
    setEditFullName(m.fullName.trim());
    setEditRegNo(m.regNo || "");
    setEditDepartmentId(m.department ? String(m.department.id) : "");
    setEditCohortId(m.cohort ? String(m.cohort.id) : "");
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMember) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/users/${editingMember.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_profile",
          fullName: editFullName.trim(),
          regNo: editRegNo.trim() || null,
          departmentId: editDepartmentId ? Number(editDepartmentId) : null,
          cohortId: editCohortId ? Number(editCohortId) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update member details");
      success("Member updated", `Saved profile details for ${editFullName.trim()}.`);
      setEditingMember(null);
      loadMembers();
    } catch (err: any) {
      toastError("Update failed", err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleVerifyEmail(member: Member) {
    if (!confirm(`Mark email as verified for ${member.fullName} (${member.email})?`)) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/users/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_email" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to verify email");
      success("Email verified", `${member.fullName}'s account is now verified.`);
      loadMembers();
    } catch (err: any) {
      toastError("Error verifying email", err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleAssignBadge(autoGenerate: boolean = false) {
    if (!badgeModalMember) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/users/${badgeModalMember.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_badge",
          badgeNumber: autoGenerate ? undefined : customBadgeNumber.trim() || undefined,
          status: badgeStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update badge");
      success(
        badgeStatus === "active" ? "ESA Badge activated" : "Badge status updated",
        `Badge No. ${data.badgeNumber} (${data.status.replace("_", " ")}) for ${badgeModalMember.fullName}.`,
      );
      setBadgeModalMember(null);
      setCustomBadgeNumber("");
      loadMembers();
    } catch (err: any) {
      toastError("Badge update failed", err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleChangeRole() {
    if (!roleModalMember) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/users/${roleModalMember.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_role",
          role: newRole,
          clubId: newRole === "club_admin" ? selectedClubId : undefined,
          cohortId: newRole === "class_rep" ? selectedCohortId : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update role");
      success("Role updated", `${roleModalMember.fullName} is now ${newRole.replace("_", " ")}.`);
      setRoleModalMember(null);
      loadMembers();
    } catch (err: any) {
      toastError("Role update failed", err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleGenerateResetLink(member: Member) {
    if (
      !confirm(
        `Generate a 2-hour password recovery link for ${member.fullName} (${member.email})? This will email them and copy a backup link to your clipboard.`,
      )
    ) {
      return;
    }
    setActionLoading(true);
    try {
      const res = await fetch("/api/admin/password-resets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: member.id, sendEmail: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not generate recovery link");
      const fullUrl = `${window.location.origin}${data.resetPath}`;
      try {
        await navigator.clipboard.writeText(fullUrl);
      } catch {
        // Fallback if clipboard blocked
      }
      if (data.emailDelivered) {
        success("Recovery link emailed & copied", `Sent to ${member.email} and copied to clipboard.`);
      } else {
        success(
          "Recovery link copied (email failed)",
          `SMTP failed (${data.emailError || "error"}), so share the copied link directly with ${member.fullName}.`,
        );
      }
    } catch (err: any) {
      toastError("Reset failed", err.message);
    } finally {
      setActionLoading(false);
    }
  }

  function getExportUrl() {
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (roleFilter !== "all") params.set("role", roleFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    return `/api/users/export?${params.toString()}`;
  }

  const filteredCohortsForEdit = editDepartmentId
    ? cohorts.filter((c) => c.departmentId === Number(editDepartmentId))
    : cohorts;

  return (
    <div className="space-y-6">
      {/* Overview Stats */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-neutral-200/80 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Total Members</p>
            <p className="mt-1 text-2xl font-bold text-neutral-900">{stats.total}</p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Verified Accounts</p>
            <p className="mt-1 text-2xl font-bold text-emerald-900">{stats.verified}</p>
          </div>
          <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">Active Badges</p>
            <p className="mt-1 text-2xl font-bold text-blue-900">{stats.activeBadges}</p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Pending Badges</p>
            <p className="mt-1 text-2xl font-bold text-amber-900">{stats.pendingBadges}</p>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="rounded-xl border border-neutral-200/80 bg-white p-4 shadow-sm">
        <form onSubmit={handleSearchSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <input
              type="text"
              className="field-input w-full pl-9"
              placeholder="Search by name, email, reg no, or badge no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <span className="pointer-events-none absolute left-3 top-2.5 text-neutral-400">🔍</span>
          </div>

          <div className="flex gap-2">
            <select
              className="field-input py-2 text-sm"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="all">All Roles</option>
              <option value="student">Student</option>
              <option value="class_rep">Class Rep</option>
              <option value="club_admin">Club Admin</option>
              <option value="esa_admin">ESA Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>

            <select
              className="field-input py-2 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Badge Statuses</option>
              <option value="active">Active Badge</option>
              <option value="pending">Pending Approval</option>
              <option value="unregistered">No Badge</option>
            </select>

            <button type="submit" className="btn-primary shrink-0 px-4 py-2 text-sm">
              Search
            </button>
          </div>
        </form>
      </div>

      {/* Members Table */}
      <div className="overflow-hidden rounded-xl border border-neutral-200/80 bg-white shadow-sm">
        <div className="border-b border-neutral-100 bg-neutral-50 px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-neutral-900">
              Members Directory ({members.length})
            </h3>
            <div className="flex items-center gap-3">
              <a
                href={getExportUrl()}
                download
                className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-semibold text-ink hover:bg-neutral-50"
              >
                ⬇ Export CSV
              </a>
              <button
                onClick={loadMembers}
                disabled={loading}
                className="text-xs font-medium text-accent hover:underline disabled:opacity-50"
              >
                Refresh list
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-neutral-500">Loading members...</div>
        ) : members.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            No members found matching your search criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-100 bg-neutral-50/50 text-xs font-semibold uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Reg No & Dept</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">ESA Badge</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {members.map((m) => (
                  <tr key={m.id} className="transition-colors hover:bg-neutral-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/10 font-bold text-accent">
                          {m.fullName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">{m.fullName}</p>
                          <p className="truncate text-xs text-neutral-500">{m.email}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-medium text-ink">{m.regNo || "—"}</p>
                      <p className="truncate text-xs text-neutral-500">
                        {m.department ? m.department.name : "No department"}
                      </p>
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          m.role === "super_admin"
                            ? "bg-purple-100 text-purple-800"
                            : m.role === "esa_admin"
                            ? "bg-blue-100 text-blue-800"
                            : m.role === "club_admin"
                            ? "bg-amber-100 text-amber-800"
                            : m.role === "class_rep"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-neutral-100 text-neutral-700"
                        }`}
                      >
                        {m.role.replace("_", " ")}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      {m.badge?.badgeNumber ? (
                        <div>
                          <span className="font-mono text-xs font-bold text-ink">
                            {m.badge.badgeNumber}
                          </span>
                          <span
                            className={`ml-2 inline-flex rounded-full px-1.5 py-0.2 text-[10px] font-semibold uppercase ${
                              m.badge.status === "active"
                                ? "bg-emerald-100 text-emerald-700"
                                : m.badge.status === "pending_verification"
                                ? "bg-amber-100 text-amber-700"
                                : "bg-red-100 text-red-700"
                            }`}
                          >
                            {m.badge.status.replace("_", " ")}
                          </span>
                        </div>
                      ) : m.badge ? (
                        <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-700">
                          {m.badge.status.replace("_", " ")}
                        </span>
                      ) : (
                        <span className="text-xs text-neutral-400">No badge issued</span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {m.emailVerifiedAt ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                          ✓ Verified
                        </span>
                      ) : (
                        <button
                          onClick={() => handleVerifyEmail(m)}
                          disabled={actionLoading}
                          className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                          title="Click to manually verify member's email"
                        >
                          ✉ Verify Email
                        </button>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => openEditMember(m)}
                          className="rounded border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 shadow-sm hover:bg-neutral-50"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() => {
                            setBadgeModalMember(m);
                            setCustomBadgeNumber(m.badge?.badgeNumber || "");
                            setBadgeStatus(m.badge?.status || "active");
                          }}
                          className="rounded border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-ink shadow-sm hover:bg-neutral-50"
                        >
                          {m.badge?.status === "active" ? "Badge" : "Issue / Activate"}
                        </button>

                        {m.role !== "super_admin" && (
                          <button
                            onClick={() => {
                              setRoleModalMember(m);
                              setNewRole(m.role);
                              if (m.cohort?.id) setSelectedCohortId(m.cohort.id);
                            }}
                            className="rounded border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 shadow-sm hover:bg-neutral-50"
                          >
                            Role
                          </button>
                        )}

                        <button
                          onClick={() => handleGenerateResetLink(m)}
                          disabled={actionLoading}
                          className="rounded border border-neutral-200 bg-white px-2 py-1 text-xs font-medium text-neutral-600 shadow-sm hover:bg-neutral-50 hover:text-ink"
                          title="Email & copy a 2-hour password recovery link for this member"
                        >
                          Reset PW
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Member Profile Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-ink">Edit Member Details</h3>
            <p className="mt-1 text-xs text-neutral-500">{editingMember.email}</p>

            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
              <div>
                <label className="field-label">Full Name</label>
                <input
                  required
                  minLength={2}
                  maxLength={160}
                  className="field-input"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                />
              </div>

              <div>
                <label className="field-label">Registration Number</label>
                <input
                  className="field-input font-mono uppercase"
                  placeholder="e.g. J23/8669/2024"
                  value={editRegNo}
                  onChange={(e) => setEditRegNo(e.target.value)}
                />
              </div>

              <div>
                <label className="field-label">Department</label>
                <select
                  className="field-input"
                  value={editDepartmentId}
                  onChange={(e) => {
                    setEditDepartmentId(e.target.value);
                    setEditCohortId("");
                  }}
                >
                  <option value="">No department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="field-label">Cohort / Intake</label>
                <select
                  className="field-input"
                  value={editCohortId}
                  onChange={(e) => setEditCohortId(e.target.value)}
                >
                  <option value="">No cohort</option>
                  {filteredCohortsForEdit.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-6 flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="btn-primary flex-1 py-2 text-xs"
                >
                  {actionLoading ? "Saving..." : "Save Changes"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="btn-secondary flex-1 py-2 text-xs"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Badge Assignment / Edit Modal */}
      {badgeModalMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-ink">
              {badgeModalMember.badge?.status === "active" ? "Manage ESA Badge" : "Issue / Activate ESA Badge"}
            </h3>
            <p className="mt-1 text-xs text-neutral-500">
              Member: <span className="font-semibold text-ink">{badgeModalMember.fullName}</span> ({badgeModalMember.email})
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="field-label">Badge Number</label>
                <input
                  type="text"
                  placeholder="Leave blank to auto-generate random ESA-XXXX"
                  className="field-input font-mono uppercase"
                  value={customBadgeNumber}
                  onChange={(e) => setCustomBadgeNumber(e.target.value)}
                />
                <p className="mt-1 text-[11px] text-neutral-500">
                  Leave blank to automatically mint a unique random 4-digit number (e.g. <code>ESA-4821</code>) without interfering with existing members.
                </p>
              </div>

              <div>
                <label className="field-label">Badge Status</label>
                <select
                  className="field-input"
                  value={badgeStatus}
                  onChange={(e) =>
                    setBadgeStatus(
                      e.target.value as "active" | "pending_verification" | "expired" | "rejected",
                    )
                  }
                >
                  <option value="active">Active (Verified Member)</option>
                  <option value="pending_verification">Pending Verification</option>
                  <option value="expired">Expired</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              {badgeModalMember.badge?.paymentReference && (
                <div className="rounded-lg bg-neutral-50 p-2 text-xs text-neutral-600">
                  <span className="font-semibold">M-Pesa Reference:</span> {badgeModalMember.badge.paymentReference}
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-col gap-2">
              <div className="flex gap-2">
                <button
                  onClick={() => handleAssignBadge(false)}
                  disabled={actionLoading}
                  className="btn-primary flex-1 py-2 text-xs"
                >
                  {actionLoading
                    ? "Processing..."
                    : customBadgeNumber.trim()
                    ? "Save Badge"
                    : "Auto-Generate Random & Save"}
                </button>
                <button
                  onClick={() => setBadgeModalMember(null)}
                  className="btn-secondary flex-1 py-2 text-xs"
                >
                  Cancel
                </button>
              </div>
              {customBadgeNumber.trim() && (
                <button
                  type="button"
                  onClick={() => handleAssignBadge(true)}
                  disabled={actionLoading}
                  className="w-full rounded-lg border border-accent/30 bg-accent-soft py-1.5 text-xs font-semibold text-accent hover:bg-accent/10"
                >
                  🎲 Mint Fresh Random 4-Digit Number Instead
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Role Management Modal */}
      {roleModalMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-ink">Change Member Role</h3>
            <p className="mt-1 text-xs text-neutral-500">
              Updating role for: <span className="font-semibold text-ink">{roleModalMember.fullName}</span>
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="field-label">System Role</label>
                <select
                  className="field-input w-full"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                >
                  <option value="student">Student (Standard Member)</option>
                  <option value="class_rep">Class Representative (Timetable Editor)</option>
                  <option value="club_admin">Club Admin (Society Head / Event Creator)</option>
                  <option value="esa_admin">ESA Administrator</option>
                </select>
              </div>

              {newRole === "club_admin" && (
                <div>
                  <label className="field-label">Assigned Technical Society / Club</label>
                  <select
                    className="field-input w-full"
                    value={selectedClubId}
                    onChange={(e) => setSelectedClubId(Number(e.target.value))}
                  >
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-neutral-500">
                    Gives this member direct permission to create and manage events for this society.
                  </p>
                </div>
              )}

              {newRole === "class_rep" && (
                <div>
                  <label className="field-label">Assigned Cohort / Class</label>
                  <select
                    className="field-input w-full"
                    value={selectedCohortId}
                    onChange={(e) => setSelectedCohortId(Number(e.target.value))}
                  >
                    {cohorts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-neutral-500">
                    Gives this class rep permission to update and edit class schedules for this cohort.
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 flex gap-2">
              <button
                onClick={handleChangeRole}
                disabled={actionLoading}
                className="btn-primary flex-1 py-2 text-xs"
              >
                {actionLoading ? "Updating..." : "Save Role"}
              </button>
              <button
                onClick={() => setRoleModalMember(null)}
                className="btn-secondary flex-1 py-2 text-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
