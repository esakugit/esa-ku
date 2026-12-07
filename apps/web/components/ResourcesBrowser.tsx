"use client";

import { useEffect, useState } from "react";
import { useDraft } from "@/lib/useDraft";

type Department = { id: number; name: string; code: string };
type Course = { id: number; code: string; name: string };
type Resource = {
  id: number;
  type: string;
  title: string;
  blobUrl: string;
  academicYear: string | null;
  examType: string | null;
  course: Course | null;
  department: Department;
  fileSizeBytes: number | null;
};

const TYPE_LABELS: Record<string, string> = {
  past_paper: "Past paper",
  notes: "Notes",
  slides: "Slides",
  other: "Other",
};

export function ResourcesBrowser({
  defaultDepartmentId,
  initialType = "",
  canManage = false,
}: {
  defaultDepartmentId: number | null;
  initialType?: string;
  canManage?: boolean;
}) {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [departmentId, setDepartmentId] = useState(defaultDepartmentId ? String(defaultDepartmentId) : "");
  const [courseId, setCourseId] = useState("");
  const [type, setType] = useState(initialType);
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<Resource[]>([]);
  const [showUpload, setShowUpload] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    title: "",
    type: "past_paper",
    academicYear: "",
    examType: "",
  });

  useEffect(() => {
    setType(initialType);
  }, [initialType]);

  useEffect(() => {
    fetch("/api/departments")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        if (Array.isArray(d)) setDepartments(d);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (departmentId) {
      fetch(`/api/courses?departmentId=${departmentId}`)
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => {
          if (Array.isArray(d)) setCourses(d);
        })
        .catch(() => {});
    } else {
      setCourses([]);
    }
    setCourseId("");
  }, [departmentId]);

  function load() {
    const params = new URLSearchParams();
    if (departmentId) params.set("departmentId", departmentId);
    if (courseId) params.set("courseId", courseId);
    if (type) params.set("type", type);
    fetch(`/api/resources?${params}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        if (Array.isArray(d)) setRows(d);
      })
      .catch(() => {});
  }

  function startEdit(r: Resource) {
    setEditingId(r.id);
    setEditForm({
      title: r.title,
      type: r.type,
      academicYear: r.academicYear ?? "",
      examType: r.examType ?? "",
    });
  }

  async function saveEdit(id: number) {
    const res = await fetch(`/api/resources/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: editForm.title,
        type: editForm.type,
        academicYear: editForm.academicYear || null,
        examType: editForm.examType || null,
      }),
    });
    if (res.ok) {
      setEditingId(null);
      load();
    }
  }

  async function removeResource(id: number) {
    if (!confirm("Delete this resource permanently?")) return;
    const res = await fetch(`/api/resources/${id}`, { method: "DELETE" });
    if (res.ok) {
      setRows((prev) => prev.filter((r) => r.id !== id));
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentId, courseId, type]);

  const visibleRows = search.trim()
    ? rows.filter((r) => {
        const q = search.trim().toLowerCase();
        return (
          r.title.toLowerCase().includes(q) ||
          (r.course?.code.toLowerCase().includes(q) ?? false) ||
          (r.course?.name.toLowerCase().includes(q) ?? false) ||
          r.department.name.toLowerCase().includes(q) ||
          (r.academicYear?.toLowerCase().includes(q) ?? false)
        );
      })
    : rows;

  return (
    <div>
      <div className="mb-3">
        <input
          type="search"
          className="field-input w-full"
          placeholder="Search past papers & notes by title, course code (e.g. EEE 301), or year..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <select className="field-input col-span-2 sm:col-span-1" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select className="field-input" value={courseId} onChange={(e) => setCourseId(e.target.value)} disabled={!departmentId}>
          <option value="">All courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code}
            </option>
          ))}
        </select>
        <select className="field-input" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {Object.entries(TYPE_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>

      <button onClick={() => setShowUpload((v) => !v)} className="btn-secondary mb-4 w-full">
        {showUpload ? "Cancel upload" : "+ Upload a resource"}
      </button>
      {showUpload && (
        <UploadForm
          departments={departments}
          defaultDepartmentId={departmentId}
          onUploaded={() => {
            setShowUpload(false);
            load();
          }}
        />
      )}

      <ul className="space-y-2 md:grid md:grid-cols-2 md:gap-3 md:space-y-0 lg:grid-cols-3">
        {visibleRows.map((r) =>
          editingId === r.id ? (
            <li key={r.id} className="card space-y-2 p-4">
              <input
                className="field-input text-xs"
                value={editForm.title}
                onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
              />
              <div className="flex gap-2">
                <select
                  className="field-input flex-1 text-xs"
                  value={editForm.type}
                  onChange={(e) => setEditForm((f) => ({ ...f, type: e.target.value }))}
                >
                  {Object.entries(TYPE_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
                <select
                  className="field-input flex-1 text-xs"
                  value={editForm.examType}
                  onChange={(e) => setEditForm((f) => ({ ...f, examType: e.target.value }))}
                >
                  <option value="">No exam type</option>
                  <option value="cat_1">CAT 1</option>
                  <option value="cat_2">CAT 2</option>
                  <option value="main_exam">Main exam</option>
                  <option value="assignment">Assignment</option>
                </select>
              </div>
              <input
                className="field-input text-xs"
                placeholder="Academic year (e.g. 2025/2026)"
                value={editForm.academicYear}
                onChange={(e) => setEditForm((f) => ({ ...f, academicYear: e.target.value }))}
              />
              <div className="flex gap-2">
                <button type="button" onClick={() => saveEdit(r.id)} className="btn-primary flex-1 py-1 text-xs">
                  Save
                </button>
                <button type="button" onClick={() => setEditingId(null)} className="btn-secondary flex-1 py-1 text-xs">
                  Cancel
                </button>
              </div>
            </li>
          ) : (
            <li key={r.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink">{r.title}</p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {TYPE_LABELS[r.type]}
                    {r.course ? ` · ${r.course.code}` : ""}
                    {r.academicYear ? ` · ${r.academicYear}` : ""}
                    {r.examType ? ` · ${r.examType.replace("_", " ")}` : ""}
                  </p>
                </div>
                <a href={r.blobUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary whitespace-nowrap px-3 py-1.5 text-xs">
                  Download
                </a>
              </div>
              {canManage && (
                <div className="mt-2.5 flex justify-end gap-3 border-t border-neutral-100 pt-2 text-xs">
                  <button type="button" onClick={() => startEdit(r)} className="font-medium text-accent hover:underline">
                    Edit
                  </button>
                  <button type="button" onClick={() => removeResource(r.id)} className="font-medium text-red-600 hover:underline">
                    Delete
                  </button>
                </div>
              )}
            </li>
          ),
        )}
        {visibleRows.length === 0 && (
          <p className="rounded-lg border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-400">
            {search.trim()
              ? `No resources matching "${search.trim()}".`
              : "Nothing here yet — be the first to upload."}
          </p>
        )}
      </ul>
    </div>
  );
}

function UploadForm({
  departments,
  defaultDepartmentId,
  onUploaded,
}: {
  departments: Department[];
  defaultDepartmentId: string;
  onUploaded: () => void;
}) {
  const [form, setForm, clearDraft] = useDraft("resource-upload", {
    departmentId: defaultDepartmentId,
    courseId: "",
    title: "",
    type: "past_paper",
    academicYear: "",
    examType: "",
  });
  const [courses, setCourses] = useState<Course[]>([]);
  // The file itself can't be persisted to localStorage (not JSON-serializable
  // and shouldn't be — could be tens of MB), so it's the one field that still
  // resets on refresh; everything else you typed survives.
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (form.departmentId) fetch(`/api/courses?departmentId=${form.departmentId}`).then((r) => r.json()).then(setCourses);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.departmentId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!file) return setError("Choose a file.");
    if (!form.departmentId) return setError("Pick a department.");
    setLoading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("title", form.title);
      body.set("type", form.type);
      body.set("departmentId", form.departmentId);
      if (form.courseId) body.set("courseId", form.courseId);
      if (form.academicYear) body.set("academicYear", form.academicYear);
      if (form.examType) body.set("examType", form.examType);

      const res = await fetch("/api/resources", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Upload failed.");
        return;
      }
      clearDraft();
      setFile(null);
      onUploaded();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mb-4 space-y-3 p-4">
      <input
        required
        className="field-input"
        placeholder="Title, e.g. EEE 301 CAT 1 2025"
        value={form.title}
        onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
      />
      <div className="flex gap-3">
        <select
          className="field-input flex-1"
          value={form.departmentId}
          onChange={(e) => setForm((f) => ({ ...f, departmentId: e.target.value }))}
        >
          <option value="">Department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          className="field-input flex-1"
          value={form.courseId}
          onChange={(e) => setForm((f) => ({ ...f, courseId: e.target.value }))}
        >
          <option value="">Course (optional)</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code}
            </option>
          ))}
        </select>
      </div>
      <div className="flex gap-3">
        <select
          className="field-input flex-1"
          value={form.type}
          onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
        >
          {Object.entries(TYPE_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          className="field-input flex-1"
          value={form.examType}
          onChange={(e) => setForm((f) => ({ ...f, examType: e.target.value }))}
        >
          <option value="">Exam type (optional)</option>
          <option value="cat_1">CAT 1</option>
          <option value="cat_2">CAT 2</option>
          <option value="main_exam">Main exam</option>
          <option value="assignment">Assignment</option>
        </select>
      </div>
      <input
        className="field-input"
        placeholder="Academic year, e.g. 2025/2026"
        value={form.academicYear}
        onChange={(e) => setForm((f) => ({ ...f, academicYear: e.target.value }))}
      />
      <input
        required
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp"
        className="field-input"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary w-full" disabled={loading}>
        {loading ? "Uploading..." : "Submit for review"}
      </button>
      <p className="text-xs text-neutral-400">An ESA admin reviews uploads before they appear for everyone.</p>
    </form>
  );
}
