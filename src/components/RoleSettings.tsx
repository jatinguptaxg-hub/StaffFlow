"use client";
import { useState } from "react";
import {
  allowedModules,
  requiredModules,
  moduleOptions,
  baseRoles,
  type AccessRole,
  type BaseRole,
} from "@/lib/roles";
export default function RoleSettings({
  roles,
  act,
}: {
  roles: AccessRole[];
  act: (op: string, data: Record<string, unknown>) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState<AccessRole | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel spaced">
      <div className="panel-heading">
        <h2>Roles & module access</h2>
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            setEditing({
              key: "",
              name: "",
              baseRole: "EMPLOYEE",
              modules: allowedModules("EMPLOYEE"),
            })
          }
        >
          + Define role
        </button>
      </div>
      <p className="muted">
        Define roles, choose visible modules, then assign a role in People.
        Permission levels control what a person can do; showing a module does
        not grant extra permissions.
      </p>
      <div className="table-scroll spaced">
        <table>
          <thead>
            <tr>
              <th>Role</th>
              <th>Permission level</th>
              <th>Visible modules</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {roles.map((role) => (
              <tr key={role.key}>
                <td>{role.name}</td>
                <td>{role.baseRole}</td>
                <td>{role.modules.length}</td>
                <td>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      setEditing({ ...role, modules: [...role.modules] })
                    }
                  >
                    Configure
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <form
          className="module-form spaced"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              if (
                await act("saveRole", {
                  ...editing,
                  key: editing.key || undefined,
                })
              )
                setEditing(null);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3>{editing.key ? "Configure role" : "Define role"}</h3>
          <label className="field">
            Role name
            <input
              required
              maxLength={300}
              disabled={busy}
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
          </label>
          <label className="field">
            Permission level
            <select
              value={editing.baseRole}
              disabled={!!editing.key || busy}
              onChange={(e) => {
                const baseRole = e.target.value as BaseRole;
                setEditing({
                  ...editing,
                  baseRole,
                  modules: allowedModules(baseRole),
                });
              }}
            >
              {baseRoles.map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
          </label>
          <p className="info-banner">
            {editing.baseRole === "ADMIN"
              ? "Administrator: manages staff, job codes, roles and payroll across the organisation. This grants full administrator permissions."
              : editing.baseRole === "MANAGER"
                ? "Manager: views and approves direct reports, sees team reports, and assigns team tasks. Cannot manage payroll, job codes or roles."
                : "Employee / contractor: works with their own timesheets, requests and payslips. Cannot approve requests or manage staff."}
          </p>
          <fieldset className="role-module-options">
            <legend>Visible modules</legend>
            {moduleOptions.map((module) => {
              const allowed = allowedModules(editing.baseRole).includes(
                  module.id,
                ),
                required = requiredModules(editing.baseRole).includes(
                  module.id,
                );
              return (
                <label key={module.id}>
                  <input
                    type="checkbox"
                    checked={editing.modules.includes(module.id)}
                    disabled={!allowed || required || busy}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        modules: e.target.checked
                          ? [...editing.modules, module.id]
                          : editing.modules.filter((id) => id !== module.id),
                      })
                    }
                  />
                  {module.name}
                  {required
                    ? " (required)"
                    : !allowed
                      ? " (higher permission level required)"
                      : ""}
                </label>
              );
            })}
          </fieldset>
          <div className="editor-actions">
            <button className="primary" disabled={busy}>
              {busy ? "Saving…" : "Save role"}
            </button>
            <button
              className="secondary"
              type="button"
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
